// RobotMap — the app's identity. The disk / system is drawn as a
// floor plan: one room per scan area. While a scan or clean runs, a
// little robot vacuum roams from room to room (through the doors and
// the hallway — never through walls), its path traced behind it, and
// each room changes from dirty to clean as it is processed.
//
// The animation is a plain canvas + requestAnimationFrame loop. Room
// geometry is derived from the room list, so the same component serves
// Health Check (7 junk rooms) and Disk Analyzer (6 type rooms).

import { useEffect, useMemo, useRef } from 'react'

export type RoomState = 'dirty' | 'cleaning' | 'clean'

export interface RoomView {
  id: string
  label: string
  detail: string
  state: RoomState
  /** 0..1 — how much of this room is done (cleaning progress). */
  progress: number
}

export type MapPhase = 'idle' | 'working' | 'done'

interface RoomGeom {
  id: string
  x: number
  y: number
  w: number
  h: number
  doorX: number
  doorY: number
  top: boolean
}

const W = 760
const H = 470
const MARGIN = 16
const GAP = 10
const HALLWAY_H = 64
const ROBOT_R = 15
const ROBOT_SPEED = 150 // px per second

function hashSeed(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function layoutRooms(count: number): {
  rooms: RoomGeom[]
  hallwayY: number
  dock: { x: number; y: number }
} {
  const cols = Math.max(1, Math.ceil(count / 2))
  const roomW = (W - 2 * MARGIN - (cols - 1) * GAP) / cols
  const roomH = (H - 2 * MARGIN - HALLWAY_H - GAP) / 2
  const hallwayY = MARGIN + roomH + GAP / 2 + HALLWAY_H / 2
  const rooms: RoomGeom[] = []
  for (let i = 0; i < count; i++) {
    const top = i < cols
    const col = top ? i : i - cols
    const x = MARGIN + col * (roomW + GAP)
    const y = top ? MARGIN : MARGIN + roomH + GAP + HALLWAY_H
    rooms.push({
      id: '',
      x,
      y,
      w: roomW,
      h: roomH,
      doorX: x + roomW / 2,
      doorY: top ? y + roomH : y,
      top,
    })
  }
  return {
    rooms,
    hallwayY,
    dock: { x: MARGIN + 34, y: hallwayY },
  }
}

interface DustDot {
  rx: number
  ry: number
  r: number
}

export default function RobotMap({
  rooms,
  activeRoomId,
  phase,
  statusText,
}: {
  rooms: RoomView[]
  activeRoomId: string | null
  phase: MapPhase
  statusText: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const propsRef = useRef({ rooms, activeRoomId, phase })
  propsRef.current = { rooms, activeRoomId, phase }

  // Deterministic dust specks per room (seeded by room id).
  const dust = useMemo(() => {
    const map = new Map<string, DustDot[]>()
    for (const room of rooms) {
      const rand = mulberry32(hashSeed(room.id))
      const dots: DustDot[] = []
      for (let i = 0; i < 16; i++) {
        dots.push({
          rx: 0.08 + rand() * 0.84,
          ry: 0.22 + rand() * 0.68,
          r: 1.5 + rand() * 2.5,
        })
      }
      map.set(room.id, dots)
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms.map((r) => r.id).join(',')])

  const coverage = useMemo(() => {
    if (rooms.length === 0) return 0
    const sum = rooms.reduce(
      (acc, r) => acc + (r.state === 'clean' ? 1 : r.state === 'cleaning' ? r.progress : 0),
      0
    )
    return Math.round((sum / rooms.length) * 100)
  }, [rooms])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = W * dpr
    canvas.height = H * dpr
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)

    const layout = layoutRooms(Math.max(rooms.length, 1))
    const geomById = new Map<string, RoomGeom>()
    layout.rooms.forEach((g, i) => {
      const room = propsRef.current.rooms[i]
      if (room) geomById.set(room.id, { ...g, id: room.id })
    })

    // Mutable robot state — lives outside React state on purpose.
    const robot = {
      x: layout.dock.x,
      y: layout.dock.y,
      angle: 0,
      brush: 0,
      trail: [] as { x: number; y: number }[],
      queue: [] as { x: number; y: number }[],
      roamTimer: 0,
      prevActive: null as string | null,
    }

    const randomPointIn = (g: RoomGeom) => ({
      x: g.x + 26 + Math.random() * (g.w - 52),
      y: g.y + 30 + Math.random() * (g.h - 56),
    })

    const roomContaining = (x: number, y: number): RoomGeom | null => {
      for (const g of geomById.values()) {
        if (x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h) return g
      }
      return null
    }

    const planTripTo = (target: RoomGeom) => {
      const queue: { x: number; y: number }[] = []
      const current = roomContaining(robot.x, robot.y)
      if (current && current.id !== target.id) {
        // Out through this room's door, then along the hallway.
        queue.push({ x: current.doorX, y: current.doorY })
        queue.push({ x: current.doorX, y: layout.hallwayY })
      }
      // Along the hallway to the target's door, then inside.
      queue.push({ x: target.doorX, y: layout.hallwayY })
      queue.push({ x: target.doorX, y: target.doorY })
      queue.push(randomPointIn(target))
      robot.queue = queue
    }

    const planTripHome = () => {
      const queue: { x: number; y: number }[] = []
      const current = roomContaining(robot.x, robot.y)
      if (current) {
        queue.push({ x: current.doorX, y: current.doorY })
        queue.push({ x: current.doorX, y: layout.hallwayY })
      }
      queue.push({ x: layout.dock.x, y: layout.hallwayY })
      queue.push({ x: layout.dock.x, y: layout.dock.y })
      robot.queue = queue
    }

    let raf = 0
    let last = performance.now()

    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      const { rooms: liveRooms, activeRoomId: liveActive, phase: livePhase } =
        propsRef.current

      // ---- Robot brain ------------------------------------------------
      const activeGeom = liveActive ? geomById.get(liveActive) : undefined
      if (liveActive !== robot.prevActive) {
        robot.prevActive = liveActive
        if (activeGeom) planTripTo(activeGeom)
        else if (livePhase !== 'working') planTripHome()
      }
      if (robot.queue.length === 0) {
        if (activeGeom && livePhase === 'working') {
          // Roam inside the active room while it is being processed.
          robot.roamTimer -= dt
          if (robot.roamTimer <= 0) {
            robot.queue.push(randomPointIn(activeGeom))
            robot.roamTimer = 2.0 + Math.random() * 1.2
          }
        } else if (livePhase !== 'working') {
          const dx = layout.dock.x - robot.x
          const dy = layout.dock.y - robot.y
          if (Math.hypot(dx, dy) > 4) planTripHome()
        }
      }
      const target = robot.queue[0]
      if (target) {
        const dx = target.x - robot.x
        const dy = target.y - robot.y
        const dist = Math.hypot(dx, dy)
        const step = ROBOT_SPEED * dt
        if (dist <= Math.max(step, 3)) {
          robot.x = target.x
          robot.y = target.y
          robot.queue.shift()
        } else {
          robot.x += (dx / dist) * step
          robot.y += (dy / dist) * step
          robot.angle = Math.atan2(dy, dx)
        }
        robot.brush += dt * 9
      }
      robot.trail.push({ x: robot.x, y: robot.y })
      if (robot.trail.length > 110) robot.trail.shift()

      // ---- Paint ------------------------------------------------------
      ctx.clearRect(0, 0, W, H)

      // Floor
      ctx.fillStyle = '#0b1220'
      ctx.fillRect(0, 0, W, H)

      // Hallway band
      ctx.fillStyle = '#111c30'
      const hallTop = layout.hallwayY - HALLWAY_H / 2
      ctx.fillRect(MARGIN, hallTop, W - 2 * MARGIN, HALLWAY_H)

      // Rooms
      liveRooms.forEach((room, i) => {
        const g = layout.rooms[i]
        if (!g) return
        const cleaned = room.state === 'clean' ? 1 : room.state === 'cleaning' ? room.progress : 0

        // Base fill
        ctx.fillStyle = '#131f33'
        roundRect(ctx, g.x, g.y, g.w, g.h, 8)
        ctx.fill()

        // Dirty tint, wiped away left-to-right as the room is cleaned.
        if (cleaned < 1) {
          ctx.save()
          roundRect(ctx, g.x, g.y, g.w, g.h, 8)
          ctx.clip()
          ctx.fillStyle = 'rgba(180, 120, 40, 0.28)'
          ctx.fillRect(g.x, g.y, g.w * (1 - cleaned), g.h)
          // Dust specks fade with progress.
          const dots = dust.get(room.id) ?? []
          ctx.fillStyle = `rgba(214, 164, 90, ${0.75 * (1 - cleaned)})`
          for (const d of dots) {
            ctx.beginPath()
            ctx.arc(g.x + d.rx * g.w, g.y + d.ry * g.h, d.r, 0, Math.PI * 2)
            ctx.fill()
          }
          ctx.restore()
        }

        // Clean tint
        if (cleaned > 0) {
          ctx.save()
          roundRect(ctx, g.x, g.y, g.w, g.h, 8)
          ctx.clip()
          ctx.fillStyle = `rgba(13, 148, 136, ${0.22 * cleaned})`
          ctx.fillRect(g.x, g.y, g.w * cleaned, g.h)
          ctx.restore()
        }

        // Walls
        ctx.strokeStyle = room.state === 'cleaning' ? '#14b8a6' : '#475569'
        ctx.lineWidth = room.state === 'cleaning' ? 2.5 : 2
        roundRect(ctx, g.x, g.y, g.w, g.h, 8)
        ctx.stroke()

        // Door gap (wall colour overdrawn with hallway colour).
        ctx.strokeStyle = '#111c30'
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.moveTo(g.doorX - 13, g.doorY)
        ctx.lineTo(g.doorX + 13, g.doorY)
        ctx.stroke()

        // Labels
        ctx.fillStyle = '#e2e8f0'
        ctx.font = '600 13px system-ui, sans-serif'
        ctx.fillText(room.label, g.x + 10, g.y + 20)
        ctx.fillStyle = '#94a3b8'
        ctx.font = '11px system-ui, sans-serif'
        ctx.fillText(room.detail, g.x + 10, g.y + 36)

        // State badge
        if (room.state === 'clean') {
          ctx.fillStyle = '#0d9488'
          ctx.beginPath()
          ctx.arc(g.x + g.w - 16, g.y + 16, 10, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(g.x + g.w - 20, g.y + 16)
          ctx.lineTo(g.x + g.w - 17, g.y + 19)
          ctx.lineTo(g.x + g.w - 12, g.y + 13)
          ctx.stroke()
        } else if (room.state === 'cleaning') {
          ctx.fillStyle = '#14b8a6'
          ctx.font = '600 11px system-ui, sans-serif'
          ctx.fillText(
            `${Math.round(room.progress * 100)}%`,
            g.x + g.w - 36,
            g.y + 20
          )
        }
      })

      // Dock
      ctx.fillStyle = '#1e293b'
      roundRect(ctx, layout.dock.x - 24, layout.dock.y - 14, 48, 28, 6)
      ctx.fill()
      ctx.strokeStyle = '#14b8a6'
      ctx.lineWidth = 1.5
      roundRect(ctx, layout.dock.x - 24, layout.dock.y - 14, 48, 28, 6)
      ctx.stroke()
      ctx.fillStyle = '#5eead4'
      ctx.font = '600 9px system-ui, sans-serif'
      ctx.fillText('DOCK', layout.dock.x - 13, layout.dock.y + 3)

      // Trail
      if (robot.trail.length > 1) {
        for (let i = 1; i < robot.trail.length; i++) {
          const a = robot.trail[i - 1]
          const b = robot.trail[i]
          const alpha = (i / robot.trail.length) * 0.45
          ctx.strokeStyle = `rgba(45, 212, 191, ${alpha})`
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
      }

      // Robot
      const bob =
        livePhase === 'idle' ? Math.sin(now / 500) * 1.5 : 0
      ctx.save()
      ctx.translate(robot.x, robot.y + bob)
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.beginPath()
      ctx.ellipse(2, ROBOT_R - 4, ROBOT_R, 5, 0, 0, Math.PI * 2)
      ctx.fill()
      // Body
      ctx.fillStyle = '#1e293b'
      ctx.beginPath()
      ctx.arc(0, 0, ROBOT_R, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#14b8a6'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(0, 0, ROBOT_R, 0, Math.PI * 2)
      ctx.stroke()
      // Top disc
      ctx.fillStyle = '#334155'
      ctx.beginPath()
      ctx.arc(0, 0, ROBOT_R - 6, 0, Math.PI * 2)
      ctx.fill()
      // Sensor eyes (face the heading)
      const ex = Math.cos(robot.angle)
      const ey = Math.sin(robot.angle)
      const px = -ey
      const py = ex
      ctx.fillStyle = '#5eead4'
      ctx.beginPath()
      ctx.arc(ex * 7 + px * 4, ey * 7 + py * 4, 2.2, 0, Math.PI * 2)
      ctx.arc(ex * 7 - px * 4, ey * 7 - py * 4, 2.2, 0, Math.PI * 2)
      ctx.fill()
      // Spinning brush arc
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.8)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(0, 0, ROBOT_R + 3, robot.brush, robot.brush + 1.1)
      ctx.stroke()
      ctx.restore()

      raf = requestAnimationFrame(draw)
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
    // The loop reads live props through propsRef, so it only restarts
    // when the room set itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms.map((r) => r.id).join(',')])

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-sm text-slate-300">{statusText}</span>
        <span className="rounded-full bg-teal-500/15 px-3 py-1 text-xs font-semibold text-teal-300">
          Độ phủ bản đồ: {coverage}%
        </span>
      </div>
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label="Bản đồ dọn dẹp của robot"
      />
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-teal-500 transition-all duration-300"
          style={{ width: `${coverage}%` }}
        />
      </div>
    </div>
  )
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
