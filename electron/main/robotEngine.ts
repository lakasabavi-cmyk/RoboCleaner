// Desktop robot engine — SINGLE source of truth for the robot that
// roams the whole desktop.
//
// The engine owns a second, small Electron window (the "overlay"): a
// transparent, frameless, always-on-top, click-through window sized to
// the robot sprite. The engine moves the WINDOW itself around the
// primary display's work area on a 50ms tick; the overlay page only
// draws the robot sprite (angle / brush / done badge) from the state
// the engine sends over IPC. The in-app RobotMap keeps working exactly
// as before — the two views show the same robot, driven by the same
// job progress, through this engine.
//
// Modes:
//   idle    — gentle random wander: move, pause, turn. Slow and calm.
//   working — purposeful sweep tied to real job progress (determinate:
//             position = f(progress); indeterminate: triangle wave).
//   done    — returns to the dock corner, shows a check badge ~5s,
//             then back to idle.
//
// Limitations (v0.2): primary display only — the robot never leaves
// the primary display's work area. No multi-monitor support yet.

import { BrowserWindow, screen } from 'electron'
import path from 'path'
import { isDev } from './utils'
import {
  ROBOT_SIZE,
  IDLE_SPEED,
  WORK_SPEED,
  DOCK_SPEED,
  clampPoint,
  dockPoint,
  sweepTarget,
  indeterminateProgress,
  pickWanderTarget,
  moveToward,
  type Point,
  type WorkArea,
} from './robotMotion'
import type { RobotMode, RobotOverlayState } from '../../src/types/ipc'

const TICK_MS = 50
const DONE_HOLD_MS = 5000

export class RobotEngine {
  private overlay: BrowserWindow | null = null
  private visible = true
  private mode: RobotMode = 'idle'
  /** Determinate progress 0..1, or null for indeterminate jobs. */
  private progress: number | null = null
  private workStartMs = 0
  private pos: Point
  private target: Point | null = null
  private angle = -Math.PI / 2
  private brush = 0
  private pauseUntil = 0
  private doneUntil = 0
  private timer: NodeJS.Timeout | null = null

  constructor() {
    // Screen is only available after app 'ready'; the engine is
    // constructed from the ready handler.
    this.pos = dockPoint(this.workArea(), ROBOT_SIZE)
  }

  private workArea(): WorkArea {
    const a = screen.getPrimaryDisplay().workArea
    return { x: a.x, y: a.y, width: a.width, height: a.height }
  }

  // ---- Overlay window ------------------------------------------------

  createOverlay(): void {
    if (this.overlay && !this.overlay.isDestroyed()) return
    const win = new BrowserWindow({
      width: ROBOT_SIZE,
      height: ROBOT_SIZE,
      transparent: true,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      focusable: false,
      minimizable: false,
      maximizable: false,
      closable: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        // Same reason as the main window: the preload is a bundled
        // CommonJS file, so the sandboxed renderer loader would not
        // execute it. contextIsolation stays on.
        sandbox: false,
      },
    })
    // Click-through by default: the robot never blocks clicks on the
    // user's other windows.
    win.setIgnoreMouseEvents(true)
    win.setAlwaysOnTop(true)
    win.setPosition(Math.round(this.pos.x), Math.round(this.pos.y))
    const url = isDev
      ? 'http://localhost:5173/#overlay'
      : `file://${path.join(__dirname, '../app/index.html')}#overlay`
    win.loadURL(url)
    win.once('ready-to-show', () => {
      if (this.visible && !win.isDestroyed()) win.show()
    })
    win.on('closed', () => {
      if (this.overlay === win) this.overlay = null
    })
    this.overlay = win
    this.startTick()
  }

  destroyOverlay(): void {
    this.stopTick()
    if (this.overlay && !this.overlay.isDestroyed()) {
      this.overlay.destroy()
    }
    this.overlay = null
  }

  /** Show or hide the roaming robot (the toggle + tray menu use this). */
  setVisible(visible: boolean): void {
    this.visible = visible
    if (visible) {
      if (!this.overlay || this.overlay.isDestroyed()) {
        this.createOverlay()
      } else {
        this.overlay.show()
        this.startTick()
      }
    } else {
      this.stopTick()
      if (this.overlay && !this.overlay.isDestroyed()) {
        this.overlay.hide()
      }
    }
  }

  isVisible(): boolean {
    return this.visible
  }

  destroy(): void {
    this.destroyOverlay()
  }

  // ---- Modes (called from the job IPC handlers) ----------------------

  /** A job with no known total started (e.g. Disk Analyzer). */
  setWorking(): void {
    this.mode = 'working'
    this.progress = null
    this.workStartMs = Date.now()
    this.target = null
  }

  /** A job with measurable progress (0..1) — Health scan / clean. */
  setWorkingProgress(progress: number): void {
    if (this.mode !== 'working') {
      this.mode = 'working'
      this.workStartMs = Date.now()
    }
    this.progress = Math.min(Math.max(progress, 0), 1)
    this.target = null
  }

  /** A job finished: go home, show the done badge, then idle. */
  setDone(): void {
    if (this.mode === 'done') return
    this.mode = 'done'
    this.progress = 1
    this.doneUntil = 0
    this.target = null
  }

  setIdle(): void {
    this.mode = 'idle'
    this.progress = null
    this.target = null
  }

  // ---- Tick loop ------------------------------------------------------

  private startTick(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.tick(), TICK_MS)
  }

  private stopTick(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  private tick(): void {
    const now = Date.now()
    const area = this.workArea()
    this.pos = clampPoint(this.pos, area, ROBOT_SIZE)
    const dt = TICK_MS / 1000

    let speed = IDLE_SPEED
    if (this.mode === 'done') {
      speed = DOCK_SPEED
      this.target = dockPoint(area, ROBOT_SIZE)
      if (
        Math.hypot(
          this.target.x - this.pos.x,
          this.target.y - this.pos.y
        ) < 4
      ) {
        if (this.doneUntil === 0) {
          this.doneUntil = now + DONE_HOLD_MS
        } else if (now >= this.doneUntil) {
          this.mode = 'idle'
          this.doneUntil = 0
          this.target = null
        }
      }
    } else if (this.mode === 'working') {
      speed = WORK_SPEED
      const p =
        this.progress ?? indeterminateProgress(now - this.workStartMs)
      this.target = sweepTarget(p, area, ROBOT_SIZE)
    } else {
      // Idle wander: pick a target, walk to it, pause, repeat.
      if (now < this.pauseUntil) {
        this.target = null
      } else if (!this.target) {
        this.target = pickWanderTarget(
          Math.random,
          area,
          ROBOT_SIZE,
          this.pos
        )
      }
    }

    if (this.target) {
      const { point, arrived } = moveToward(this.pos, this.target, speed * dt)
      const dx = point.x - this.pos.x
      const dy = point.y - this.pos.y
      if (dx !== 0 || dy !== 0) this.angle = Math.atan2(dy, dx)
      this.pos = point
      this.brush += dt * (this.mode === 'working' ? 14 : 7)
      if (arrived) {
        if (this.mode === 'idle') {
          this.target = null
          this.pauseUntil = now + 1500 + Math.random() * 2000
        } else if (this.mode === 'working') {
          // Target is recomputed from progress on the next tick.
          this.target = null
        }
      }
    } else {
      // Paused or docked: brush idles slowly so the robot stays alive.
      this.brush += dt * 2
    }

    if (this.overlay && !this.overlay.isDestroyed()) {
      this.overlay.setPosition(
        Math.round(this.pos.x),
        Math.round(this.pos.y)
      )
      const state: RobotOverlayState = {
        angle: this.angle,
        brush: this.brush,
        mode: this.mode,
        progress:
          this.progress ??
          (this.mode === 'working'
            ? indeterminateProgress(now - this.workStartMs)
            : 0),
      }
      this.overlay.webContents.send('robot:state', state)
    }
  }
}
