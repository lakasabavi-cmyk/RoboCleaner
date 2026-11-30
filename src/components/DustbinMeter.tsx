// Dustbin meter (v0.5) — lives in the sidebar under the desktop-robot
// toggle, so the fill level is visible without opening any page.
//
// The robot's dustbin holds 500 MB. Every clean adds its freed bytes;
// when it fills up the robot drives itself to the Recycle Bin station
// (bottom-left) and empties. "Xả rác" runs the same sequence on demand
// while the robot is idle. The level arrives live over the
// 'dustbin:level' broadcast — no polling.

import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { formatBytes } from '@/lib/format'
import { useLanguage } from '@/lib/i18n'
import type { DustbinLevel, EmptyDustbinResult } from '@/types/ipc'

export default function DustbinMeter({
  level,
  onEmpty,
}: {
  level: DustbinLevel | null
  onEmpty: () => Promise<EmptyDustbinResult>
}) {
  const { t } = useLanguage()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  // A refusal note (e.g. "robot đang bận") clears itself after a few
  // seconds so it never sticks around.
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 4000)
    return () => clearTimeout(t)
  }, [note])

  const levelBytes = level?.levelBytes ?? 0
  const capacityBytes = level?.capacityBytes ?? 500 * 1024 * 1024
  const percent =
    capacityBytes > 0
      ? Math.min(1, levelBytes / capacityBytes)
      : 0
  const full = percent >= 1
  const emptying = level?.emptying ?? false
  const disabled = !level || levelBytes <= 0 || emptying || busy

  const handleEmpty = async () => {
    if (disabled) return
    setBusy(true)
    setNote(null)
    try {
      const result = await onEmpty()
      if (!result.ok && result.reason) setNote(result.reason)
    } catch {
      setNote(t('dustbin.failNote'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="border-t border-slate-800 px-4 py-3">
      <div className="flex items-center justify-between gap-2 text-sm text-slate-200">
        <span className="flex items-center gap-2">
          <Trash2 size={16} className="shrink-0 text-teal-300" />
          {t('dustbin.title')}
        </span>
        <span className="whitespace-nowrap text-xs text-slate-400">
          {formatBytes(levelBytes)} / {formatBytes(capacityBytes)}
        </span>
      </div>
      {/* Fill bar: teal normally, amber past 80%, red when full. */}
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800"
        role="progressbar"
        aria-valuenow={Math.round(percent * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t('dustbin.aria')}
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            full
              ? 'bg-red-500'
              : percent >= 0.8
                ? 'bg-amber-400'
                : 'bg-teal-500'
          }`}
          style={{ width: `${Math.round(percent * 100)}%` }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-[11px] leading-snug text-slate-500">
          {emptying
            ? t('dustbin.emptying')
            : full
              ? t('dustbin.full')
              : t('dustbin.hint')}
        </p>
        <button
          type="button"
          onClick={handleEmpty}
          disabled={disabled}
          className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
            disabled
              ? 'cursor-not-allowed bg-slate-800 text-slate-600'
              : 'bg-teal-500/15 text-teal-300 hover:bg-teal-500/25'
          }`}
        >
          {emptying ? t('dustbin.emptyingBtn') : t('dustbin.emptyBtn')}
        </button>
      </div>
      {note && (
        <p className="mt-1 text-[11px] leading-snug text-amber-400">{note}</p>
      )}
    </div>
  )
}
