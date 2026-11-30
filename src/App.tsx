import { useEffect, useState } from 'react'
import Sidebar, { type PageId } from '@/components/Sidebar'
import HealthCheck from '@/pages/HealthCheck'
import DiskAnalyzer from '@/pages/DiskAnalyzer'
import Expert from '@/pages/Expert'
import Settings from '@/pages/Settings'
import ComingSoon from '@/pages/ComingSoon'
import { LanguageProvider, useLanguage } from '@/lib/i18n'
import type { DustbinLevel, EmptyDustbinResult } from '@/types/ipc'

type ComingSoonId = 'duplicates' | 'startup' | 'smart' | 'optimizer'

function AppInner() {
  const { t } = useLanguage()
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
    // The robot's dock buttons can ask the main window to switch page
    // (Manual Clean / Smart Clean go to Health Check; Settings goes
    // to the Settings page).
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
    if (!api) return Promise.resolve({ ok: false, reason: t('dustbin.failNote') })
    return api.emptyDustbin()
  }

  const coming: { title: string; description: string; points: string[] } | null =
    page === 'duplicates' ||
    page === 'startup' ||
    page === 'smart' ||
    page === 'optimizer'
      ? {
          title: t(`coming.${page}.title`),
          description: t(`coming.${page}.desc`),
          points: [
            t(`coming.${page}.p1`),
            t(`coming.${page}.p2`),
            t(`coming.${page}.p3`),
          ],
        }
      : null

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      <Sidebar
        page={page}
        onNavigate={setPage}
        version={version}
        platform={platform || t('app.loading')}
        desktopRobot={desktopRobot}
        onToggleDesktopRobot={toggleDesktopRobot}
        dustbin={dustbin}
        onEmptyDustbin={emptyDustbin}
      />
      <main className="min-w-0 flex-1 overflow-y-auto p-5">
        {page === 'health' && <HealthCheck />}
        {page === 'analyzer' && <DiskAnalyzer />}
        {page === 'expert' && <Expert />}
        {page === 'settings' && (
          <Settings
            desktopRobot={desktopRobot}
            onToggleDesktopRobot={toggleDesktopRobot}
          />
        )}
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

export default function App() {
  return (
    <LanguageProvider>
      <AppInner />
    </LanguageProvider>
  )
}
