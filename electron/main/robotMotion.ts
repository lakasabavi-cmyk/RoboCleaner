// Pure movement math for the desktop robot — no Electron imports, so
// it can be unit-tested with plain Node. The main-process engine
// (robotEngine.ts) feeds these functions the primary display's work
// area and moves the overlay window to the returned points.
//
// Primary display only (v0.2 limitation): the robot never leaves the
// primary display's work area, so it cannot get lost on a second
// monitor or behind the taskbar.

export interface WorkArea {
  x: number
  y: number
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

/** Overlay window size (square, logical px). */
export const ROBOT_SIZE = 300

/** Charging-dock window size (logical px). The dock is a small fixed
 *  window pinned just above the taskbar, under the robot's dock spot —
 *  see dockWindowPoint. Widened to 420 in v0.6 so the four action
 *  buttons fit on the dock, flanking the 260px platform. */
export const DOCK_WIDTH = 420
export const DOCK_HEIGHT = 60

/** Recycle Bin station window size (logical px, v0.5): a small fixed
 *  window pinned at the BOTTOM-LEFT corner of the work area. The robot
 *  drives here to empty its dustbin when full. */
export const BIN_WIDTH = 200
export const BIN_HEIGHT = 110

/** How long the robot spends actually dumping trash into the bin
 *  (lid open, file particles flying), in ms. */
export const EMPTY_MS = 3000

/** Top-left of the charging-dock window: centered under the docked
 *  robot, with the platform's top edge 2px above the robot body's
 *  bottom edge so the parked robot looks like it rests on the dock.
 *  (Robot body bottom = area bottom - 16 - (300 - (150 + 85)) = -81
 *  from the area bottom; the platform bar sits 8px into the dock
 *  window, so the window top is 91px above the area bottom.) */
export function dockWindowPoint(area: WorkArea, size: number): Point {
  return {
    x: area.x + area.width - size / 2 - 16 - DOCK_WIDTH / 2,
    y: area.y + area.height - 91,
  }
}

/** px per second — deliberately slow and calm, not distracting.
 * Idle speed scales with size: ~0.46 body-widths/s, the same calm feel
 * as 55 px/s was for the 120px robot. */
export const IDLE_SPEED = 140
export const WORK_SPEED = 260
export const DOCK_SPEED = 180

/** Number of sweep lanes across the screen during a job. */
export const LANES = 3
export const SWEEP_MARGIN = 24

/** One full indeterminate sweep cycle (there and back, 3 lanes). */
export const INDETERMINATE_PERIOD_MS = 24000

export function clampPoint(p: Point, area: WorkArea, size: number): Point {
  return {
    x: Math.min(Math.max(p.x, area.x), area.x + area.width - size),
    y: Math.min(Math.max(p.y, area.y), area.y + area.height - size),
  }
}

/** Dock corner: bottom-right of the work area, 16px from the edges. */
export function dockPoint(area: WorkArea, size: number): Point {
  return {
    x: area.x + area.width - size - 16,
    y: area.y + area.height - size - 16,
  }
}

/** Top-left of the Recycle Bin station window (v0.5): bottom-left of
 *  the work area, 16px from the edges — mirrored from the charging
 *  dock, which sits bottom-right. */
export function binWindowPoint(area: WorkArea): Point {
  return {
    x: area.x + 16,
    y: area.y + area.height - BIN_HEIGHT - 16,
  }
}

/** Where the robot parks to empty itself (v0.5): just to the RIGHT of
 *  the bin station, on the same bottom row, 8px clear of the bin
 *  window so the robot never covers it. */
export function binParkPoint(area: WorkArea, size: number): Point {
  return {
    x: area.x + 16 + BIN_WIDTH + 8,
    y: area.y + area.height - size - 16,
  }
}

/**
 * Determinate sweep target for job progress 0..1: the robot crosses the
 * screen in 3 horizontal lanes, boustrophedon (left→right, then
 * right→left), so its screen position is a direct function of progress.
 */
export function sweepTarget(progress: number, area: WorkArea, size: number): Point {
  const p = Math.min(Math.max(progress, 0), 1)
  const row = Math.min(LANES - 1, Math.floor(p * LANES))
  const rowP = p * LANES - row
  const xMin = area.x + SWEEP_MARGIN
  const xMax = area.x + area.width - size - SWEEP_MARGIN
  const x =
    row % 2 === 0
      ? xMin + (xMax - xMin) * rowP
      : xMax - (xMax - xMin) * rowP
  const laneH = (area.height - SWEEP_MARGIN * 2) / LANES
  const centerY = area.y + SWEEP_MARGIN + (row + 0.5) * laneH
  return clampPoint({ x, y: centerY - size / 2 }, area, size)
}

/**
 * Indeterminate progress (jobs with no known total, e.g. Disk Analyzer):
 * triangle wave 0 → 1 → 0 over INDETERMINATE_PERIOD_MS, so the robot
 * keeps sweeping back and forth until the job reports done.
 */
export function indeterminateProgress(elapsedMs: number): number {
  const t = ((elapsedMs % INDETERMINATE_PERIOD_MS) + INDETERMINATE_PERIOD_MS) % INDETERMINATE_PERIOD_MS
  const u = t / INDETERMINATE_PERIOD_MS
  return u < 0.5 ? u * 2 : 2 - u * 2
}

/** Random wander target at least `minDist` away from the current point.
 * Default is one robot-size away, so the robot actually travels
 * instead of shuffling half a body-width.
 * Kept for future use — since v0.3.2 the robot parks at its dock while
 * idle instead of wandering, so nothing calls this right now. */
export function pickWanderTarget(
  rng: () => number,
  area: WorkArea,
  size: number,
  from: Point,
  minDist = size
): Point {
  for (let i = 0; i < 12; i++) {
    const p = clampPoint(
      {
        x: area.x + 16 + rng() * (area.width - size - 32),
        y: area.y + 16 + rng() * (area.height - size - 32),
      },
      area,
      size
    )
    if (Math.hypot(p.x - from.x, p.y - from.y) >= minDist) return p
  }
  return clampPoint(
    {
      x: area.x + 16 + rng() * (area.width - size - 32),
      y: area.y + 16 + rng() * (area.height - size - 32),
    },
    area,
    size
  )
}

/** Move `from` toward `to` by at most `step` px. */
export function moveToward(
  from: Point,
  to: Point,
  step: number
): { point: Point; arrived: boolean } {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dist = Math.hypot(dx, dy)
  if (dist <= Math.max(step, 4)) return { point: { ...to }, arrived: true }
  return {
    point: { x: from.x + (dx / dist) * step, y: from.y + (dy / dist) * step },
    arrived: false,
  }
}
