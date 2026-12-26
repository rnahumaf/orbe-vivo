import { blueprint, candidate, compile, designRequest } from './blueprint.js'
import { expression } from './mind.js'
import { TILE, tile } from '../public/land.js'

// Leitura antecipada do setor. Um resultado tardio nunca edita uma região
// ocupada, já visitada ou de outra missão. O piloto não recebe esta fila.
export class Generator {
  constructor(app) {
    this.app = app
    this.last = new WeakMap()
  }
  anticipate(s) {
    if (this.pending || (this.last.get(s) ?? 0) > s.t) return
    this.last.set(s, s.t + 4)
    this.pending = true
    const schedule = globalThis.setImmediate ?? queueMicrotask
    schedule(() => {
      this.pending = false
      if (this.app.s !== s || s.pause || s.end) return
      this.prepare(s)
    })
  }
  prepare(s) {
    const plans = s.designs ??= {}
    const free = (key) => !s.tiles[key] && !s.inactiveTiles?.has(key)
    const nearby = new Set()
    for (const orb of [s, ...s.team]) {
      for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) < 3) continue
        nearby.add(tile(orb.body.x + i * TILE, orb.body.y + j * TILE))
      }
    }
    let count = 0
    for (const key of Object.keys(plans)) {
      if (!nearby.has(key) || !free(key)) delete plans[key]
      else count++
    }
    for (const key of nearby) {
      if (count >= 48) break
      if (!free(key) || plans[key]) continue
      const [x, y] = key.split(',').map(Number)
      if (!candidate(s, x, y)) continue
      const local = plans[key] = blueprint(s, x, y)
      count++
      if (!this.job && this.app.preferences.generation && this.app.verified && s.t >= (s.designAt ?? 0)) {
        s.designAt = s.t + 600
        const controller = new AbortController()
        this.job = { controller, promise: this.create(s, x, y, controller.signal).then((result) => {
          if (result && s === this.app.s && free(key) && plans[key] === local) plans[key] = result
        }).catch(() => {
          this.app.emit('aviso', { texto: 'Geração externa indisponível. A geração local continua.' })
        }).finally(() => { this.job = null }) }
      }
    }
  }
  async create(s, x, y, signal) {
    const app = this.app
    const request = designRequest(s, x, y, app.preferences.model)
    app.flush()
    const id = await app.archive.reserve(s, request.body.model, 'Geração regional', 0.01,
      { endpoint: 'responses', entrada: request.body, origem: 'gerador' })
    if (!id) throw new Error('Sem orçamento')
    const flight = { request, ready: s.t }
    try {
      flight.data = await app.provider(request, app.key, signal)
      const value = JSON.parse(expression(flight.data))
      compile(value)
      return value
    } catch (error) {
      flight.error = error
      throw error
    } finally {
      app.archive.finishCall(s, id, app.receipt(flight), app.pendingEvents)
      app.pendingEvents = []
    }
  }
  async close() {
    this.job?.controller.abort()
    await this.job?.promise
  }
}
