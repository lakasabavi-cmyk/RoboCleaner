import { useEffect, useMemo, useRef, useState } from 'react'
import { FolderOpen, HardDrive, Play } from 'lucide-react'
import RobotMap, { type RoomView } from '@/components/RobotMap'
import { formatBytes, formatCount, formatDuration } from '@/lib/format'
import type {
  AnalyzeProgress,
  DiskAnalysisResult,
  DiskCategoryId,
  DriveInfo,
} from '@/types/ipc'

const CATEGORY_META: { id: DiskCategoryId; color: string }[] = [
  { id: 'images', color: '#38bdf8' },
  { id: 'video', color: '#f472b6' },
  { id: 'documents', color: '#facc15' },
  { id: 'music', color: '#a78bfa' },
  { id: 'archives', color: '#fb923c' },
  { id: 'other', color: '#94a3b8' },
]

const CATEGORY_NAMES: Record<DiskCategoryId, string> = {
  images: 'Hình ảnh',
  video: 'Video',
  documents: 'Tài liệu',
  music: 'Nhạc',
  archives: 'File nén / ảnh đĩa',
  other: 'Khác',
}

export default function DiskAnalyzer() {
  const api = window.electronAPI
  const [drives, setDrives] = useState<DriveInfo[]>([])
  const [root, setRoot] = useState('')
  const [analyzing, setAnalyzing] = useState(false)
  const [result, setResult] = useState<DiskAnalysisResult | null>(null)
  const [progress, setProgress] = useState<AnalyzeProgress | null>(null)
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null)
  const [progressById, setProgressById] = useState<Record<string, number>>({})
  const [statusText, setStatusText] = useState(
    'Chọn ổ đĩa hoặc thư mục rồi bấm “Phân tích” — tính năng này chỉ đọc, không xóa gì cả.'
  )
  const [error, setError] = useState<string | null>(null)
  const roamIndex = useRef(0)

  // Default root: largest drive on Windows, home on Linux.
  useEffect(() => {
    if (!api) return
    api
      .getDrives()
      .then((list) => {
        setDrives(list)
        const home = list.find((d) => d.label.includes('Home'))
        const sized = list.filter((d) => typeof d.totalBytes === 'number')
        if (sized.length > 0) {
          sized.sort((a, b) => (b.totalBytes ?? 0) - (a.totalBytes ?? 0))
          setRoot(sized[0].path)
        } else if (home) {
          setRoot(home.path)
        } else if (list.length > 0) {
          setRoot(list[0].path)
        }
      })
      .catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // While analyzing, the robot cycles through the rooms so it visibly
  // roams the whole map instead of sitting in one room.
  useEffect(() => {
    if (!analyzing) return
    const timer = window.setInterval(() => {
      const ids = CATEGORY_META.map((c) => c.id)
      roamIndex.current = (roamIndex.current + 1) % ids.length
      setActiveRoomId(ids[roamIndex.current])
      setProgressById((prev) => {
        const next = { ...prev }
        for (const id of ids) next[id] = Math.min(0.9, (next[id] ?? 0) + 0.05)
        return next
      })
    }, 2600)
    return () => window.clearInterval(timer)
  }, [analyzing])

  const rooms: RoomView[] = useMemo(() => {
    return CATEGORY_META.map((meta) => {
      const stat = result?.categories.find((c) => c.id === meta.id)
      if (!result) {
        return {
          id: meta.id,
          label: CATEGORY_NAMES[meta.id],
          detail: analyzing ? 'Đang phân tích…' : 'Chưa phân tích',
          state: (activeRoomId === meta.id && analyzing
            ? 'cleaning'
            : 'dirty') as RoomView['state'],
          progress: analyzing ? (progressById[meta.id] ?? 0) : 0,
        }
      }
      return {
        id: meta.id,
        label: CATEGORY_NAMES[meta.id],
        detail: stat
          ? `${formatBytes(stat.sizeBytes)} · ${formatCount(stat.fileCount)} file`
          : '—',
        state: 'clean',
        progress: 1,
      }
    })
  }, [result, analyzing, activeRoomId, progressById])

  const runAnalyze = async () => {
    if (!api || !root || analyzing) return
    setAnalyzing(true)
    setError(null)
    setResult(null)
    setProgress(null)
    setProgressById({})
    setStatusText(`Robot đang đi đo từng phòng trong ${root}…`)
    const unsub = api.onAnalyzeProgress((update) => {
      setProgress(update)
      setStatusText(
        `Đang phân tích ${root} — đã đọc ${formatCount(update.filesScanned)} file (${formatBytes(update.bytesSoFar)})…`
      )
    })
    try {
      const res = await api.analyzeDisk(root)
      setResult(res)
      setStatusText(
        `Xong trong ${formatDuration(res.durationMs)}: ${formatBytes(res.totalBytes)} trong ${formatCount(res.fileCount)} file${res.truncated ? ' (đã dừng ở giới hạn quét)' : ''}.`
      )
    } catch (err) {
      setError((err as Error).message)
      setStatusText('Phân tích lỗi — thử chọn thư mục khác.')
    } finally {
      setAnalyzing(false)
      setActiveRoomId(null)
      unsub()
    }
  }

  const pickFolder = async () => {
    if (!api) return
    const res = await api.selectFolder()
    if (!res.canceled && res.path) setRoot(res.path)
  }

  const total = result?.totalBytes ?? 0

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-100">Phân tích ổ đĩa</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Thống kê dung lượng từng loại dữ liệu đang chiếm dụng trên ổ cứng —
            hình ảnh, video, tài liệu, nhạc, file nén. Chỉ đọc, không xóa gì cả.
          </p>
        </div>
        <button
          type="button"
          onClick={runAnalyze}
          disabled={analyzing || !api || !root}
          className="flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play size={16} />
          {analyzing ? 'Đang phân tích…' : 'Phân tích'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <HardDrive size={16} className="text-slate-400" />
        <select
          value={root}
          onChange={(e) => setRoot(e.target.value)}
          disabled={analyzing}
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 disabled:opacity-50"
        >
          {drives.map((d) => (
            <option key={d.path} value={d.path}>
              {d.label}
              {typeof d.totalBytes === 'number'
                ? ` — ${formatBytes(d.totalBytes)} (trống ${formatBytes(d.freeBytes ?? 0)})`
                : ''}
            </option>
          ))}
          {root && !drives.some((d) => d.path === root) && (
            <option value={root}>{root} (thư mục đã chọn)</option>
          )}
        </select>
        <button
          type="button"
          onClick={pickFolder}
          disabled={analyzing || !api}
          className="flex items-center gap-2 rounded-lg border border-slate-600 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          <FolderOpen size={15} />
          Chọn thư mục…
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <RobotMap
        rooms={rooms}
        activeRoomId={activeRoomId}
        phase={analyzing ? 'working' : result ? 'done' : 'idle'}
        statusText={statusText}
      />

      {analyzing && progress && (
        <div className="rounded-xl border border-slate-700 bg-slate-900/60 px-4 py-3 text-sm text-slate-300">
          Đã đọc {formatCount(progress.filesScanned)} file ·{' '}
          {formatBytes(progress.bytesSoFar)}
          {progress.currentDir && (
            <span className="text-slate-500"> · {progress.currentDir}</span>
          )}
        </div>
      )}

      {result && (
        <>
          <div className="rounded-xl border border-slate-700 bg-slate-900/60 px-4 py-3">
            <div className="text-sm text-slate-300">
              Tổng cộng:{' '}
              <span className="font-bold text-teal-300">{formatBytes(total)}</span>
              {' · '}
              {formatCount(result.fileCount)} file trong{' '}
              {formatCount(result.dirCount)} thư mục
              {result.skippedEntries > 0 &&
                ` · ${formatCount(result.skippedEntries)} mục không đọc được đã bỏ qua`}
              {result.truncated && ' · đã dừng ở giới hạn 1.000.000 file'}
            </div>
            <div className="mt-3 flex h-4 w-full overflow-hidden rounded-full bg-slate-800">
              {result.categories.map((c) => {
                const color =
                  CATEGORY_META.find((m) => m.id === c.id)?.color ?? '#94a3b8'
                const pct = total > 0 ? (c.sizeBytes / total) * 100 : 0
                return (
                  <div
                    key={c.id}
                    title={`${c.name}: ${formatBytes(c.sizeBytes)}`}
                    style={{ width: `${pct}%`, backgroundColor: color }}
                  />
                )
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-700 bg-slate-900/60">
            <ul className="divide-y divide-slate-800">
              {result.categories.map((c) => {
                const color =
                  CATEGORY_META.find((m) => m.id === c.id)?.color ?? '#94a3b8'
                const pct = total > 0 ? (c.sizeBytes / total) * 100 : 0
                return (
                  <li key={c.id} className="px-4 py-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-100">{c.name}</span>
                      <span className="font-bold text-slate-100">
                        {formatBytes(c.sizeBytes)}
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          {pct.toFixed(1)}% · {formatCount(c.fileCount)} file
                        </span>
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-700 bg-slate-900/60">
            <div className="border-b border-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200">
              File lớn nhất ({result.topFiles.length})
            </div>
            <ul className="max-h-64 divide-y divide-slate-800 overflow-y-auto">
              {result.topFiles.map((f) => (
                <li
                  key={f.path}
                  className="flex items-center justify-between gap-3 px-4 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-300" title={f.path}>
                    {f.path}
                  </span>
                  <span className="shrink-0 font-semibold text-slate-100">
                    {formatBytes(f.sizeBytes)}
                  </span>
                </li>
              ))}
              {result.topFiles.length === 0 && (
                <li className="px-4 py-3 text-sm text-slate-500">
                  Không tìm thấy file nào.
                </li>
              )}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}
