import { Clock3 } from 'lucide-react'
import { useLanguage } from '@/lib/i18n'

/** Placeholder for features planned after v0.1. Clearly disabled —
 *  it never pretends to work. */
export default function ComingSoon({
  title,
  description,
  points,
}: {
  title: string
  description: string
  points: string[]
}) {
  const { t } = useLanguage()
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-800 text-slate-400">
        <Clock3 size={30} />
      </div>
      <h1 className="mt-5 text-xl font-bold text-slate-100">{title}</h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">{description}</p>
      <span className="mt-4 rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300">
        {t('coming.badge')}
      </span>
      <ul className="mt-6 space-y-2 text-left text-sm text-slate-300">
        {points.map((p) => (
          <li key={p} className="flex items-start gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" />
            {p}
          </li>
        ))}
      </ul>
    </div>
  )
}
