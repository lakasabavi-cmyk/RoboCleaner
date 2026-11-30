// Expert mode (v0.4) — deep system files + Windows registry cleaning.
//
// FOR TECHNICIANS ONLY. The page opens behind a warning gate on EVERY
// entry (the component unmounts when you navigate away, so the gate
// comes back). Registry findings are listed one by one with their full
// key path + reason and NOTHING is pre-ticked; the main process exports
// a .reg backup of each key before deleting it, and a failed backup
// skips that item. Deep-file cleaning reuses the Health Check safety
// guards. On Linux the registry section honestly says it only runs on
// Windows — no fake scan results.

import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Database,
  FileWarning,
  History,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react'
import ConfirmDialog from '@/components/ConfirmDialog'
import LogPanel from '@/components/LogPanel'
import { formatBytes, formatCount, formatDateTime } from '@/lib/format'
import { useLanguage } from '@/lib/i18n'
import type {
  ExpertCleanResult,
  ExpertFileCategoryId,
  ExpertFileResult,
  RegistryBackupInfo,
  RegistryCategoryId,
  RegistryCleanItemResult,
  RegistryFinding,
} from '@/types/ipc'

// Registry + deep-file display names come from the dictionary (v0.6):
// the backend's name/description stay Vietnamese, so the renderer
// shows its own translated label + hint instead.
function useRegistryMeta(): { id: RegistryCategoryId; name: string; hint: string }[] {
  const { t } = useLanguage()
  return [
    { id: 'sharedDlls', name: t('expert.regCat.sharedDlls'), hint: t('expert.regCat.sharedDllsHint') },
    { id: 'uninstall', name: t('expert.regCat.uninstall'), hint: t('expert.regCat.uninstallHint') },
    { id: 'fileExts', name: t('expert.regCat.fileExts'), hint: t('expert.regCat.fileExtsHint') },
    { id: 'emptyKeys', name: t('expert.regCat.emptyKeys'), hint: t('expert.regCat.emptyKeysHint') },
    { id: 'com', name: t('expert.regCat.com'), hint: t('expert.regCat.comHint') },
    { id: 'appPaths', name: t('expert.regCat.appPaths'), hint: t('expert.regCat.appPathsHint') },
  ]
}

function useExpertFileMeta(): Record<ExpertFileCategoryId, { name: string; desc: string }> {
  const { t } = useLanguage()
  return {
    winUpdate: { name: t('expert.fileCat.winUpdate'), desc: t('expert.fileCat.winUpdateDesc') },
    memoryDumps: { name: t('expert.fileCat.memoryDumps'), desc: t('expert.fileCat.memoryDumpsDesc') },
    errorReports: { name: t('expert.fileCat.errorReports'), desc: t('expert.fileCat.errorReportsDesc') },
    prefetch: { name: t('expert.fileCat.prefetch'), desc: t('expert.fileCat.prefetchDesc') },
  }
}

function findingKey(f: RegistryFinding): string {
  return `${f.category}|${f.keyPath}|${f.valueName ?? ''}`
}

function findingLabel(f: RegistryFinding, defaultLabel: string): string {
  const value =
    f.kind === 'value'
      ? f.valueName
        ? ` [${f.valueName}]`
        : ` [${defaultLabel}]`
      : ''
  return `${f.keyPath}${value}`
}

export default function Expert() {
  const api = window.electronAPI
  const { t } = useLanguage()
  const REGISTRY_META = useRegistryMeta()
  const EXPERT_FILE_META = useExpertFileMeta()
  // Warning gate — false on every mount, so it shows on every entry.
  const [entered, setEntered] = useState(false)
  const [platform, setPlatform] = useState('')
  const isWin = platform === 'win32'

  const [logLines, setLogLines] = useState<string[]>([])
  const [statusText, setStatusText] = useState('')

  // Registry
  const [regItems, setRegItems] = useState<RegistryFinding[] | null>(null)
  const [regSelected, setRegSelected] = useState<Set<string>>(new Set())
  const [regBusy, setRegBusy] = useState(false)
  const [regError, setRegError] = useState('')
  const [regResults, setRegResults] = useState<RegistryCleanItemResult[] | null>(
    null
  )
  const [regConfirmOpen, setRegConfirmOpen] = useState(false)
  const [regCleanBusy, setRegCleanBusy] = useState(false)

  // Deep files
  const [fileResults, setFileResults] = useState<ExpertFileResult[] | null>(
    null
  )
  const [fileSelected, setFileSelected] = useState<
    Set<ExpertFileCategoryId>
  >(new Set())
  const [fileBusy, setFileBusy] = useState(false)
  const [fileConfirmOpen, setFileConfirmOpen] = useState(false)
  const [fileCleanBusy, setFileCleanBusy] = useState(false)
  const [fileSummary, setFileSummary] = useState<ExpertCleanResult[] | null>(
    null
  )

  // Backups
  const [backups, setBackups] = useState<RegistryBackupInfo[]>([])
  const [restoreTarget, setRestoreTarget] =
    useState<RegistryBackupInfo | null>(null)
  const [restoreBusy, setRestoreBusy] = useState(false)

  useEffect(() => {
    if (!api) return
    api.getAppInfo().then((info) => setPlatform(info.platform)).catch(() => undefined)
    api.getLogTail().then((lines) => setLogLines(lines)).catch(() => undefined)
    refreshBackups()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refreshBackups = () => {
    if (!api) return
    api
      .listRegistryBackups()
      .then((list) => setBackups(list))
      .catch(() => undefined)
  }

  const refreshLog = () => {
    if (!api) return
    api.getLogTail().then((lines) => setLogLines(lines)).catch(() => undefined)
  }

  const busy = regBusy || fileBusy || regCleanBusy || fileCleanBusy

  const regGrouped = useMemo(() => {
    if (!regItems) return []
    return REGISTRY_META.map((meta) => ({
      meta,
      items: regItems.filter((f) => f.category === meta.id),
    })).filter((g) => g.items.length > 0)
  }, [regItems])

  const regSelectedFindings = useMemo(
    () =>
      (regItems ?? []).filter((f) => regSelected.has(findingKey(f))),
    [regItems, regSelected]
  )

  const fileTotal = useMemo(
    () => (fileResults ?? []).reduce((s, r) => s + r.sizeBytes, 0),
    [fileResults]
  )
  const fileSelectedTotal = useMemo(
    () =>
      (fileResults ?? [])
        .filter((r) => fileSelected.has(r.id))
        .reduce((s, r) => s + r.sizeBytes, 0),
    [fileResults, fileSelected]
  )

  const runRegistryScan = async () => {
    if (!api || busy) return
    setRegBusy(true)
    setRegError('')
    setRegResults(null)
    setRegItems(null)
    setRegSelected(new Set())
    try {
      const result = await api.scanRegistry()
      if (!result.supported) {
        setRegError(t('expert.regScanUnsupported'))
        return
      }
      if (result.error) setRegError(result.error)
      setRegItems(result.items)
      setStatusText(
        result.items.length > 0
          ? t('expert.regScanDone', { count: result.items.length })
          : t('expert.regScanNone')
      )
    } catch (err) {
      setRegError(t('expert.regScanError', { error: (err as Error).message }))
    } finally {
      setRegBusy(false)
    }
  }

  const runRegistryClean = async () => {
    if (!api || regSelectedFindings.length === 0) return
    setRegCleanBusy(true)
    try {
      const done = await api.cleanRegistry(regSelectedFindings)
      setRegResults(done)
      const ok = done.filter((r) => r.ok).length
      const failed = done.length - ok
      setStatusText(
        t('expert.regCleanDone', { ok, failed })
      )
      setRegSelected(new Set())
      refreshBackups()
      refreshLog()
    } catch (err) {
      setRegError(t('expert.regCleanError', { error: (err as Error).message }))
    } finally {
      setRegCleanBusy(false)
      setRegConfirmOpen(false)
    }
  }

  const runFileScan = async () => {
    if (!api || busy) return
    setFileBusy(true)
    setFileSummary(null)
    setFileSelected(new Set())
    try {
      const found = await api.scanExpertFiles()
      setFileResults(found)
      setFileSelected(
        new Set(found.filter((r) => r.sizeBytes > 0).map((r) => r.id))
      )
      const total = found.reduce((s, r) => s + r.sizeBytes, 0)
      setStatusText(
        total > 0
          ? t('expert.filesScanDone', { total: formatBytes(total) })
          : t('expert.filesScanNone')
      )
    } catch (err) {
      setStatusText(t('expert.filesScanError', { error: (err as Error).message }))
    } finally {
      setFileBusy(false)
    }
  }

  const runFileClean = async () => {
    if (!api || fileSelected.size === 0) return
    setFileCleanBusy(true)
    try {
      const done = await api.cleanExpertFiles([...fileSelected])
      setFileSummary(done)
      const freed = done.reduce((s, r) => s + r.freedBytes, 0)
      const deleted = done.reduce((s, r) => s + r.deletedFiles, 0)
      const skipped = done.reduce((s, r) => s + r.skippedFiles, 0)
      setStatusText(
        t('expert.filesCleanDone', {
          freed: formatBytes(freed),
          deleted: formatCount(deleted),
          skipped: formatCount(skipped),
        })
      )
      setFileSelected(new Set())
      refreshLog()
    } catch (err) {
      setStatusText(t('expert.filesCleanError', { error: (err as Error).message }))
    } finally {
      setFileCleanBusy(false)
      setFileConfirmOpen(false)
    }
  }

  const runRestore = async () => {
    if (!api || !restoreTarget) return
    setRestoreBusy(true)
    try {
      const result = await api.restoreRegistryBackup(restoreTarget.fileName)
      setStatusText(
        result.ok
          ? t('expert.restoreDone', { file: restoreTarget.fileName })
          : t('expert.restoreError', { error: result.error ?? '?' })
      )
      refreshLog()
    } catch (err) {
      setStatusText(t('expert.restoreError', { error: (err as Error).message }))
    } finally {
      setRestoreBusy(false)
      setRestoreTarget(null)
    }
  }

  // ---- Warning gate (every entry) ----
  if (!entered) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <Wrench size={22} className="text-amber-400" />
            {t('expert.title')}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            {t('expert.desc')}
          </p>
        </div>
        <div className="max-w-2xl rounded-xl border border-red-500/50 bg-red-500/10 px-5 py-5">
          <div className="flex items-start gap-3">
            <ShieldAlert size={24} className="mt-0.5 shrink-0 text-red-400" />
            <div>
              <h2 className="text-base font-bold text-red-200">
                {t('expert.gateTitle')}
              </h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-red-100/90">
                <li>{t('expert.gateB1')}</li>
                <li>
                  {t('expert.gateB2a')}
                  <strong>{t('nav.health')}</strong>
                  {t('expert.gateB2b')}
                </li>
                <li>
                  {t('expert.gateB3a')}
                  <code>.reg</code>
                  {t('expert.gateB3b')}
                  <strong>{t('expert.backupsTitle')}</strong>
                  {t('expert.gateB3c')}
                </li>
                <li>{t('expert.gateB4')}</li>
              </ul>
              <button
                type="button"
                onClick={() => setEntered(true)}
                className="mt-4 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-500"
              >
                {t('expert.gateButton')}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-100">
          <Wrench size={22} className="text-amber-400" />
          {t('expert.title')}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          {t('expert.descLong')}
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        <span>
          {t('expert.warnStrip')}
        </span>
      </div>

      {statusText && (
        <div className="rounded-xl border border-slate-700 bg-slate-900/60 px-4 py-3 text-sm text-slate-200">
          {statusText}
        </div>
      )}

      {!api && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          {t('app.noApiBefore')}
          <code>npm run dev</code>
          {t('app.noApiAfter')}
        </div>
      )}

      {/* ---- Registry ---- */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/60">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
              <Database size={18} className="text-teal-300" />
              {t('expert.regTitle')}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {t('expert.regDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={runRegistryScan}
            disabled={busy || !api}
            className="flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play size={15} />
            {regBusy ? t('expert.scanning') : t('expert.scanReg')}
          </button>
        </div>

        {!isWin && platform !== '' && (
          <div className="flex items-start gap-3 px-4 py-4 text-sm text-slate-300">
            <FileWarning size={18} className="mt-0.5 shrink-0 text-amber-400" />
            <span>
              {t('expert.regNotWin', { platform })}
            </span>
          </div>
        )}

        {regError && (
          <div className="border-b border-slate-800 px-4 py-3 text-sm text-amber-300">
            {regError}
          </div>
        )}

        {regItems && (
          <>
            {regItems.length === 0 ? (
              <div className="flex items-center gap-2 px-4 py-4 text-sm text-teal-300">
                <ShieldCheck size={18} />
                {t('expert.regNone')}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
                  <div className="text-sm text-slate-300">
                    {t('expert.found')}{' '}
                    <span className="font-bold text-slate-100">
                      {t('expert.items', { count: regItems.length })}
                    </span>
                    {' · '}{t('expert.selected')}{' '}
                    <span className="font-bold text-slate-100">
                      {t('expert.items', { count: regSelected.size })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRegConfirmOpen(true)}
                    disabled={busy || regSelected.size === 0}
                    className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                    {t('expert.deleteSelected', { count: regSelected.size })}
                  </button>
                </div>
                <ul className="divide-y divide-slate-800">
                  {regGrouped.map(({ meta, items }) => (
                    <li key={meta.id}>
                      <div className="bg-slate-800/50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                        {meta.name} — {t('expert.items', { count: items.length })} · {meta.hint}
                      </div>
                      <ul className="divide-y divide-slate-800/70">
                        {items.map((f) => {
                          const key = findingKey(f)
                          const checked = regSelected.has(key)
                          return (
                            <li key={key} className="flex items-start gap-3 px-4 py-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={busy}
                                onChange={() =>
                                  setRegSelected((prev) => {
                                    const next = new Set(prev)
                                    if (next.has(key)) next.delete(key)
                                    else next.add(key)
                                    return next
                                  })
                                }
                                className="mt-0.5 h-4 w-4 shrink-0 accent-teal-500"
                                aria-label={`${t('common.select')} ${findingLabel(f, t('expert.defaultValue'))}`}
                              />
                              <div className="min-w-0">
                                <div className="break-all font-mono text-xs text-slate-200">
                                  {findingLabel(f, t('expert.defaultValue'))}
                                </div>
                                <div className="mt-0.5 text-xs text-slate-500">
                                  {f.reason}
                                </div>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}

        {regResults && (
          <div className="border-t border-slate-800 px-4 py-3">
            <div className="text-sm font-semibold text-slate-100">
              {t('expert.regResultTitle')}
            </div>
            <ul className="mt-2 space-y-1.5">
              {regResults.map((r, i) => (
                <li key={i} className="text-xs leading-relaxed">
                  {r.ok ? (
                    <span className="text-teal-300">
                      {t('expert.regResultOk', {
                        label: findingLabel(r.finding, t('expert.defaultValue')),
                        backup: r.backupFile ?? '',
                      })}
                    </span>
                  ) : (
                    <span className="text-red-300">
                      {t('expert.regResultFail', {
                        label: findingLabel(r.finding, t('expert.defaultValue')),
                        error: r.error ?? '',
                        backup: r.backupFile
                          ? t('expert.regResultBackup', { file: r.backupFile })
                          : '',
                      })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* ---- Deep system files ---- */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/60">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
              <FileWarning size={18} className="text-teal-300" />
              {t('expert.filesTitle')}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {t('expert.filesDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={runFileScan}
            disabled={busy || !api}
            className="flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play size={15} />
            {fileBusy ? t('expert.scanning') : t('expert.scanFiles')}
          </button>
        </div>

        {fileResults && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
              <div className="text-sm text-slate-300">
                {t('expert.filesTotal')}{' '}
                <span className="font-bold text-teal-300">
                  {formatBytes(fileTotal)}
                </span>
                {' · '}{t('expert.selected')}{' '}
                <span className="font-bold text-slate-100">
                  {formatBytes(fileSelectedTotal)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFileConfirmOpen(true)}
                disabled={busy || fileSelected.size === 0}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 size={14} />
                {t('expert.cleanBtn', { count: fileSelected.size })}
              </button>
            </div>
            <ul className="divide-y divide-slate-800">
              {fileResults.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={fileSelected.has(r.id)}
                    disabled={busy || r.sizeBytes === 0}
                    onChange={() =>
                      setFileSelected((prev) => {
                        const next = new Set(prev)
                        if (next.has(r.id)) next.delete(r.id)
                        else next.add(r.id)
                        return next
                      })
                    }
                    className="h-4 w-4 shrink-0 accent-teal-500"
                    aria-label={`${t('common.select')} ${EXPERT_FILE_META[r.id].name}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100">
                        {EXPERT_FILE_META[r.id].name}
                      </span>
                      {!r.exists && (
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                          {t('health.notOnMachine')}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {EXPERT_FILE_META[r.id].desc} · {r.paths.join(' · ')}
                    </div>
                    {r.error && (
                      <div className="text-xs text-amber-400">
                        {t('health.scanErrorLabel', { error: r.error })}
                      </div>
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
          </>
        )}

        {fileSummary && (
          <div className="border-t border-slate-800 px-4 py-3 text-sm text-teal-100">
            <span className="font-semibold">{t('expert.filesCleanDoneBox')}</span>{' '}
            {t('health.freedSummary', {
              freed: formatBytes(fileSummary.reduce((s, r) => s + r.freedBytes, 0)),
              parts: fileSummary
                .map(
                  (r) =>
                    `${EXPERT_FILE_META[r.categoryId].name}: ${formatBytes(r.freedBytes)} (${formatCount(r.deletedFiles)} file)`
                )
                .join(' · '),
            })}
          </div>
        )}
      </section>

      {/* ---- Backups & restore ---- */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/60">
        <div className="border-b border-slate-800 px-4 py-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
            <History size={18} className="text-teal-300" />
            {t('expert.backupsTitle')}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t('expert.backupsDesc')}
          </p>
        </div>
        {backups.length === 0 ? (
          <div className="px-4 py-4 text-sm text-slate-400">
            {t('expert.backupsEmpty')}
          </div>
        ) : (
          <ul className="divide-y divide-slate-800">
            {backups.map((b) => (
              <li key={b.fileName} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="break-all font-mono text-xs text-slate-200">
                    {b.fileName}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-500">
                    {b.keyPath} ·{' '}
                    {formatDateTime(b.createdAt)} ·{' '}
                    {formatBytes(b.sizeBytes)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRestoreTarget(b)}
                  disabled={busy || !isWin}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                >
                  <RotateCcw size={13} />
                  {t('expert.restoreBtn')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LogPanel lines={logLines} />

      <ConfirmDialog
        open={regConfirmOpen}
        title={t('expert.confirmRegTitle')}
        items={regSelectedFindings.map((f) => ({ name: findingLabel(f, t('expert.defaultValue')) }))}
        note={t('expert.confirmRegNote')}
        confirmLabel={t('expert.confirmRegLabel')}
        busy={regCleanBusy}
        onConfirm={runRegistryClean}
        onCancel={() => setRegConfirmOpen(false)}
      />

      <ConfirmDialog
        open={fileConfirmOpen}
        title={t('expert.confirmFilesTitle')}
        items={(fileResults ?? [])
          .filter((r) => fileSelected.has(r.id))
          .map((r) => ({ name: EXPERT_FILE_META[r.id].name, sizeBytes: r.sizeBytes }))}
        note={t('expert.confirmFilesNote')}
        confirmLabel={t('expert.confirmFilesLabel')}
        busy={fileCleanBusy}
        onConfirm={runFileClean}
        onCancel={() => setFileConfirmOpen(false)}
      />

      <ConfirmDialog
        open={restoreTarget !== null}
        title={t('expert.confirmRestoreTitle')}
        items={
          restoreTarget
            ? [{ name: `${restoreTarget.fileName} — ${restoreTarget.keyPath}` }]
            : []
        }
        note={t('expert.confirmRestoreNote')}
        confirmLabel={t('expert.confirmRestoreLabel')}
        busy={restoreBusy}
        onConfirm={runRestore}
        onCancel={() => setRestoreTarget(null)}
      />
    </div>
  )
}
