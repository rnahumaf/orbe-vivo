import { blueprint, candidate } from './blueprint.js'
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
      plans[key] = blueprint(s, x, y)
      count++
    }
  }
}
