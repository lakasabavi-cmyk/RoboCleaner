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
//   idle    — parked at the charging dock on the taskbar (v0.3.2).
//             The robot rests here before a job and returns here when
//             one finishes; it does not wander while idle.
//   working — purposeful sweep tied to real job progress (determinate:
//             position = f(progress); indeterminate: triangle wave).
//   done    — returns to the dock, shows a check badge ~5s,
//             then back to idle (still docked).
//
// Limitations (v0.2): primary display only — the robot never leaves
// the primary display's work area. No multi-monitor support yet.

import { BrowserWindow, screen } from 'electron'
import path from 'path'
import { isDev } from './utils'
import { LogService } from '../../backend/services/log.service'
import {
  ROBOT_SIZE,
  DOCK_WIDTH,
  DOCK_HEIGHT,
  IDLE_SPEED,
  WORK_SPEED,
  DOCK_SPEED,
  clampPoint,
  dockPoint,
  dockWindowPoint,
  sweepTarget,
  indeterminateProgress,
  moveToward,
  type Point,
  type WorkArea,
} from './robotMotion'
import type { RobotMode, RobotOverlayState } from '../../src/types/ipc'

const TICK_MS = 50
const DONE_HOLD_MS = 5000

export class RobotEngine {
  private overlay: BrowserWindow | null = null
  /** Fixed charging-dock window pinned just above the taskbar. */
  private dockWin: BrowserWindow | null = null
  private visible = true
  /** True while the pointer is over one of the belly buttons (v0.3):
   *  the window is clickable then, and the robot stops moving so the
   *  buttons stay under the cursor. */
  private interactive = false
  private mode: RobotMode = 'idle'
  /** Determinate progress 0..1, or null for indeterminate jobs. */
  private progress: number | null = null
  private workStartMs = 0
  private pos: Point
  private target: Point | null = null
  private angle = -Math.PI / 2
  private brush = 0
  private doneUntil = 0
  private timer: NodeJS.Timeout | null = null
  private wasDocked = true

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
    // user's other windows. `forward: true` keeps mouse-move events
    // flowing to the overlay page while click-through, so the page can
    // tell us when the pointer is over a button (hover activation).
    win.setIgnoreMouseEvents(true, { forward: true })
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
    this.createDockWindow()
    this.startTick()
  }

  /** The charging dock: a small fixed window pinned just above the
   *  taskbar, under the robot's dock spot. It never moves and never
   *  takes clicks — it just sits there so the robot has a home to
   *  return to. Created/destroyed/shown with the overlay. */
  private createDockWindow(): void {
    if (this.dockWin && !this.dockWin.isDestroyed()) return
    const at = dockWindowPoint(this.workArea(), ROBOT_SIZE)
    const win = new BrowserWindow({
      width: DOCK_WIDTH,
      height: DOCK_HEIGHT,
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
        sandbox: false,
      },
    })
    win.setIgnoreMouseEvents(true)
    win.setAlwaysOnTop(true)
    win.setPosition(Math.round(at.x), Math.round(at.y))
    const url = isDev
      ? 'http://localhost:5173/#dock'
      : `file://${path.join(__dirname, '../app/index.html')}#dock`
    win.loadURL(url)
    win.once('ready-to-show', () => {
      if (this.visible && !win.isDestroyed()) win.show()
    })
    win.on('closed', () => {
      if (this.dockWin === win) this.dockWin = null
    })
    this.dockWin = win
  }

  destroyOverlay(): void {
    this.stopTick()
    if (this.dockWin && !this.dockWin.isDestroyed()) {
      this.dockWin.destroy()
    }
    this.dockWin = null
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
        if (this.dockWin && !this.dockWin.isDestroyed()) {
          this.dockWin.show()
        } else {
          this.createDockWindow()
        }
        this.startTick()
      }
    } else {
      this.stopTick()
      if (this.dockWin && !this.dockWin.isDestroyed()) {
        this.dockWin.hide()
      }
      if (this.overlay && !this.overlay.isDestroyed()) {
        this.overlay.hide()
      }
    }
  }

  isVisible(): boolean {
    return this.visible
  }

  /** Hover activation for the belly buttons (v0.3): while the pointer
   *  is over a button the overlay window accepts clicks; everywhere
   *  else it stays click-through. */
  setOverlayInteractive(interactive: boolean): void {
    this.interactive = interactive
    if (this.overlay && !this.overlay.isDestroyed()) {
      this.overlay.setIgnoreMouseEvents(!interactive, { forward: true })
    }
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
    // While the pointer is over a belly button the robot stands still
    // so the button stays under the cursor (v0.3). Never pause a
    // running job — the sweep must keep following real progress.
    const paused = this.interactive && this.mode !== 'working'
    if (!paused) {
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
      // Idle: parked at the charging dock on the taskbar (v0.3.2).
      // Before a job and after one finishes, the robot rests here —
      // it does not wander while idle.
      this.target = dockPoint(area, ROBOT_SIZE)
    }

    if (this.target) {
      const { point, arrived } = moveToward(this.pos, this.target, speed * dt)
      const dx = point.x - this.pos.x
      const dy = point.y - this.pos.y
      if (dx !== 0 || dy !== 0) this.angle = Math.atan2(dy, dx)
      this.pos = point
      // Brush spins fast while working, gently while returning home,
      // barely while docked — the robot still looks alive on its dock.
      this.brush +=
        dt * (this.mode === 'working' ? 14 : this.mode === 'done' ? 7 : 2)
      if (arrived) {
        if (this.mode === 'working') {
          // Target is recomputed from progress on the next tick.
          this.target = null
        }
        // idle/done: keep the dock target so the robot stays parked.
      }
    } else {
      // Paused or docked: brush idles slowly so the robot stays alive.
      this.brush += dt * 2
    }
    } else {
      // Hover-paused: brush idles slowly, position stays put.
      this.brush += dt * 2
    }

    // Docked = parked on the charging dock (within 8px of the dock
    // spot). Log the arrival once per docking so the log (and the
    // verification harness) can see the robot came home.
    const dock = dockPoint(area, ROBOT_SIZE)
    const docked =
      Math.hypot(dock.x - this.pos.x, dock.y - this.pos.y) < 8
    if (docked && !this.wasDocked) {
      LogService.log('robot', 'robot đã về trạm sạc')
    }
    this.wasDocked = docked

    const state: RobotOverlayState = {
      angle: this.angle,
      brush: this.brush,
      mode: this.mode,
      progress:
        this.progress ??
        (this.mode === 'working'
          ? indeterminateProgress(now - this.workStartMs)
          : 0),
      docked,
    }
    if (this.overlay && !this.overlay.isDestroyed()) {
      this.overlay.setPosition(
        Math.round(this.pos.x),
        Math.round(this.pos.y)
      )
      this.overlay.webContents.send('robot:state', state)
    }
    // The dock window only cares about `docked` (bolt glow) + `mode`.
    if (this.dockWin && !this.dockWin.isDestroyed()) {
      this.dockWin.webContents.send('robot:state', state)
    }
  }
}
