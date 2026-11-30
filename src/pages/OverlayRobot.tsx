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
// v0.6 — the four action buttons moved OFF the robot's belly onto the
// charging dock (they crowded the body and the eyes slipped behind
// them). The overlay is now just the robot: no buttons, no hover
// activation, no pause-while-hovering — the window stays click-through
// all the time.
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
// out.

import { useEffect, useRef, useState } from 'react'
import { drawRobot } from '@/lib/robotDraw'
import { LanguageProvider, useLanguage } from '@/lib/i18n'
import type { RobotMode, RobotOverlayState } from '@/types/ipc'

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

function OverlayRobotInner() {
  const { t } = useLanguage()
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
  const lastModeRef = useRef<RobotMode>('idle')
  const [robotMode, setRobotMode] = useState<RobotMode>('idle')

  // Track the robot mode (only re-render when it actually changes)
  // so the mood follows the job.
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

  return (
    <div
      data-mode={robotMode}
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
        aria-label={t('overlay.aria')}
      />
    </div>
  )
}

export default function OverlayRobot() {
  return (
    <LanguageProvider>
      <OverlayRobotInner />
    </LanguageProvider>
  )
}
