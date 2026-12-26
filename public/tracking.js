import { clamp, dist } from './land.js'
import { chassis } from './relief.js'

const point = (p) => ({ x: p.x, y: p.y, z: p.z || 0, angle: p.angle ?? 0, spinL: p.spinL ?? 0, spinR: p.spinR ?? 0, pitch: p.pitch ?? 0, roll: p.roll ?? 0 })
const margin = 11

// Interpole somente o intervalo já observado. Nunca avance o corpo para
// uma posição prevista, que poderia estar atrás de uma barreira.
export class Tracking {
  // O relógio local percorre apenas trechos já recebidos. Cada trecho
  // conserva a duração física e as curvas passam pela pose intermediária.
  cursor(now) {
    const elapsed = clamp(now - this.start, 0, this.duration)
    return elapsed === this.duration ? this.end : this.offset + elapsed * this.rate
  }
  sample(now) {
    const t = this.cursor(now)
    if (t >= this.end) return this.to
    let i = 1
    while (this.path[i].at < t) i++
    const a = this.path[i - 1], b = this.path[i]
    if (t === b.at) return b.pose
    if (b.cut || t === a.at) return a.pose
    const from = a.pose, to = b.pose
    const fraction = (t - a.at) / (b.at - a.at)
    const mix = (key) => from[key] + (to[key] - from[key]) * fraction
    return { x: mix('x'), y: mix('y'), z: mix('z'), spinL: mix('spinL'), spinR: mix('spinR'),
      pitch: mix('pitch'), roll: mix('roll'),
      angle: from.angle + b.turn * fraction }
  }
  append(at, pose, cut = false) {
    const prev = this.to
    const delta = pose.angle - prev.angle
    let turn = Math.atan2(Math.sin(delta), Math.cos(delta))
    // Os giros acumulados das rodas distinguem uma curva curta de
    // uma rotação maior que meia volta entre duas capturas esparsas.
    const wheels = ((pose.spinL - prev.spinL) - (pose.spinR - prev.spinR)) * chassis.radius / chassis.track
    const extra = 2 * Math.PI * Math.round((wheels - turn) / (2 * Math.PI))
    if (Math.abs(wheels - turn - extra) < 0.05) turn += extra
    this.path.push({ at, pose, turn, cut })
    this.to = pose
    this.end = at
  }
  // A estação já reservou a janela de apresentação. Use seu relógio
  // inclusive quando a liberação chega depois do início do segmento.
  playback(s, origin) {
    const { start, end, next, motion = [] } = s.playback
    this.start = start
    this.offset = this.end = this.duration = this.jitter = 0
    this.until = this.cutAt = -Infinity
    this.to = origin
    this.path = [{ at: 0, pose: origin }]
    if (this.stopped || !next || end <= start || next.t <= s.t) return
    const elapsed = (t) => Math.round((t - s.t) * 1e6) / 1000
    const span = elapsed(next.t)
    if (!(span > 0)) return
    this.duration = end - start
    this.rate = span / this.duration
    const add = (at, pose) => {
      const cut = Math.hypot(pose.x - this.to.x, pose.y - this.to.y) > Math.max(14, 0.06 * (at - this.end))
      const deadline = at === span ? end : start + at / this.rate
      if (cut) this.cutAt = deadline
      if (Object.keys(pose).some((k) => this.to[k] !== pose[k])) this.until = deadline
      this.append(at, pose, cut)
    }
    for (const [t, x, y, z, angle, spinL, spinR, pitch, roll] of motion) {
      const at = elapsed(t)
      if (!(at > this.end && at < span)) continue
      add(at, point({ x, y, z, angle, spinL, spinR, pitch, roll }))
    }
    add(span, point(next.body))
  }
  receive(s, now) {
    // A idade e os recibos do rádio podem mudar várias vezes durante a
    // mesma exposição. Só a chegada de outra pose reinicia a interpolação.
    const stopped = Boolean(s.paused || s.ended || s.body.desligado || s.link?.signal === 'Sinal interrompido')
    const changed = this.run !== s.sceneId || this.player !== s.player
    const buffered = Boolean(s.playback)
    if (!buffered && !this.buffered && s.t === this.time && !changed && stopped === this.stopped) return
    const p = point(s.body)
    const gap = now - this.receivedAt
    const interval = (s.t - this.time) * 1000
    // A estação também captura a cada 1 s em repouso. Não ligue duas
    // faces distantes do atlas com uma trajetória fictícia.
    const jump = !this.to || changed || interval <= 0 || interval > 2500 ||
      gap < 0 || gap > 2500 || Math.hypot(p.x - this.to.x, p.y - this.to.y) > Math.max(14, 0.06 * interval)
    const reset = jump || stopped || this.stopped || this.buffered
    this.buffered = buffered
    this.run = s.sceneId
    this.player = s.player
    this.time = s.t
    this.receivedAt = now
    this.stopped = stopped
    if (buffered) {
      const relocated = interval > 0 && Math.hypot(p.x - this.previous.x, p.y - this.previous.y) >
        Math.max(14, 0.06 * (now - (this.last ?? now)))
      if (!this.to || changed || interval < 0 || relocated) {
        this.center = this.previous = p
        this.heading = p.angle
        this.phase = 0
      }
      this.playback(s, p)
      return
    }
    if (reset) {
      this.path = [{ at: 0, pose: p }]
      this.end = this.duration = this.jitter = 0
      this.to = p
      this.start = now
      this.previous = p
      this.heading = p.angle
      if (jump || !stopped) this.center = p
      this.phase = 0
      return
    }
    const prev = this.to
    if (Object.keys(p).every((k) => p[k] === prev[k])) return
    this.offset = this.cursor(now)
    while (this.path.length > 1 && this.path[1].at <= this.offset) this.path.shift()
    this.append(this.end + interval, p)
    this.start = now
    // Uma pequena reserva absorve a variação do rádio. Na volta dos
    // pacotes rápidos elimine a fila aos poucos, sem um salto de posição.
    const pending = this.end - this.offset
    this.jitter = 0.75 * this.jitter + 0.25 * Math.min(160, Math.abs(gap - interval))
    const brake = s.body.left === 0 && s.body.right === 0 && !s.plan
    const target = brake ? interval : interval + 18 + Math.min(100, interval * 0.07 + this.jitter)
    this.duration = Math.min(1600, clamp(target, pending / 1.35, pending * 1.16))
    this.rate = pending / this.duration
  }
  frame(now, s, allowance = margin) {
    const body = this.sample(now)
    const elapsed = clamp(now - (this.last ?? now), 0, 64)
    if (this.buffered && (this.last ?? -Infinity) < this.cutAt && now >= this.cutAt) {
      this.center = this.previous = body
      this.heading = body.angle
      this.phase = 0
    }
    this.last = now
    const movendo = ['deslocamento', 'pulso', 'passagem'].includes(s.plan?.kind) && !this.stopped
    const interpolating = now < (this.buffered ? this.until : this.start + this.duration)
    const travel = dist(this.previous, body)
    // A cabeça acompanha o deslocamento, inclusive em marcha a ré. Durante
    // um giro parado siga o chassi. Nunca use o salto entre duas cenas.
    if (travel > 0.0001 && travel < 14) {
      this.heading = Math.atan2(body.y - this.previous.y, body.x - this.previous.x)
    } else if (travel >= 14 || this.previous.angle !== body.angle) {
      this.heading = body.angle
    }
    this.phase += travel * 0.75
    this.previous = body
    const delta = dist(body, this.center)
    const still = this.stopped
    const gap = movendo || interpolating ? allowance : 0
    const shifting = !still && delta > gap + 0.005
    if (shifting) {
      const amount = (1 - gap / delta) * (1 - Math.exp(-elapsed / (gap ? 95 : 140)))
      this.center = {
        x: this.center.x + (body.x - this.center.x) * amount,
        y: this.center.y + (body.y - this.center.y) * amount,
      }
    } else if (!still && !gap) this.center = body
    if (!movendo && !interpolating) this.phase = 0
    return { body, center: this.center, heading: this.heading ?? body.angle,
      phase: this.phase, active: interpolating || shifting }
  }
}
