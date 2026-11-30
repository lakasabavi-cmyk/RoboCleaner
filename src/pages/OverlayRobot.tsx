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

import { useEffect, useRef } from 'react'
import { drawRobot } from '@/lib/robotDraw'
import type { RobotOverlayState } from '@/types/ipc'

const SIZE = 120
const RADIUS = 34

export default function OverlayRobot() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stateRef = useRef<RobotOverlayState>({
    angle: -Math.PI / 2,
    brush: 0,
    mode: 'idle',
    progress: 0,
  })

  useEffect(() => {
    document.body.style.background = 'transparent'
    document.documentElement.style.background = 'transparent'
    const api = window.electronAPI
    if (!api?.onRobotState) return
    return api.onRobotState((state) => {
      stateRef.current = state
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
      ctx.save()
      ctx.translate(SIZE / 2, SIZE / 2)
      drawRobot(ctx, {
        radius: RADIUS,
        angle: s.angle,
        brush: s.brush,
        done: s.mode === 'done',
      })
      ctx.restore()
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div
      style={{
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
    </div>
  )
}
