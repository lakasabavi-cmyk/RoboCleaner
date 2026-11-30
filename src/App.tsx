import { useEffect, useState } from 'react'
import Sidebar, { type PageId } from '@/components/Sidebar'
import HealthCheck from '@/pages/HealthCheck'
import DiskAnalyzer from '@/pages/DiskAnalyzer'
import Expert from '@/pages/Expert'
import ComingSoon from '@/pages/ComingSoon'
import type { DustbinLevel, EmptyDustbinResult } from '@/types/ipc'

const COMING_SOON: Record<
  Exclude<PageId, 'health' | 'analyzer' | 'expert'>,
  { title: string; description: string; points: string[] }
> = {
  duplicates: {
    title: 'Tìm file trùng lặp',
    description:
      'Quét ổ đĩa hoặc thư mục chỉ định để lọc ra các file giống nhau về tên, dung lượng hoặc nội dung — rồi chọn giữ bản nào, xóa bản nào để giải phóng bộ nhớ.',
    points: [
      'So sánh theo nội dung (hash) chứ không chỉ theo tên',
      'Nhóm các bản trùng, giữ lại 1 bản gốc an toàn',
      'Xem trước và chọn từng file trước khi xóa',
    ],
  },
  startup: {
    title: 'Ứng dụng khởi động',
    description:
      'Liệt kê mọi chương trình tự chạy cùng Windows, cho tắt hoặc bật từng cái để rút ngắn thời gian mở máy.',
    points: [
      'Hiện rõ từng app khởi động cùng Windows và mức ảnh hưởng',
      'Tắt / bật bằng 1 lần bấm, có thể hoàn tác',
      'Cảnh báo khi tắt app hệ thống quan trọng',
    ],
  },
  smart: {
    title: 'Dọn dẹp thông minh',
    description:
      'Chạy nền tự động: xóa rác khi dung lượng rác vượt ngưỡng bạn đặt, hoặc ngay khi bạn vừa đóng trình duyệt web.',
    points: [
      'Ngưỡng rác tự đặt (ví dụ: trên 500 MB thì tự dọn)',
      'Dọn ngay khi đóng trình duyệt',
      'Chạy nền nhẹ, không làm phiền lúc bạn đang làm việc',
    ],
  },
  optimizer: {
    title: 'Tối ưu hiệu suất',
    description:
      'Đưa các ứng dụng chạy nền không cần thiết vào chế độ ngủ (Sleep mode) để tiết kiệm RAM, CPU và pin — mở lại là chạy ngay.',
    points: [
      'Liệt kê app chạy nền theo mức tốn RAM/CPU',
      'Sleep mode: dừng tạm thời, không gỡ cài đặt',
      'Đánh thức lại chỉ với 1 lần bấm',
    ],
  },
}

export default function App() {
  const [page, setPage] = useState<PageId>('health')
  const [version, setVersion] = useState(__APP_VERSION__)
  const [platform, setPlatform] = useState('')
  const [desktopRobot, setDesktopRobot] = useState(true)
  const [dustbin, setDustbin] = useState<DustbinLevel | null>(null)

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    api
      .getAppInfo()
      .then((info) => {
        setVersion(info.version)
        setPlatform(info.platform)
      })
      .catch(() => undefined)
    api
      .getRobotSettings()
      .then((s) => setDesktopRobot(s.desktopRobot))
      .catch(() => undefined)
    // Dustbin meter (v0.5): initial level + live updates whenever the
    // engine changes it (after a clean, or after the robot empties).
    api
      .getDustbinLevel()
      .then((level) => setDustbin(level))
      .catch(() => undefined)
    const unsubDustbin = api.onDustbinLevel((level) => setDustbin(level))
    // The robot's belly buttons can ask the main window to switch page
    // (Manual Clean / Smart Clean go to Health Check).
    const unsubNav = api.onNavigateRequest((payload) => {
      setPage(payload.page as PageId)
    })
    return () => {
      unsubDustbin()
      unsubNav()
    }
  }, [])

  const toggleDesktopRobot = () => {
    const api = window.electronAPI
    if (!api) return
    const next = !desktopRobot
    setDesktopRobot(next)
    api
      .setDesktopRobot(next)
      .then((s) => setDesktopRobot(s.desktopRobot))
      .catch(() => setDesktopRobot(!next))
  }

  const emptyDustbin = (): Promise<EmptyDustbinResult> => {
    const api = window.electronAPI
    if (!api) return Promise.resolve({ ok: false, reason: 'App chưa sẵn sàng.' })
    return api.emptyDustbin()
  }

  const coming = (page as keyof typeof COMING_SOON) in COMING_SOON
    ? COMING_SOON[page as Exclude<PageId, 'health' | 'analyzer' | 'expert'>]
    : null

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      <Sidebar
        page={page}
        onNavigate={setPage}
        version={version}
        platform={platform || 'đang tải…'}
        desktopRobot={desktopRobot}
        onToggleDesktopRobot={toggleDesktopRobot}
        dustbin={dustbin}
        onEmptyDustbin={emptyDustbin}
      />
      <main className="min-w-0 flex-1 overflow-y-auto p-5">
        {page === 'health' && <HealthCheck />}
        {page === 'analyzer' && <DiskAnalyzer />}
        {page === 'expert' && <Expert />}
        {coming && (
          <ComingSoon
            title={coming.title}
            description={coming.description}
            points={coming.points}
          />
        )}
      </main>
    </div>
  )
}
