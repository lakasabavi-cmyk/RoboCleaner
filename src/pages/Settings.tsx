// Settings page (v0.6) — language + desktop robot.
//
// Language: English / Tiếng Việt, default English, persisted in
// settings.json. The whole interface switches immediately (the
// LanguageProvider broadcasts the change to the dock/bin/overlay
// windows too). The desktop-robot toggle here is the same setting as
// the one in the sidebar — both stay in sync.

import { Bot, Check, Globe } from 'lucide-react'
import { useLanguage, type Language } from '@/lib/i18n'

const LANGUAGES: { id: Language; label: string; native: string }[] = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'vi', label: 'Tiếng Việt', native: 'Tiếng Việt' },
]

export default function Settings({
  desktopRobot,
  onToggleDesktopRobot,
}: {
  desktopRobot: boolean
  onToggleDesktopRobot: () => void
}) {
  const { t, lang, setLang } = useLanguage()

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-100">{t('settings.title')}</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          {t('settings.desc')}
        </p>
      </div>

      <section className="rounded-xl border border-slate-700 bg-slate-900/60">
        <div className="border-b border-slate-800 px-4 py-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
            <Globe size={18} className="text-teal-300" />
            {t('settings.languageTitle')}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t('settings.languageDesc')}
          </p>
        </div>
        <div className="space-y-2 px-4 py-4">
          {LANGUAGES.map((l) => {
            const active = lang === l.id
            return (
              <button
                key={l.id}
                type="button"
                data-language={l.id}
                onClick={() => setLang(l.id)}
                aria-pressed={active}
                className={`flex w-full items-center justify-between rounded-lg border px-4 py-3 text-left text-sm font-medium transition-colors ${
                  active
                    ? 'border-teal-500/60 bg-teal-500/10 text-teal-100'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <span>
                  {l.native}
                  {l.id === 'en' && (
                    <span className="ml-2 text-xs text-slate-400">
                      {t('settings.languageNote')}
                    </span>
                  )}
                </span>
                {active && <Check size={16} className="text-teal-300" />}
              </button>
            )
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-700 bg-slate-900/60">
        <div className="border-b border-slate-800 px-4 py-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
            <Bot size={18} className="text-teal-300" />
            {t('settings.robotTitle')}
          </h2>
        </div>
        <div className="px-4 py-4">
          <label className="flex cursor-pointer items-center justify-between gap-2 text-sm text-slate-200">
            <span className="flex items-center gap-2">
              <Bot size={16} className="shrink-0 text-teal-300" />
              {t('sidebar.robotToggle')}
            </span>
            <input
              type="checkbox"
              checked={desktopRobot}
              onChange={onToggleDesktopRobot}
              className="h-4 w-4 shrink-0 accent-teal-500"
              aria-label={t('sidebar.robotToggle')}
            />
          </label>
          <p className="mt-1 text-[11px] leading-snug text-slate-500">
            {t('sidebar.robotHint')}
          </p>
        </div>
      </section>
    </div>
  )
}
