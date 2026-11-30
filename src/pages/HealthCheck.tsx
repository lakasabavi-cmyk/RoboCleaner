import { useEffect, useMemo, useRef, useState } from 'react'
import { Brush, Play, ShieldCheck, Trash2 } from 'lucide-react'
import RobotMap, { type RoomView } from '@/components/RobotMap'
import ConfirmDialog from '@/components/ConfirmDialog'
import LogPanel from '@/components/LogPanel'
import { formatBytes, formatCount } from '@/lib/format'
import type {
  CleanResult,
  JunkCategoryId,
  ScanCategoryResult,
} from '@/types/ipc'

const CATEGORY_META: { id: JunkCategoryId; name: string; hint: string }[] = [
  { id: 'winTemp', name: 'Bộ nhớ tạm Windows', hint: 'Windows\\Temp' },
  { id: 'userTemp', name: 'Bộ nhớ tạm người dùng', hint: '%TEMP%' },
  { id: 'recycleBin', name: 'Thùng rác', hint: 'Recycle Bin' },
  { id: 'chromeCache', name: 'Cache Chrome', hint: 'Chrome Cache' },
  { id: 'edgeCache', name: 'Cache Edge', hint: 'Edge Cache' },
  { id: 'thumbnails', name: 'Cache hình thu nhỏ', hint: 'thumbcache' },
  { id: 'logs', name: 'File nhật ký (log)', hint: '*.log' },
]

type WorkPhase = 'idle' | 'scanning' | 'cleaning' | 'done'

export default function HealthCheck() {
  const api = window.electronAPI
  const [results, setResults] = useState<ScanCategoryResult[] | null>(null)
  const [selected, setSelected] = useState<Set<JunkCategoryId>>(new Set())
  const [phase, setPhase] = useState<WorkPhase>('idle')
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null)
  const [progressById, setProgressById] = useState<Record<string, number>>({})
  const [cleanedIds, setCleanedIds] = useState<Set<JunkCategoryId>>(new Set())
  const [cleanSummary, setCleanSummary] = useState<CleanResult[] | null>(null)
  const [logLines, setLogLines] = useState<string[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [cleanBusy, setCleanBusy] = useState(false)
  const [statusText, setStatusText] = useState(
    'Robot đang đợi ở dock — bấm “Quét ngay” để bắt đầu.'
  )
  const progressRef = useRef(progressById)
  progressRef.current = progressById

  // Load the persisted clean log on mount.
  useEffect(() => {
    if (!api) return
    api.getLogTail().then((lines) => setLogLines(lines)).catch(() => undefined)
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
      let detail = 'Chưa quét'
      if (result) {
        if (cleaned) {
          state = 'clean'
          progress = 1
          detail = 'Đã dọn sạch'
        } else if (result.sizeBytes > 0) {
          state = isActive ? 'cleaning' : 'dirty'
          detail = `${formatBytes(result.sizeBytes)} · ${formatCount(result.fileCount)} file`
        } else {
          state = 'clean'
          progress = 1
          detail = result.exists ? 'Trống — không có rác' : 'Không tìm thấy trên máy này'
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, cleanedIds, activeRoomId, progressById])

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

  const runScan = async () => {
    if (!api || phase === 'scanning' || phase === 'cleaning') return
    setPhase('scanning')
    setCleanSummary(null)
    setCleanedIds(new Set())
    setProgressById({})
    setStatusText('Robot đang đi quét từng khu vực…')
    const unsub = api.onHealthProgress((update) => {
      if (update.phase === 'scanning') {
        setActiveRoomId(update.categoryId)
        setStatusText(`Đang quét: ${update.categoryId}…`)
      } else {
        setProgressById((prev) => ({ ...prev, [update.categoryId]: 1 }))
      }
    })
    try {
      const found = await api.scanHealth()
      setResults(found)
      setSelected(
        new Set(found.filter((r) => r.sizeBytes > 0).map((r) => r.id))
      )
      const total = found.reduce((sum, r) => sum + r.sizeBytes, 0)
      const withJunk = found.filter((r) => r.sizeBytes > 0).length
      setStatusText(
        total > 0
          ? `Quét xong: tìm thấy ${formatBytes(total)} rác trong ${withJunk}/${found.length} hạng mục. Tick chọn rồi bấm “Dọn dẹp”.`
          : 'Quét xong: máy đã sạch, không tìm thấy rác trong các hạng mục này.'
      )
      setLogLines((prev) => [
        ...prev,
        `[quét] tìm thấy ${formatBytes(total)} trong ${found.length} hạng mục`,
      ])
      setPhase('done')
    } catch (err) {
      setStatusText(`Quét lỗi: ${(err as Error).message}`)
      setPhase('idle')
    } finally {
      setActiveRoomId(null)
      unsub()
    }
  }

  const runClean = async () => {
    if (!api || selected.size === 0) return
    setCleanBusy(true)
    setPhase('cleaning')
    const ids = [...selected]
    setStatusText('Robot đang dọn từng khu vực đã chọn…')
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
        `Dọn xong: giải phóng ${formatBytes(freed)} (${formatCount(deleted)} file đã xóa, ${formatCount(skipped)} file đang bị khóa nên bỏ qua).`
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
      setStatusText(`Dọn lỗi: ${(err as Error).message}`)
      setPhase('idle')
    } finally {
      setCleanBusy(false)
      setConfirmOpen(false)
      setActiveRoomId(null)
      unsub()
      api.getLogTail().then((lines) => setLogLines(lines)).catch(() => undefined)
    }
  }

  const toggleSelect = (id: JunkCategoryId) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    if (!results) return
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
          <h1 className="text-xl font-bold text-slate-100">Kiểm tra sức khỏe</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Quét nhanh toàn bộ hệ thống để phát hiện tập tin thừa và các yếu tố
            làm chậm máy — chỉ với một lần nhấn. Robot sẽ đi từng phòng trên
            bản đồ, phòng nào dọn xong sẽ chuyển sang màu sạch.
          </p>
        </div>
        <button
          type="button"
          onClick={runScan}
          disabled={busy || !api}
          className="flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play size={16} />
          {phase === 'scanning' ? 'Đang quét…' : 'Quét ngay'}
        </button>
      </div>

      {!api && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Chưa kết nối được với Electron — hãy chạy app bằng{' '}
          <code>npm run dev</code> để dùng tính năng này.
        </div>
      )}

      <RobotMap
        rooms={rooms}
        activeRoomId={activeRoomId}
        phase={mapPhase}
        statusText={statusText}
      />

      {results && (
        <div className="rounded-xl border border-slate-700 bg-slate-900/60">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
            <div className="text-sm text-slate-300">
              Tổng rác tìm thấy:{' '}
              <span className="font-bold text-teal-300">{formatBytes(totalJunk)}</span>
              {' · '}Đã chọn:{' '}
              <span className="font-bold text-slate-100">{formatBytes(selectedTotal)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleAll}
                disabled={busy}
                className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                Chọn / bỏ chọn tất cả
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                disabled={busy || selected.size === 0}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 size={14} />
                Dọn dẹp ({selected.size})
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
                  aria-label={`Chọn ${r.name}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-100">{r.name}</span>
                    {cleanedIds.has(r.id) && (
                      <span className="flex items-center gap-1 rounded-full bg-teal-500/15 px-2 py-0.5 text-[11px] font-semibold text-teal-300">
                        <ShieldCheck size={11} /> Đã dọn
                      </span>
                    )}
                    {!r.exists && (
                      <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                        Không có trên máy này
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-slate-500">
                    {r.description} · {r.paths.join(' · ')}
                  </div>
                  {r.error && (
                    <div className="text-xs text-amber-400">Lỗi quét: {r.error}</div>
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
            <span className="font-semibold">Đã dọn xong.</span> Giải phóng{' '}
            <span className="font-bold">
              {formatBytes(cleanSummary.reduce((s, r) => s + r.freedBytes, 0))}
            </span>
            {' — '}
            {cleanSummary
              .map(
                (r) =>
                  `${r.categoryId}: ${formatBytes(r.freedBytes)} (${formatCount(r.deletedFiles)} file)`
              )
              .join(' · ')}
            . Mọi thao tác đã ghi vào nhật ký bên dưới.
          </div>
        </div>
      )}

      <LogPanel lines={logLines} />

      <ConfirmDialog
        open={confirmOpen}
        title="Xác nhận dọn dẹp"
        items={(results ?? [])
          .filter((r) => selected.has(r.id))
          .map((r) => ({ name: r.name, sizeBytes: r.sizeBytes }))}
        note="Robot sẽ chỉ xóa file bên trong các hạng mục đã chọn ở trên. Tài liệu, ảnh, video và file hệ thống của bạn không nằm trong danh sách này và sẽ không bị động vào. File đang bị chương trình khác khóa sẽ được bỏ qua."
        confirmLabel="Dọn ngay"
        busy={cleanBusy}
        onConfirm={runClean}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}
