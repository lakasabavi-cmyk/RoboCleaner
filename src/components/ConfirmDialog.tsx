import { AlertTriangle, X } from 'lucide-react'
import { formatBytes } from '@/lib/format'
import { useLanguage } from '@/lib/i18n'

export interface ConfirmItem {
  name: string
  /** Shown when present; registry items have no size, so it is optional. */
  sizeBytes?: number
}

/** Confirmation dialog shown before ANY deletion. It lists exactly
 *  what will be deleted so the user confirms the real selection. */
export default function ConfirmDialog({
  open,
  title,
  items,
  note,
  confirmLabel,
  onConfirm,
  onCancel,
  busy,
}: {
  open: boolean
  title: string
  items: ConfirmItem[]
  note: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
  busy: boolean
}) {
  // Hook first: the early return below must not come before it.
  const { t } = useLanguage()
  if (!open) return null
  const hasSizes = items.some((i) => i.sizeBytes !== undefined)
  const total = items.reduce((sum, i) => sum + (i.sizeBytes ?? 0), 0)
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <AlertTriangle size={20} className="text-amber-400" />
            <h2 className="text-base font-semibold text-slate-100">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label={t('confirm.close')}
          >
            <X size={18} />
          </button>
        </div>
        <div className="max-h-64 overflow-y-auto px-5 py-4">
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.name}
                className="flex items-center justify-between rounded-lg bg-slate-800/70 px-3 py-2 text-sm"
              >
                <span className="text-slate-200">{item.name}</span>
                {item.sizeBytes !== undefined && (
                  <span className="font-semibold text-teal-300">
                    {formatBytes(item.sizeBytes)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate-400">{note}</p>
          {hasSizes && (
            <p className="mt-2 text-sm font-semibold text-slate-100">
              {t('confirm.total', { total: formatBytes(total) })}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-800 px-5 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            {t('confirm.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50"
          >
            {busy ? t('confirm.cleaning') : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
