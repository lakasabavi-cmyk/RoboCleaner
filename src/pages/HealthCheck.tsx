import { useEffect, useMemo, useRef, useState } from 'react'
import { Brush, Crosshair, Play, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react'
import RobotMap, { type RoomView } from '@/components/RobotMap'
import ConfirmDialog from '@/components/ConfirmDialog'
import LogPanel from '@/components/LogPanel'
import { formatBytes, formatCount } from '@/lib/format'
import { useLanguage } from '@/lib/i18n'
import type {
  CleanResult,
  JunkCategoryId,
  ScanCategoryResult,
  ScanResultId,
  SmartSuggestPayload,
} from '@/types/ipc'

/** Category display names + path hints come from the dictionary
 *  (v0.6): the backend's name/description stay Vietnamese, so the
 *  renderer shows its own translated label + hint instead. */
function useCategoryMeta(): { id: JunkCategoryId; name: string; hint: string }[] {
  const { t } = useLanguage()
  return [
    { id: 'winTemp', name: t('health.cat.winTemp'), hint: 'Windows\\Temp' },
    { id: 'userTemp', name: t('health.cat.userTemp'), hint: '%TEMP%' },
    { id: 'recycleBin', name: t('health.cat.recycleBin'), hint: 'Recycle Bin' },
    { id: 'chromeCache', name: t('health.cat.chromeCache'), hint: 'Chrome Cache' },
    { id: 'edgeCache', name: t('health.cat.edgeCache'), hint: 'Edge Cache' },
    { id: 'thumbnails', name: t('health.cat.thumbnails'), hint: 'thumbcache' },
    { id: 'logs', name: t('health.cat.logs'), hint: '*.log' },
  ]
}

/** Context-scan groups (v0.7): junk file types inside the folder the
 *  user is looking at. Same dictionary rule as above. */
function useContextCategoryMeta(): { id: ScanResultId; name: string; hint: string }[] {
  const { t } = useLanguage()
  return [
    { id: 'ctxTmp', name: t('health.ctxCat.tmp'), hint: '*.tmp · ~$*' },
    { id: 'ctxLog', name: t('health.ctxCat.log'), hint: '*.log' },
    { id: 'ctxBak', name: t('health.ctxCat.bak'), hint: '*.bak' },
    { id: 'ctxThumbs', name: t('health.ctxCat.thumbs'), hint: 'thumbs.db' },
    { id: 'ctxCache', name: t('health.ctxCat.cache'), hint: '*.cache' },
  ]
}

type WorkPhase = 'idle' | 'scanning' | 'cleaning' | 'done'

export default function HealthCheck() {
  const api = window.electronAPI
  const { t, lang } = useLanguage()
  const CATEGORY_META = useCategoryMeta()
  const CONTEXT_CATEGORY_META = useContextCategoryMeta()
  const [results, setResults] = useState<ScanCategoryResult[] | null>(null)
  const [selected, setSelected] = useState<Set<ScanResultId>>(new Set())
  const [phase, setPhase] = useState<WorkPhase>('idle')
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null)
  const [progressById, setProgressById] = useState<Record<string, number>>({})
  const [cleanedIds, setCleanedIds] = useState<Set<ScanResultId>>(new Set())
  const [cleanSummary, setCleanSummary] = useState<CleanResult[] | null>(null)
  const [logLines, setLogLines] = useState<string[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [cleanBusy, setCleanBusy] = useState(false)
  // Context-scan banner (v0.7): what is being scanned, shown BEFORE
  // the scan runs and updated when it finishes. Null when the last
  // run was the plain Health Check scan.
  const [contextNote, setContextNote] = useState<{
    text: string
    done: boolean
  } | null>(null)
  // A Smart Clean suggestion from the robot's belly button (v0.3):
  // categories pre-ticked for the user to confirm — nothing deleted yet.
  const [suggestion, setSuggestion] = useState<{
    ids: JunkCategoryId[]
  } | null>(null)
  const [statusText, setStatusText] = useState(t('health.statusIdle'))
  const progressRef = useRef(progressById)
  progressRef.current = progressById

  /** Apply a Smart Clean suggestion from the robot: show the scan
   *  results with the safe categories pre-ticked and the suggestion
   *  banner. Nothing is deleted — the user still confirms once. */
  const applySuggestion = (payload: SmartSuggestPayload) => {
    setResults(payload.results)
    setSelected(new Set(payload.selectedIds))
    setSuggestion({ ids: payload.selectedIds })
    setCleanSummary(null)
    setCleanedIds(new Set())
    setPhase('done')
    setStatusText(t('health.suggestStatus'))
    setLogLines((prev) => [
      ...prev,
      `[gợi ý] robot đề xuất dọn ${payload.selectedIds.length} hạng mục an toàn`,
    ])
  }

  // Load the persisted clean log on mount, and listen for Smart Clean
  // suggestions + live log lines coming from the robot's belly buttons.
  useEffect(() => {
    if (!api) return
    api.getLogTail().then((lines) => setLogLines(lines)).catch(() => undefined)
    const unsubSuggest = api.onSmartSuggest((payload) =>
      applySuggestion(payload)
    )
    const unsubLog = api.onLogAppend(({ line }) =>
      setLogLines((prev) => [...prev, line])
    )
    // A suggestion may be waiting from before this page mounted.
    api
      .getPendingSuggestion()
      .then((payload) => {
        if (payload) applySuggestion(payload)
      })
      .catch(() => undefined)
    return () => {
      unsubSuggest()
      unsubLog()
    }
    // applySuggestion only uses stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // While a room is active, advance its wipe animation toward 90%
  // (the final 10% lands on the real completion event).
  useEffect(() => {
    if (phase !== 'scanning' && phase !== 'cleaning') return
    if (!activeRoomId) return
    const timer = window.setInterval(() => {
      setProgressById((prev) => {
        const cur = prev[activeRoomId] ?? 0
        if (cur >= 0.9) return prev
        return { ...prev, [activeRoomId]: Math.min(0.9, cur + 0.09) }
      })
    }, 300)
    return () => window.clearInterval(timer)
  }, [phase, activeRoomId])

  const rooms: RoomView[] = useMemo(() => {
    return CATEGORY_META.map((meta) => {
      const result = results?.find((r) => r.id === meta.id)
      const cleaned = cleanedIds.has(meta.id)
      const isActive = activeRoomId === meta.id
      let state: RoomView['state'] = 'dirty'
      let progress = progressRef.current[meta.id] ?? 0
      let detail = t('health.roomNotScanned')
      if (result) {
        if (cleaned) {
          state = 'clean'
          progress = 1
          detail = t('health.roomCleaned')
        } else if (result.sizeBytes > 0) {
          state = isActive ? 'cleaning' : 'dirty'
          detail = `${formatBytes(result.sizeBytes)} · ${formatCount(result.fileCount)} file`
        } else {
          state = 'clean'
          progress = 1
          detail = result.exists ? t('health.roomEmpty') : t('health.roomMissing')
        }
      } else if (isActive) {
        state = 'cleaning'
      }
      if (state === 'cleaning') progress = progressRef.current[meta.id] ?? 0
      return {
        id: meta.id,
        label: meta.name,
        detail,
        state,
        progress,
      }
    })
    // Recompute when the language changes so room labels follow it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, cleanedIds, activeRoomId, progressById, lang])

  const totalJunk = useMemo(
    () => (results ?? []).reduce((sum, r) => sum + r.sizeBytes, 0),
    [results]
  )
  const selectedTotal = useMemo(
    () =>
      (results ?? [])
        .filter((r) => selected.has(r.id))
        .reduce((sum, r) => sum + r.sizeBytes, 0),
    [results, selected]
  )

  /** Translated display name for any result id — fixed Health Check
   *  categories and context-scan groups alike; falls back to the
   *  backend's own name when no dictionary entry matches. */
  const displayName = (id: ScanResultId, fallback: string) =>
    CATEGORY_META.find((m) => m.id === id)?.name ??
    CONTEXT_CATEGORY_META.find((m) => m.id === id)?.name ??
    fallback
  const displayHint = (id: ScanResultId, fallback: string) =>
    CATEGORY_META.find((m) => m.id === id)?.hint ??
    CONTEXT_CATEGORY_META.find((m) => m.id === id)?.hint ??
    fallback

  /** Shared tail of every scan (plain + context): show the results,
   *  pre-tick the ones with junk, and report the totals. */
  const applyScanResults = (found: ScanCategoryResult[]) => {
    setResults(found)
    setSelected(
      new Set(found.filter((r) => r.sizeBytes > 0).map((r) => r.id))
    )
    const total = found.reduce((sum, r) => sum + r.sizeBytes, 0)
    const withJunk = found.filter((r) => r.sizeBytes > 0).length
    setStatusText(
      total > 0
        ? t('health.statusScanDone', {
            total: formatBytes(total),
            withJunk,
            count: found.length,
          })
        : t('health.statusScanClean')
    )
    setLogLines((prev) => [
      ...prev,
      `[quét] tìm thấy ${formatBytes(total)} trong ${found.length} hạng mục`,
    ])
    setPhase('done')
  }

  const runScan = async () => {
    if (!api || phase === 'scanning' || phase === 'cleaning') return
    setPhase('scanning')
    setCleanSummary(null)
    setCleanedIds(new Set())
    setProgressById({})
    setContextNote(null)
    setStatusText(t('health.statusScanning'))
    const unsub = api.onHealthProgress((update) => {
      if (update.phase === 'scanning') {
        setActiveRoomId(update.categoryId)
        setStatusText(t('health.statusScanningCat', { id: update.categoryId }))
      } else {
        setProgressById((prev) => ({ ...prev, [update.categoryId]: 1 }))
      }
    })
    try {
      const found = await api.scanHealth()
      applyScanResults(found)
    } catch (err) {
      setStatusText(t('health.statusScanError', { error: (err as Error).message }))
      setPhase('idle')
    } finally {
      setActiveRoomId(null)
      unsub()
    }
  }

  /** Context-aware scan (v0.7): detect what the user is looking at,
   *  SHOW it in the banner before anything is scanned, then scan
   *  only that context. Unknown windows and browsers without a cache
   *  category fall back to the plain Health Check scan — and the
   *  banner says so. */
  const runContextScan = async () => {
    if (!api || phase === 'scanning' || phase === 'cleaning') return
    setPhase('scanning')
    setCleanSummary(null)
    setCleanedIds(new Set())
    setProgressById({})
    setResults(null)
    setSelected(new Set())
    setSuggestion(null)
    setStatusText(t('health.contextDetecting'))
    setContextNote({ text: t('health.contextDetecting'), done: false })
    try {
      const ctx = await api.detectContext()
      if (!ctx.supported) {
        const platform = ctx.platform ?? '?'
        setContextNote({ text: t('health.ctx.windowsOnly', { platform }), done: true })
        setStatusText(t('health.statusIdle'))
        setPhase('idle')
        return
      }
      if (ctx.error) {
        setContextNote({ text: t('health.ctx.detectError', { error: ctx.error }), done: true })
        setStatusText(t('health.statusIdle'))
        setPhase('idle')
        return
      }
      if (ctx.kind === 'folder' && ctx.path) {
        const folderPath = ctx.path
        setContextNote({ text: t('health.ctx.scanningFolder', { path: folderPath }), done: false })
        setStatusText(t('health.statusScanning'))
        const found = await api.scanContextFolder(folderPath)
        applyScanResults(found)
        setContextNote({ text: t('health.ctx.scannedFolder', { path: folderPath }), done: true })
        return
      }
      if (ctx.kind === 'browser' && ctx.browser) {
        const browserName =
          ctx.browser === 'chrome'
            ? 'Chrome'
            : ctx.browser === 'edge'
              ? 'Edge'
              : ctx.browser === 'firefox'
                ? 'Firefox'
                : ctx.browser === 'brave'
                  ? 'Brave'
                  : ctx.browser === 'opera'
                    ? 'Opera'
                    : 'Vivaldi'
        if (ctx.browserUnsupported || (ctx.browser !== 'chrome' && ctx.browser !== 'edge')) {
          // Honest fallback: this browser has no cache category yet.
          setContextNote({ text: t('health.ctx.browserUnsupported', { browser: browserName }), done: true })
          setPhase('idle')
          await runScan()
          return
        }
        setContextNote({ text: t('health.ctx.scanningBrowser', { browser: browserName }), done: false })
        setStatusText(t('health.statusScanning'))
        const found = await api.scanContextBrowser(ctx.browser)
        applyScanResults(found)
        setContextNote({ text: t('health.ctx.scannedBrowser', { browser: browserName }), done: true })
        return
      }
      // Unknown window — fall back to the default Health Check scan.
      setContextNote({
        text: t('health.ctx.unknownFallback', { process: ctx.processName ?? '?' }),
        done: true,
      })
      setPhase('idle')
      await runScan()
    } catch (err) {
      setStatusText(t('health.ctx.scanError', { error: (err as Error).message }))
      setPhase('idle')
    } finally {
      setActiveRoomId(null)
    }
  }

  const runClean = async () => {
    if (!api || selected.size === 0) return
    setCleanBusy(true)
    setPhase('cleaning')
    const ids = [...selected]
    setStatusText(t('health.statusCleaning'))
    const unsub = api.onCleanProgress((update) => {
      if (update.phase === 'cleaning') {
        setActiveRoomId(update.categoryId)
      } else {
        setProgressById((prev) => ({ ...prev, [update.categoryId]: 1 }))
        setCleanedIds((prev) => new Set(prev).add(update.categoryId))
      }
    })
    try {
      const done = await api.cleanHealth(ids)
      setCleanSummary(done)
      const freed = done.reduce((sum, r) => sum + r.freedBytes, 0)
      const deleted = done.reduce((sum, r) => sum + r.deletedFiles, 0)
      const skipped = done.reduce((sum, r) => sum + r.skippedFiles, 0)
      setStatusText(
        t('health.statusCleanDone', {
          freed: formatBytes(freed),
          deleted: formatCount(deleted),
          skipped: formatCount(skipped),
        })
      )
      setLogLines((prev) => [
        ...prev,
        ...done.map(
          (r) =>
            `[dọn] ${r.categoryId}: giải phóng ${formatBytes(r.freedBytes)}, ${formatCount(r.deletedFiles)} file xóa, ${formatCount(r.skippedFiles)} file bỏ qua`
        ),
      ])
      setSelected(new Set())
      setPhase('done')
    } catch (err) {
      setStatusText(t('health.statusCleanError', { error: (err as Error).message }))
      setPhase('idle')
    } finally {
      setCleanBusy(false)
      setConfirmOpen(false)
      setActiveRoomId(null)
      unsub()
      api.getLogTail().then((lines) => setLogLines(lines)).catch(() => undefined)
    }
  }

  const toggleSelect = (id: ScanResultId) => {
    setSuggestion(null)
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    if (!results) return
    setSuggestion(null)
    const withJunk = results.filter((r) => r.sizeBytes > 0).map((r) => r.id)
    setSelected((prev) =>
      prev.size === withJunk.length ? new Set() : new Set(withJunk)
    )
  }

  const mapPhase = phase === 'scanning' || phase === 'cleaning' ? 'working' : phase === 'done' ? 'done' : 'idle'
  const busy = phase === 'scanning' || phase === 'cleaning'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-100">{t('health.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            {t('health.desc')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={runContextScan}
            disabled={busy || !api}
            className="flex items-center gap-2 rounded-lg border border-sky-500/60 bg-sky-500/10 px-4 py-2.5 text-sm font-semibold text-sky-200 hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Crosshair size={16} />
            {phase === 'scanning' ? t('health.scanning') : t('health.contextScan')}
          </button>
          <button
            type="button"
            onClick={runScan}
            disabled={busy || !api}
            className="flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play size={16} />
            {phase === 'scanning' ? t('health.scanning') : t('health.scan')}
          </button>
        </div>
      </div>

      {contextNote && (
        <div
          data-testid="context-note"
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
            contextNote.done
              ? 'border-sky-500/40 bg-sky-500/10 text-sky-100'
              : 'border-sky-500/60 bg-sky-500/15 text-sky-100'
          }`}
        >
          <Crosshair size={18} className="mt-0.5 shrink-0 text-sky-300" />
          <div className="min-w-0 flex-1 break-words">{contextNote.text}</div>
        </div>
      )}

      {!api && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          {t('app.noApiBefore')}
          <code>npm run dev</code>
          {t('app.noApiAfter')}
        </div>
      )}

      <RobotMap
        rooms={rooms}
        activeRoomId={activeRoomId}
        phase={mapPhase}
        statusText={statusText}
      />

      {suggestion && results && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-500/40 bg-teal-500/10 px-4 py-3">
          <Sparkles size={18} className="mt-0.5 shrink-0 text-teal-300" />
          <div className="min-w-0 flex-1 text-sm text-teal-100">
            <span className="font-semibold">
              {t('health.suggestTitle')}
            </span>{' '}
            {t('health.suggestBody', {
              list:
                suggestion.ids.length > 0
                  ? ` — ${suggestion.ids
                      .map(
                        (id) =>
                          CATEGORY_META.find((m) => m.id === id)?.name ?? id
                      )
                      .join(', ')}.`
                  : t('health.suggestNone'),
            })}
          </div>
          <button
            type="button"
            onClick={() => setSuggestion(null)}
            className="shrink-0 rounded-md p-1 text-teal-300 hover:bg-teal-500/20"
            aria-label={t('health.suggestHide')}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {results && (
        <div className="rounded-xl border border-slate-700 bg-slate-900/60">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
            <div className="text-sm text-slate-300">
              {t('health.totalFound')}{' '}
              <span className="font-bold text-teal-300">{formatBytes(totalJunk)}</span>
              {' · '}{t('health.selected')}{' '}
              <span className="font-bold text-slate-100">{formatBytes(selectedTotal)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleAll}
                disabled={busy}
                className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                {t('health.selectAll')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                disabled={busy || selected.size === 0}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 size={14} />
                {t('health.cleanBtn', { count: selected.size })}
              </button>
            </div>
          </div>
          <ul className="divide-y divide-slate-800">
            {results.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  checked={selected.has(r.id)}
                  disabled={busy || r.sizeBytes === 0}
                  onChange={() => toggleSelect(r.id)}
                  className="h-4 w-4 shrink-0 accent-teal-500"
                  aria-label={`${t('common.select')} ${displayName(r.id, r.name)}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-100">{displayName(r.id, r.name)}</span>
                    {cleanedIds.has(r.id) && (
                      <span className="flex items-center gap-1 rounded-full bg-teal-500/15 px-2 py-0.5 text-[11px] font-semibold text-teal-300">
                        <ShieldCheck size={11} /> {t('health.cleanedBadge')}
                      </span>
                    )}
                    {!r.exists && (
                      <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                        {t('health.notOnMachine')}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-slate-500">
                    {displayHint(r.id, r.description)} · {r.paths.join(' · ')}
                  </div>
                  {r.error && (
                    <div className="text-xs text-amber-400">{t('health.scanErrorLabel', { error: r.error })}</div>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-sm font-bold text-slate-100">
                    {formatBytes(r.sizeBytes)}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatCount(r.fileCount)} file
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {cleanSummary && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-500/40 bg-teal-500/10 px-4 py-3">
          <Brush size={18} className="mt-0.5 shrink-0 text-teal-300" />
          <div className="text-sm text-teal-100">
            <span className="font-semibold">{t('health.cleanDoneTitle')}</span>{' '}
            {t('health.freedSummary', {
              freed: formatBytes(cleanSummary.reduce((s, r) => s + r.freedBytes, 0)),
              parts: cleanSummary
                .map(
                  (r) =>
                    `${displayName(r.categoryId, r.categoryId)}: ${formatBytes(r.freedBytes)} (${formatCount(r.deletedFiles)} file)`
                )
                .join(' · '),
            })}
          </div>
        </div>
      )}

      <LogPanel lines={logLines} />

      <ConfirmDialog
        open={confirmOpen}
        title={t('health.confirmTitle')}
        items={(results ?? [])
          .filter((r) => selected.has(r.id))
          .map((r) => ({
            name: displayName(r.id, r.name),
            sizeBytes: r.sizeBytes,
          }))}
        note={t('health.confirmNote')}
        confirmLabel={t('health.confirmLabel')}
        busy={cleanBusy}
        onConfirm={runClean}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}
