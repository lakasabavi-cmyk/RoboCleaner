import {
  Bot,
  Copy,
  Gauge,
  HardDrive,
  HeartPulse,
  Power,
  Wand2,
  Wrench,
} from 'lucide-react'
import DustbinMeter from './DustbinMeter'
import type { DustbinLevel, EmptyDustbinResult } from '@/types/ipc'

export type PageId =
  | 'health'
  | 'analyzer'
  | 'duplicates'
  | 'startup'
  | 'smart'
  | 'optimizer'
  | 'expert'

interface NavItem {
  id: PageId
  label: string
  icon: typeof HeartPulse
  available: boolean
  badge?: string
}

const NAV: NavItem[] = [
  { id: 'health', label: 'Kiểm tra sức khỏe', icon: HeartPulse, available: true },
  { id: 'analyzer', label: 'Phân tích ổ đĩa', icon: HardDrive, available: true },
  { id: 'duplicates', label: 'Tìm file trùng lặp', icon: Copy, available: false, badge: 'Sắp có' },
  { id: 'startup', label: 'Ứng dụng khởi động', icon: Power, available: false, badge: 'Sắp có' },
  { id: 'smart', label: 'Dọn dẹp thông minh', icon: Wand2, available: false, badge: 'Sắp có' },
  { id: 'optimizer', label: 'Tối ưu hiệu suất', icon: Gauge, available: false, badge: 'Sắp có' },
  { id: 'expert', label: 'Chuyên gia', icon: Wrench, available: true, badge: 'Cẩn thận' },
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
          <div className="text-xs text-slate-400">Robot dọn rác Windows</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV.map((item) => {
          const Icon = item.icon
          const active = page === item.id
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
              title={item.available ? item.label : `${item.label} — sẽ có trong bản cập nhật tới`}
            >
              <Icon size={18} className="shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.badge && (
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                  {item.badge}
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
            Robot chạy khắp desktop
          </span>
          <input
            type="checkbox"
            checked={desktopRobot}
            onChange={onToggleDesktopRobot}
            className="h-4 w-4 shrink-0 accent-teal-500"
            aria-label="Robot chạy khắp desktop"
          />
        </label>
        <p className="mt-1 text-[11px] leading-snug text-slate-500">
          Bật: robot đi lại trên toàn màn hình, kể cả ngoài cửa sổ app. Tắt:
          robot chỉ chạy trong bản đồ.
        </p>
      </div>

      <DustbinMeter level={dustbin} onEmpty={onEmptyDustbin} />

      <div className="border-t border-slate-800 px-4 py-3 text-xs text-slate-500">
        <div>
          Phiên bản {version} · {platform}
        </div>
        <div className="mt-1">
          Chỉ xóa rác trong danh mục cho phép — không động vào tài liệu của bạn.
        </div>
      </div>
    </aside>
  )
}
