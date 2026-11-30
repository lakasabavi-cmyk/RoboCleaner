import { ScrollText } from 'lucide-react'

/** Scrolling activity log — shows what the app scanned, cleaned and
 *  freed, newest lines at the bottom. */
export default function LogPanel({
  lines,
  title = 'Nhật ký hoạt động',
}: {
  lines: string[]
  title?: string
}) {
  return (
    <div className="rounded-xl border border-slate-700 bg-slate-900/60">
      <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-2.5">
        <ScrollText size={16} className="text-teal-400" />
        <span className="text-sm font-semibold text-slate-200">{title}</span>
      </div>
      <div className="h-44 overflow-y-auto px-4 py-2 font-mono text-xs leading-relaxed text-slate-400">
        {lines.length === 0 ? (
          <p className="text-slate-500">
            Chưa có hoạt động nào. Bấm “Quét ngay” để robot bắt đầu làm việc.
          </p>
        ) : (
          lines.map((line, i) => <p key={`${i}-${line.slice(0, 24)}`}>{line}</p>)
        )}
      </div>
    </div>
  )
}
