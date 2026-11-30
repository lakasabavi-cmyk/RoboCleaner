// Shared robot drawing — ONE robot, two views.
//
// The same robot appears in the in-app floor-plan map (RobotMap) and in
// the desktop overlay window (OverlayRobot). This module draws it centered
// on the current canvas origin (0,0); the caller translates (and bobs)
// first, then calls drawRobot. Radius is a parameter so the 15px map
// robot and the 85px desktop robot share identical proportions.
//
// The robot looks like a real vacuum robot: two raised LiDAR turrets
// for eyes, a spinning side brush on the front-right edge, and NO drop
// shadow (removed at Hung's request, v0.3.1). The LiDAR eyes are
// ALIVE (v0.3.2): each turret has a pupil that glances around like a
// real eye, blinks, and changes expression with the robot's mood —
// sleepy while docked, hungry when there is lots of trash left to
// clean, focused while working, happy (closed ^^ eyes) when done.

export interface RobotDrawOptions {
  radius: number
  /** Heading in radians (0 = facing right). */
  angle: number
  /** Brush spin phase in radians. */
  brush: number
  /** When true, draw a green "done" check badge at the top-right. */
  done?: boolean
  /** Eye expression. Default 'focused'.
   *  sleepy = docked/charging (half-lidded, small pupils),
   *  hungry = lots of trash left (big eager pupils),
   *  focused = working, happy = done (closed ^^ eyes). */
  mood?: 'sleepy' | 'focused' | 'hungry' | 'happy'
  /** Dustbin lid (v0.5): 0 = closed, 1 = fully open. While open the
   *  top disc lifts up like a flap, revealing the dark dustbin
   *  opening underneath. */
  lidOpen?: number
}

export function drawRobot(
  ctx: CanvasRenderingContext2D,
  { radius: R, angle, brush, done, mood = 'focused', lidOpen = 0 }: RobotDrawOptions
) {
  // Body
  ctx.fillStyle = '#1e293b'
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#14b8a6'
  ctx.lineWidth = Math.max(2, R * 0.16)
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, Math.PI * 2)
  ctx.stroke()

  // Top disc — or, while the lid is open (v0.5), the dark dustbin
  // opening with the lid flap lifted up and squashed above the body,
  // like a flap hinged at the back.
  if (lidOpen > 0.02) {
    // The opening: a dark mouth in the middle of the body.
    ctx.fillStyle = '#0f172a'
    ctx.beginPath()
    ctx.arc(0, 0, (R - 6) * 0.62, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.4)'
    ctx.lineWidth = Math.max(1.5, R * 0.04)
    ctx.beginPath()
    ctx.arc(0, 0, (R - 6) * 0.62, 0, Math.PI * 2)
    ctx.stroke()
    // The lid flap, lifted up and flattened as it opens. Drawn in a
    // lighter slate with a bright teal rim so the open lid reads
    // clearly against the body disc (same colour would be invisible).
    ctx.save()
    ctx.translate(0, -lidOpen * R * 0.6)
    ctx.scale(1, Math.max(0.12, 1 - lidOpen * 0.68))
    ctx.fillStyle = '#475569'
    ctx.beginPath()
    ctx.arc(0, 0, R - 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#5eead4'
    ctx.lineWidth = Math.max(2, R * 0.07)
    ctx.beginPath()
    ctx.arc(0, 0, R - 6, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  } else {
    ctx.fillStyle = '#334155'
    ctx.beginPath()
    ctx.arc(0, 0, R - 6, 0, Math.PI * 2)
    ctx.fill()
  }

  // Two LiDAR sensors as living eyes (face the heading): raised
  // turret pucks with a moving pupil inside each one. The pupils
  // glance around (slow saccade wander + look toward the heading),
  // blink every few seconds, and change with the mood.
  const ex = Math.cos(angle)
  const ey = Math.sin(angle)
  const px = -ey
  const py = ex
  const eyeOff = R * 0.47
  const eyeSpread = R * 0.27
  const turretR = Math.max(2.5, R * 0.2)
  // Blink: a smooth ~150ms close every ~4.2s (not while happy — happy
  // eyes are already closed). Saccade: slow, irregular glance drift.
  const now = Date.now()
  const cyc = (now % 4200) / 4200
  const blink =
    mood === 'happy' ? 0 : cyc > 0.96 ? Math.sin(((cyc - 0.96) / 0.04) * Math.PI) : 0
  const wander = Math.sin(now / 900) * 0.25 + Math.sin(now / 617) * 0.15
  const lookA = angle + wander
  const lx = Math.cos(lookA)
  const ly = Math.sin(lookA)
  const pupilScale =
    mood === 'hungry' ? 0.48 : mood === 'sleepy' ? 0.26 : 0.34
  for (const s of [1, -1]) {
    const cx = ex * eyeOff + px * eyeSpread * s
    const cy = ey * eyeOff + py * eyeSpread * s
    ctx.fillStyle = '#0f172a'
    ctx.beginPath()
    ctx.arc(cx, cy, turretR, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#14b8a6'
    ctx.lineWidth = Math.max(1.5, R * 0.05)
    ctx.beginPath()
    ctx.arc(cx, cy, turretR, 0, Math.PI * 2)
    ctx.stroke()
    if (mood === 'happy') {
      // Closed happy eyes: a thick ∩ arc over each turret.
      ctx.strokeStyle = '#5eead4'
      ctx.lineWidth = Math.max(2, turretR * 0.26)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(cx, cy, turretR * 0.55, Math.PI * 1.08, Math.PI * 1.92)
      ctx.stroke()
      continue
    }
    // Pupil: bright teal, offset toward where the robot is looking;
    // flattened while blinking, half-lidded while sleepy.
    const pr = Math.max(1.5, turretR * pupilScale)
    const prY = pr * (1 - blink) * (mood === 'sleepy' ? 0.55 : 1)
    ctx.fillStyle = '#5eead4'
    ctx.beginPath()
    ctx.ellipse(
      cx + lx * turretR * 0.38,
      cy + ly * turretR * 0.38,
      pr,
      Math.max(0.4, prY),
      0,
      0,
      Math.PI * 2
    )
    ctx.fill()
  }

  // Spinning brush arc
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.8)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, R + 3, brush, brush + 1.1)
  ctx.stroke()

  // Side brush: 3-arm bristle brush on the front-right edge, spinning
  // with the brush phase and sticking out past the body like the real
  // thing. (Hub/arms scale with R, so the 15px map robot gets one too.)
  const hubX = ex * R * 0.88 + px * R * 0.45
  const hubY = ey * R * 0.88 + py * R * 0.45
  const bristleLen = R * 0.5
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.9)'
  ctx.lineWidth = Math.max(1, R * 0.035)
  ctx.lineCap = 'round'
  for (let k = 0; k < 3; k++) {
    const a = brush + (k * Math.PI * 2) / 3
    ctx.beginPath()
    ctx.moveTo(hubX, hubY)
    ctx.lineTo(hubX + Math.cos(a) * bristleLen, hubY + Math.sin(a) * bristleLen)
    ctx.stroke()
  }
  ctx.fillStyle = '#334155'
  ctx.beginPath()
  ctx.arc(hubX, hubY, Math.max(2, R * 0.07), 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#14b8a6'
  ctx.lineWidth = Math.max(1, R * 0.04)
  ctx.beginPath()
  ctx.arc(hubX, hubY, Math.max(2, R * 0.07), 0, Math.PI * 2)
  ctx.stroke()

  // Done badge: green circle + white check, top-right.
  if (done) {
    const bx = R * 0.62
    const by = -R * 0.62
    const br = Math.max(7, R * 0.34)
    ctx.fillStyle = '#0d9488'
    ctx.beginPath()
    ctx.arc(bx, by, br, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = Math.max(1.8, br * 0.22)
    ctx.beginPath()
    ctx.moveTo(bx - br * 0.45, by)
    ctx.lineTo(bx - br * 0.1, by + br * 0.4)
    ctx.lineTo(bx + br * 0.5, by - br * 0.35)
    ctx.stroke()
  }
}
