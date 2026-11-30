// Charging dock — the robot's home on the taskbar (v0.3.2).
//
// This page runs in a small FIXED transparent window pinned just above
// the taskbar, under the robot's dock spot (see dockWindowPoint in
// robotMotion.ts). It draws the dock platform with two charging
// contacts and a bolt that glows teal while the robot is parked on it,
// dim grey while the robot is out working. It listens to the same
// robot:state broadcast as the overlay; only `docked` + `mode` matter
// here.
//
// v0.6 — the four action buttons moved here from the robot's belly
// (they crowded the body): icon-only 28x28 buttons flanking the
// platform, 2 on the left and 2 on the right. Hovering a button shows
// its text in the label line under the platform. The window is
// click-through by default, so the buttons use the same hover
// activation the overlay buttons used to have: while the pointer is
// over a button the main process makes the dock window clickable.
//
// Loaded at #dock (see src/main.tsx).

import { useEffect, useRef, useState } from 'react'
import { Hand, Settings, Sparkles, Zap } from 'lucide-react'
import { LanguageProvider, useLanguage } from '@/lib/i18n'
import type { RobotAction, RobotOverlayState } from '@/types/ipc'

const WIDTH = 420
const HEIGHT = 60
/** Platform: 260px wide, centered — same absolute position as before
 *  (the window grew from 260 to 420 around the same center). */
const PLATFORM_LEFT = 80
const PLATFORM_WIDTH = 260

interface DockButton {
  id: RobotAction
  Icon: typeof Settings
}

/** Left to right: Settings, Quick Clean on the left of the platform;
 *  Smart Clean, Manual Clean on the right. */
const BUTTONS: DockButton[] = [
  { id: 'settings', Icon: Settings },
  { id: 'quick-clean', Icon: Zap },
  { id: 'smart-clean', Icon: Sparkles },
  { id: 'manual-clean', Icon: Hand },
]

/** x of each button's left edge (28px wide). */
const BUTTON_X: Record<RobotAction, number> = {
  settings: 8,
  'quick-clean': 44,
  'smart-clean': 348,
  'manual-clean': 384,
}

function DockStationInner() {
  const { t } = useLanguage()
  const [docked, setDocked] = useState(true)
  const [mode, setMode] = useState<RobotOverlayState['mode']>('idle')
  const [hovered, setHovered] = useState<RobotAction | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const interactiveRef = useRef(false)

  useEffect(() => {
    document.body.style.background = 'transparent'
    document.documentElement.style.background = 'transparent'
    const api = window.electronAPI
    if (!api?.onRobotState) return
    return api.onRobotState((state) => {
      setDocked((prev) => (prev === state.docked ? prev : state.docked))
      setMode((prev) => (prev === state.mode ? prev : state.mode))
    })
  }, [])

  const disabled =
    mode === 'working' || mode === 'emptying' || actionBusy

  /** Flip click-through on/off — only calls IPC when the value
   *  changes, so mousemove does not spam the main process. */
  const setInteractive = (next: boolean) => {
    if (interactiveRef.current === next) return
    interactiveRef.current = next
    window.electronAPI?.setDockInteractive(next).catch(() => undefined)
  }

  const onMouseMove = (e: React.MouseEvent) => {
    const overButton =
      (e.target as HTMLElement).closest('button') !== null
    setInteractive(overButton && !disabled)
  }

  const runAction = async (action: RobotAction) => {
    const api = window.electronAPI
    if (!api || disabled) return
    setActionBusy(true)
    setInteractive(false)
    setHovered(null)
    try {
      await api.robotAction(action)
    } catch {
      // The main process logs the failure; the button just goes quiet.
    } finally {
      setActionBusy(false)
    }
  }

  const label = hovered
    ? t(`dock.action.${hovered}`)
    : mode === 'working'
      ? t('dock.working')
      : docked
        ? t('dock.charging')
        : t('dock.station')

  return (
    <div
      data-mode={mode}
      onMouseMove={onMouseMove}
      onMouseLeave={() => {
        setInteractive(false)
        setHovered(null)
      }}
      style={{
        position: 'relative',
        width: WIDTH,
        height: HEIGHT,
        background: 'transparent',
        overflow: 'hidden',
      }}
    >
      {/* Platform bar the parked robot rests on. */}
      <div
        style={{
          position: 'absolute',
          left: PLATFORM_LEFT,
          width: PLATFORM_WIDTH,
          top: 8,
          height: 22,
          background: '#1e293b',
          borderTop: '2px solid #14b8a6',
          borderBottom: '1px solid rgba(148, 163, 184, 0.35)',
          borderRadius: 8,
        }}
      />
      {/* Two metal charging contacts. */}
      <div
        style={{
          position: 'absolute',
          left: 176,
          top: 14,
          width: 26,
          height: 7,
          background: '#94a3b8',
          borderRadius: 3,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 218,
          top: 14,
          width: 26,
          height: 7,
          background: '#94a3b8',
          borderRadius: 3,
        }}
      />
      {/* Charging bolt: glows teal while docked, dim while away. */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 2,
          transform: 'translateX(-50%)',
          width: 26,
          height: 26,
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: docked ? '#0d9488' : '#334155',
          boxShadow: docked
            ? '0 0 12px rgba(45, 212, 191, 0.9)'
            : 'none',
          transition: 'background 0.4s, box-shadow 0.4s',
        }}
      >
        <Zap
          size={15}
          strokeWidth={2.5}
          color={docked ? '#ffffff' : '#64748b'}
          fill={docked ? '#ffffff' : 'none'}
        />
      </div>
      {/* Action buttons: icon-only, flanking the platform. Hovering
          one shows its text in the label line below. */}
      {BUTTONS.map(({ id, Icon }) => {
        const isHovered = hovered === id
        return (
          <button
            key={id}
            type="button"
            data-action={id}
            title={t(`dock.action.${id}`)}
            aria-label={t(`dock.action.${id}`)}
            disabled={disabled}
            onMouseEnter={() => setHovered(id)}
            onMouseLeave={() => setHovered(null)}
            onClick={() => runAction(id)}
            style={{
              position: 'absolute',
              left: BUTTON_X[id],
              top: 5,
              width: 28,
              height: 28,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: isHovered
                ? 'rgba(13, 148, 136, 0.88)'
                : 'rgba(15, 23, 42, 0.78)',
              border: isHovered
                ? '1px solid rgba(94, 234, 212, 0.75)'
                : '1px solid rgba(94, 234, 212, 0.28)',
              borderRadius: 8,
              color: isHovered ? '#ffffff' : '#99f6e4',
              cursor: disabled ? 'default' : 'pointer',
              opacity: disabled ? 0.45 : isHovered ? 1 : 0.8,
            }}
          >
            <Icon size={15} strokeWidth={2.2} />
          </button>
        )
      })}
      {/* Label line: charging status, or the hovered button's text. */}
      <div
        data-testid="dock-label"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 36,
          textAlign: 'center',
          fontSize: 9,
          letterSpacing: 1,
          color: hovered ? '#5eead4' : docked ? '#5eead4' : '#64748b',
        }}
      >
        {label}
      </div>
    </div>
  )
}

export default function DockStation() {
  return (
    <LanguageProvider>
      <DockStationInner />
    </LanguageProvider>
  )
}
