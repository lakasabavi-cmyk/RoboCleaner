import {
  Bot,
  Copy,
  Gauge,
  HardDrive,
  HeartPulse,
  Power,
  Settings,
  Wand2,
  Wrench,
} from 'lucide-react'
import DustbinMeter from './DustbinMeter'
import { useLanguage } from '@/lib/i18n'
import type { DustbinLevel, EmptyDustbinResult } from '@/types/ipc'

export type PageId =
  | 'health'
  | 'analyzer'
  | 'duplicates'
  | 'startup'
  | 'smart'
  | 'optimizer'
  | 'expert'
  | 'settings'

interface NavItem {
  id: PageId
  labelKey: string
  icon: typeof HeartPulse
  available: boolean
  badgeKey?: string
}

const NAV: NavItem[] = [
  { id: 'health', labelKey: 'nav.health', icon: HeartPulse, available: true },
  { id: 'analyzer', labelKey: 'nav.analyzer', icon: HardDrive, available: true },
  { id: 'duplicates', labelKey: 'nav.duplicates', icon: Copy, available: false, badgeKey: 'nav.comingSoon' },
  { id: 'startup', labelKey: 'nav.startup', icon: Power, available: false, badgeKey: 'nav.comingSoon' },
  { id: 'smart', labelKey: 'nav.smart', icon: Wand2, available: false, badgeKey: 'nav.comingSoon' },
  { id: 'optimizer', labelKey: 'nav.optimizer', icon: Gauge, available: false, badgeKey: 'nav.comingSoon' },
  { id: 'expert', labelKey: 'nav.expert', icon: Wrench, available: true, badgeKey: 'nav.careful' },
  { id: 'settings', labelKey: 'nav.settings', icon: Settings, available: true },
]

export default function Sidebar({
  page,
  onNavigate,
  version,
  platform,
  desktopRobot,
  onToggleDesktopRobot,
  dustbin,
  onEmptyDustbin,
}: {
  page: PageId
  onNavigate: (page: PageId) => void
  version: string
  platform: string
  desktopRobot: boolean
  onToggleDesktopRobot: () => void
  dustbin: DustbinLevel | null
  onEmptyDustbin: () => Promise<EmptyDustbinResult>
}) {
  const { t } = useLanguage()

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-900">
      <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-4">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-500 text-slate-950">
          <Bot size={26} strokeWidth={2.2} />
        </div>
        <div>
          <div className="text-lg font-bold leading-tight text-slate-100">
            RoboCleaner
          </div>
          <div className="text-xs text-slate-400">{t('app.tagline')}</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV.map((item) => {
          const Icon = item.icon
          const active = page === item.id
          const label = t(item.labelKey)
          return (
            <button
              key={item.id}
              type="button"
              disabled={!item.available}
              onClick={() => onNavigate(item.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                active
                  ? 'bg-teal-500/15 text-teal-300'
                  : item.available
                    ? 'text-slate-300 hover:bg-slate-800 hover:text-slate-100'
                    : 'cursor-not-allowed text-slate-600'
              }`}
              title={item.available ? label : t('nav.comingSoonTitle', { label })}
            >
              <Icon size={18} className="shrink-0" />
              <span className="flex-1">{label}</span>
              {item.badgeKey && (
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                  {t(item.badgeKey)}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="border-t border-slate-800 px-4 py-3">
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

      <DustbinMeter level={dustbin} onEmpty={onEmptyDustbin} />

      <div className="border-t border-slate-800 px-4 py-3 text-xs text-slate-500">
        <div>
          {t('app.version', { version, platform })}
        </div>
        <div className="mt-1">
          {t('app.safetyNote')}
        </div>
      </div>
    </aside>
  )
}
