import { clamp, dist, noise, UNIT } from './land.js'

const tau = Math.PI * 2
const lift = 9.5
const fallDuration = Math.sqrt((2 * lift) / (9.81 * UNIT))
const approach = (a, b, rate, dt) => a + (b - a) * -Math.expm1(-rate * dt)

function rotateMatrix(m, dx, dy, radiusPx = 7.6) {
  const d = Math.hypot(dx, dy)
  if (d < 1e-4) return
  const angle = d / radiusPx
  const ax = -dy / d,
    ay = dx / d
  const c = Math.cos(angle),
    s = Math.sin(angle),
    t = 1 - c
  const r00 = t * ax * ax + c,
    r01 = t * ax * ay,
    r02 = s * ay
  const r10 = t * ax * ay,
    r11 = t * ay * ay + c,
    r12 = -s * ax
  const r20 = -s * ay,
    r21 = s * ax,
    r22 = c
  for (let col = 0; col < 3; col++) {
    const x = m[col * 3],
      y = m[col * 3 + 1],
      z = m[col * 3 + 2]
    m[col * 3] = r00 * x + r01 * y + r02 * z
    m[col * 3 + 1] = r10 * x + r11 * y + r12 * z
    m[col * 3 + 2] = r20 * x + r21 * y + r22 * z
  }
}

// Tudo aqui é uma pose. Não prevê posições, não altera a física nem envia
// o ponteiro ou os movimentos da câmera aos sentidos do organismo.
export class OrbeMotion {
  rotation = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1])
  velocity = { x: 0, y: 0 }
  gaze = { x: 0, y: 0 }
  breath = 0
  beat = 0
  blinkIn = 3.5
  blinkCount = 0
  drop = 0
  impact = 1
  roll = 0

  move(body, dt) {
    const prev = this.previous
    const cut = !prev || dist(prev, body) > 14 || body.held || prev.held
    const v = this.velocity
    if (cut || !dt) {
      v.x = v.y = 0
    } else {
      const dx = body.x - prev.x,
        dy = body.y - prev.y
      if (!this.height && !body.height) rotateMatrix(this.rotation, dx, dy)
      v.x = approach(v.x, dx / dt, 12, dt)
      v.y = approach(v.y, dy / dt, 12, dt)
    }
    this.previous = { x: body.x, y: body.y, held: body.held }
    const oldHeight = this.height || 0
    if (body.held) this.drop = fallDuration
    else if (prev?.held && !dt) this.drop = 0
    else this.drop = Math.max(0, this.drop - dt)
    this.height = this.drop ? lift * (1 - (1 - this.drop / fallDuration) ** 2) : body.height || 0
    if (oldHeight > 0 && !this.height && dt) this.impact = 0
    this.impact += dt
    return Math.hypot(v.x, v.y)
  }

  frame(s, body, dt, phase, interest, pointer) {
    const speed = this.move(body, dt)
    const sleep = body.sleepUntil || body.end ? 1 : 0
    this.sleep = body.end ? 1 : approach(this.sleep ?? sleep, sleep, sleep ? 5 : 10, dt)
    const squash = 0.26 * Math.exp(-this.impact * 10) * Math.sin(this.impact * 24)

    // Integre as frequências para mudar de ritmo sem reiniciar uma inspiração.
    this.breath = (this.breath + (s.rhythm.breaths / 60) * tau * dt) % tau
    this.beat = (this.beat + (s.rhythm.pulse / 60) * tau * dt) % tau
    this.pulse = 1 + 0.07 * Math.sin(this.beat)
    const air = (Math.sin(this.breath) - 0.12 * Math.sin(2 * this.breath)) * (0.019 + 0.016 * body.effort)
    const rolling = !this.height && !sleep ? Math.sin(phase) * Math.min(0.038, speed * 0.009) : 0
    this.roll = approach(this.roll, rolling, 15, dt)
    const shape = this.roll - squash
    const stretch = (this.drop / fallDuration) ** 4
    const relax = this.sleep * (1 - stretch)
    this.sx = (1 - shape - 0.22 * stretch + 0.15 * relax) * (1 - 0.6 * air)
    this.sy = (1 + shape + 0.38 * stretch - 0.26 * relax) * (1 + air)

    if (!sleep) this.blinkIn -= dt
    if (this.blinkIn <= 0) this.blinkIn = 2.8 + noise(++this.blinkCount, 87, s.seed) * 4.5
    const blink = this.blinkIn < 0.19 ? Math.sin((this.blinkIn / 0.19) * Math.PI) : 0
    this.blink = Math.max(blink, squash * 4.8, this.sleep)
    this.look(body, dt, speed, interest, pointer)
  }

  look(body, dt, speed, interest, pointer) {
    let x = 0,
      y = 0
    const sleep = body.sleepUntil || body.end
    if (!sleep && !body.held) {
      if (speed > 1.2) {
        x = this.velocity.x / (speed + 2)
        y = this.velocity.y / (speed + 2)
      } else {
        const target = interest || (pointer && dist(body, pointer) < 90 ? pointer : null)
        if (target) {
          const scale = interest ? Math.max(10, dist(target, body) * 1.25) : 36
          x = (target.x - body.x) / scale
          y = (target.y - body.y) / scale
        }
      }
    }
    const response = interest ? 11 : 7
    this.gaze.x = approach(this.gaze.x, clamp(x, -0.8, 0.8), response, dt)
    this.gaze.y = approach(this.gaze.y, clamp(y, -0.72, 0.72), response, dt)
  }
}
