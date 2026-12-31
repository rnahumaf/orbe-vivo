import { validLocation } from './checkpoints.js'

const turnRate = 2.8
const acceleration = 1.45
const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z)

// O motor só recebe um destino. Nenhuma curva da câmera ou relógio da
// animação pode mover o corpo para o outro lado de um obstáculo.
export class Drive {
  constructor(passage, start, heading = 0, landing) {
    this.passage = passage
    this.position = { ...start }
    this.heading = heading
    if (validLocation(landing)) {
      const [x, level, z, yaw, gaze, tilt] = landing
      const y = passage.contact(x, z, level)
      if (Number.isFinite(y)) {
        this.position = { x, y, z }
        this.heading = yaw
        this.visor = { gaze, tilt }
      }
    }
    this.distance = 0
    this.trackLength = 0
    this.rolling = 0
    this.speed = 0
    this.state = 'arrived'
    this.goal = null
  }

  navigate(goal, cruise = 0.92) {
    this.straight = false
    this.reverse = false
    this.goal = { ...goal }
    this.cruise = cruise
    this.speed = 0
    this.version = this.passage.version
    this.revision = this.passage.ground.revision
    this.search = this.passage.route(this.position, this.goal)
    this.state = 'planning'
  }

  // Uma manobra curta não pode virar um desvio automático em torno
  // de uma rocha. A ré mantém a frente do chassi no sentido original.
  roll(meters) {
    const p = this.position
    const target = this.passage.trace(
      p,
      p.x + Math.sin(this.heading) * meters,
      p.z + Math.cos(this.heading) * meters,
    )
    this.reverse = meters < 0
    this.straight = true
    this.goal = target
    this.version = this.passage.version
    this.revision = this.passage.ground.revision
    this.speed = 0
    this.cruise = this.reverse ? 0.42 : 0.73
    this.route = [p, target]
    this.index = 1
    this.state = target ? 'moving' : 'blocked'
  }

  turnTo(heading, dt) {
    const angle = angleDelta(this.heading, heading)
    const turn = Math.min(Math.abs(angle), turnRate * dt)
    this.heading += Math.sign(angle) * turn
    return Math.abs(angle) - turn
  }

  advance(dt) {
    if (!this.goal || this.state === 'arrived' || !(dt > 0)) return
    if (this.version !== this.passage.version || this.revision !== this.passage.ground.revision) {
      if (this.straight) {
        this.speed = 0
        this.state = 'blocked'
        return
      }
      this.navigate(this.goal, this.cruise)
    }
    if (this.state === 'blocked') return
    if (this.state === 'planning') {
      const deadline = performance.now() + 1
      do {
        const step = this.search.next()
        if (step.done) {
          this.search = null
          this.route = step.value
          this.index = 1
          this.state = this.route ? 'moving' : 'blocked'
          break
        }
      } while (performance.now() < deadline)
      return
    }
    dt = Math.min(dt, 0.08)
    const target = this.route[this.index],
      p = this.position
    const remaining = distance(target, p)
    const angle = this.straight || !remaining ? 0 : this.turnTo(Math.atan2(target.x - p.x, target.z - p.z), dt)
    const last = this.index === this.route.length - 1
    const brake = last ? Math.sqrt(2 * acceleration * remaining) : this.cruise
    const desired = Math.min(brake, this.cruise) * Math.max(0, Math.cos(angle))
    this.speed += Math.sign(desired - this.speed) * Math.min(Math.abs(desired - this.speed), acceleration * dt)
    if (angle > 0.28 && remaining > 0) {
      this.speed = 0
      return
    }
    const step = Math.min(remaining, this.speed * dt)
    const t = remaining > 0 ? step / remaining : 1
    const next = this.passage.trace(p, p.x + (target.x - p.x) * t, p.z + (target.z - p.z) * t)
    if (!next) {
      this.speed = 0
      this.state = 'blocked'
      return
    }
    this.position = next
    const traveled = Math.hypot(step, next.y - p.y)
    this.distance += traveled
    // A projeção da polilinha é invariável à divisão do movimento em quadros.
    this.trackLength += step
    this.rolling += this.reverse ? -traveled : traveled
    if (step >= remaining && ++this.index === this.route.length) {
      this.state = 'arrived'
      this.speed = 0
    }
  }
}
