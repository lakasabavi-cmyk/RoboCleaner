// Desktop overlay page — the robot that roams the whole desktop.
//
// This page runs in the small transparent overlay window owned by the
// main-process RobotEngine. The engine moves the WINDOW itself; this
// page only draws the robot sprite (same drawing as the in-app map,
// via src/lib/robotDraw) from the state the engine sends over IPC.
// The page background stays transparent so only the robot is visible.
//
// Loaded at #overlay (see src/main.tsx); body background is forced
// transparent here because index.css paints body slate-950 for the
// main window.
//
// v0.3 — four action buttons sit on the robot's belly (lower half of
// the body, below the sensor-eye ring): Cài đặt, Dọn nhanh, Dọn thông
// minh, Dọn tay. The window is click-through by default, so the
// buttons use hover activation: when the pointer is over a button the
// page tells the main process to make the window clickable (and the
// engine stops the robot so the button stays under the cursor); when
// the pointer leaves, the window goes click-through again. Clicks
// outside the buttons always pass through to the window below.

import { useEffect, useRef, useState } from 'react'
import { Hand, Settings, Sparkles, Zap } from 'lucide-react'
import { drawRobot } from '@/lib/robotDraw'
import type { RobotAction, RobotMode, RobotOverlayState } from '@/types/ipc'

const SIZE = 300
const RADIUS = 85

interface BellyButton {
  id: RobotAction
  label: string
  Icon: typeof Settings
}

const BUTTONS: BellyButton[] = [
  { id: 'settings', label: 'Cài đặt', Icon: Settings },
  { id: 'quick-clean', label: 'Dọn nhanh', Icon: Zap },
  { id: 'smart-clean', label: 'Dọn thông minh', Icon: Sparkles },
  { id: 'manual-clean', label: 'Dọn tay', Icon: Hand },
]

export default function OverlayRobot() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stateRef = useRef<RobotOverlayState>({
    angle: -Math.PI / 2,
    brush: 0,
    mode: 'idle',
    progress: 0,
    docked: true,
  })
  const interactiveRef = useRef(false)
  const lastModeRef = useRef<RobotMode>('idle')
  const [robotMode, setRobotMode] = useState<RobotMode>('idle')
  const [interactive, setInteractiveState] = useState(false)
  const [hovered, setHovered] = useState<RobotAction | null>(null)
  const [actionBusy, setActionBusy] = useState(false)

  // Track the robot mode (only re-render when it actually changes) so
  // the buttons can disable themselves while a job is running.
  useEffect(() => {
    document.body.style.background = 'transparent'
    document.documentElement.style.background = 'transparent'
    const api = window.electronAPI
    if (!api?.onRobotState) return
    return api.onRobotState((state) => {
      stateRef.current = state
      if (state.mode !== lastModeRef.current) {
        lastModeRef.current = state.mode
        setRobotMode(state.mode)
      }
    })
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = SIZE * dpr
    canvas.height = SIZE * dpr
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)

    let raf = 0
    const draw = () => {
      ctx.clearRect(0, 0, SIZE, SIZE)
      const s = stateRef.current
      // Eye expression (v0.3.2): sleepy while docked, hungry while
      // lots of trash is left (early in a job), focused while working,
      // happy when the job is done.
      const mood =
        s.mode === 'done'
          ? 'happy'
          : s.mode === 'idle'
            ? 'sleepy'
            : s.progress < 0.5
              ? 'hungry'
              : 'focused'
      ctx.save()
      ctx.translate(SIZE / 2, SIZE / 2)
      drawRobot(ctx, {
        radius: RADIUS,
        angle: s.angle,
        brush: s.brush,
        done: s.mode === 'done',
        mood,
      })
      ctx.restore()
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  const disabled = robotMode === 'working' || actionBusy

  /** Flip click-through on/off — only calls IPC when the value changes,
   *  so mousemove does not spam the main process. */
  const setInteractive = (next: boolean) => {
    if (interactiveRef.current === next) return
    interactiveRef.current = next
    setInteractiveState(next)
    window.electronAPI
      ?.setOverlayInteractive(next)
      .catch(() => undefined)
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
    try {
      await api.robotAction(action)
    } catch {
      // The main process logs the failure; the button just goes quiet.
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <div
      data-interactive={interactive}
      data-mode={robotMode}
      onMouseMove={onMouseMove}
      onMouseLeave={() => setInteractive(false)}
      style={{
        position: 'relative',
        width: SIZE,
        height: SIZE,
        background: 'transparent',
        overflow: 'hidden',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: SIZE, height: SIZE, display: 'block' }}
        role="img"
        aria-label="Robot hút bụi đang đi trên màn hình"
      />
      {/* Belly buttons: 2x2 grid on the lower half of the body, below
          the sensor-eye ring. Chips are small and subtle; they brighten
          on hover. The grid sits mostly inside the body circle (its
          bottom corners only just touch the body's edge). */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '64%',
          transform: 'translate(-50%, -50%)',
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 50px)',
          gap: 6,
        }}
      >
        {BUTTONS.map(({ id, label, Icon }) => {
          const isHovered = hovered === id
          return (
            <button
              key={id}
              type="button"
              data-action={id}
              title={label}
              aria-label={label}
              disabled={disabled}
              onMouseEnter={() => setHovered(id)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => runAction(id)}
              style={{
                width: 50,
                height: 30,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 1,
                padding: '2px 1px',
                background: isHovered
                  ? 'rgba(13, 148, 136, 0.88)'
                  : 'rgba(15, 23, 42, 0.78)',
                border: isHovered
                  ? '1px solid rgba(94, 234, 212, 0.75)'
                  : '1px solid rgba(94, 234, 212, 0.28)',
                borderRadius: 9,
                color: isHovered ? '#ffffff' : '#99f6e4',
                fontSize: 7.5,
                lineHeight: 1.05,
                textAlign: 'center',
                cursor: disabled ? 'default' : 'pointer',
                opacity: disabled ? 0.45 : isHovered ? 1 : 0.8,
              }}
            >
              <Icon size={13} strokeWidth={2.2} />
              <span>{label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
