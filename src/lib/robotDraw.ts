// Shared robot drawing — ONE robot, two views.
//
// The same robot appears in the in-app floor-plan map (RobotMap) and in
// the desktop overlay window (OverlayRobot). This module draws it centered
// on the current canvas origin (0,0); the caller translates (and bobs)
// first, then calls drawRobot. Radius is a parameter so the 15px map
// robot and the ~34px desktop robot share identical proportions.

export interface RobotDrawOptions {
  radius: number
  /** Heading in radians (0 = facing right). */
  angle: number
  /** Brush spin phase in radians. */
  brush: number
  /** When true, draw a green "done" check badge at the top-right. */
  done?: boolean
}

export function drawRobot(
  ctx: CanvasRenderingContext2D,
  { radius: R, angle, brush, done }: RobotDrawOptions
) {
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(2, R - 4, R, 5, 0, 0, Math.PI * 2)
  ctx.fill()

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

  // Top disc
  ctx.fillStyle = '#334155'
  ctx.beginPath()
  ctx.arc(0, 0, R - 6, 0, Math.PI * 2)
  ctx.fill()

  // Sensor eyes (face the heading)
  const ex = Math.cos(angle)
  const ey = Math.sin(angle)
  const px = -ey
  const py = ex
  const eyeOff = R * 0.47
  const eyeSpread = R * 0.27
  const eyeR = Math.max(2, R * 0.15)
  ctx.fillStyle = '#5eead4'
  ctx.beginPath()
  ctx.arc(ex * eyeOff + px * eyeSpread, ey * eyeOff + py * eyeSpread, eyeR, 0, Math.PI * 2)
  ctx.arc(ex * eyeOff - px * eyeSpread, ey * eyeOff - py * eyeSpread, eyeR, 0, Math.PI * 2)
  ctx.fill()

  // Spinning brush arc
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.8)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, R + 3, brush, brush + 1.1)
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
