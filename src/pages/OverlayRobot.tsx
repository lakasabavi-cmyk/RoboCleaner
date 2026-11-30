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
//
// v0.5.1 — redraw ONLY when a new robot state arrives from the
// engine (~20fps on its 50ms tick), not on every
// requestAnimationFrame at 60fps. The time-based animation (eye
// blink, saccade, brush phase) is driven by Date.now() inside the
// draw, so it still animates at the state rate — a third of the
// redraw work and a third of the CPU/RAM churn for the same visible
// motion. There is no second timer: the state stream IS the clock.
//
// v0.5 — while the robot is emptying into the Recycle Bin, the lid is
// open (lidOpen from the engine state) and small file-like particles
// rise out of the lid and drift toward the bin (bottom-left), fading
// out. The belly buttons stay disabled during 'emptying', exactly as
// during 'working'.

import { useEffect, useRef, useState } from 'react'
import { Hand, Settings, Sparkles, Zap } from 'lucide-react'
import { drawRobot } from '@/lib/robotDraw'
import type { RobotAction, RobotMode, RobotOverlayState } from '@/types/ipc'

const SIZE = 300
const RADIUS = 85

/** One file-like particle flying out of the open lid (v0.5). */
interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  rot: number
  vr: number
}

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
  /** One-frame draw, installed by the canvas effect; the state
   *  subscription calls it on every state arrival (v0.5.1). */
  const drawRef = useRef<((s: RobotOverlayState) => void) | null>(null)
  const stateRef = useRef<RobotOverlayState>({
    angle: -Math.PI / 2,
    brush: 0,
    mode: 'idle',
    progress: 0,
    docked: true,
    lidOpen: 0,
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
      // v0.5.1: the state stream is the redraw clock — one draw per
      // state (~20fps), no requestAnimationFrame loop.
      drawRef.current?.(state)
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

    // File particles for the empty sequence (v0.5): they pop up out of
    // the open lid and drift toward the bin (bottom-left of the
    // screen), fading out. Lightweight — capped at 48, spawned ~11/s.
    const particles: Particle[] = []
    let lastSpawn = 0
    let lastT = performance.now()

    // v0.5.1: one frame per call. Called once here (so the robot paints
    // immediately) and then on every state arrival from the engine.
    // dt is measured between frames, so the particle physics stays
    // correct at the ~50ms state rate.
    const drawFrame = (s: RobotOverlayState) => {
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastT) / 1000)
      lastT = now
      ctx.clearRect(0, 0, SIZE, SIZE)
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
        lidOpen: s.lidOpen ?? 0,
      })
      ctx.restore()

      // Spawn while the lid is open during the dump — fast enough
      // that the stream is visible within a fraction of a second.
      if (s.mode === 'emptying' && (s.lidOpen ?? 0) > 0.4) {
        if (now - lastSpawn > 60 && particles.length < 48) {
          lastSpawn = now
          particles.push({
            x: SIZE / 2 + (Math.random() * 24 - 12),
            y: SIZE / 2 - RADIUS * 0.55,
            vx: -30 - Math.random() * 60,
            vy: -60 - Math.random() * 60,
            life: 0,
            maxLife: 0.8 + Math.random() * 0.3,
            size: 9 + Math.random() * 5,
            rot: Math.random() * Math.PI,
            vr: (Math.random() - 0.5) * 6,
          })
        }
      }
      // Update + draw the particles (in window coordinates, so they
      // can fly past the robot toward the bin at the bottom-left).
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.life += dt
        if (p.life >= p.maxLife) {
          particles.splice(i, 1)
          continue
        }
        p.vy += 260 * dt
        p.vx -= 40 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.rot += p.vr * dt
        const alpha = 1 - p.life / p.maxLife
        ctx.save()
        ctx.globalAlpha = alpha
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        // A little file: bright white page with a teal edge and a
        // folded corner, so it reads against the dark body and the
        // desktop behind the robot.
        ctx.fillStyle = '#f0fdfa'
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.25)
        ctx.strokeStyle = '#14b8a6'
        ctx.lineWidth = 1.5
        ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.25)
        ctx.fillStyle = '#14b8a6'
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, 2.5)
        ctx.restore()
      }
    }
    drawRef.current = drawFrame
    drawFrame(stateRef.current)
    return () => {
      drawRef.current = null
    }
  }, [])

  const disabled =
    robotMode === 'working' || robotMode === 'emptying' || actionBusy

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
