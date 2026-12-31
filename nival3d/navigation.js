import { spacing, bounds, width, depth } from './subsoil.js'

// O casco tem 73,4 cm de diâmetro. A margem cobre os sensores laterais
// e a rotação da mochila. A folga vertical inclui a antena.
export const body = { radius: 0.44, step: 0.13, drop: 0.15, height: 1.14, grade: 0.5 }
// Reservar 3,5 cm no planejamento. Ao passar na diagonal perto da
// quina de uma célula sem apoio, o casco real ainda cabe entre amostras.
const margin = 0.035
const ring = radius =>
  Array.from({ length: 12 }, (_, i) => {
    const angle = (Math.PI * i) / 6
    return [radius * Math.cos(angle), radius * Math.sin(angle)]
  })
const footprint = ring(body.radius),
  envelope = ring(body.radius + margin)
const neighbors = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
]
const separation = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const wet = (ground, x, y, z) => ground.water?.unsafe(x, y, z) ?? (x < 3.8 && y <= 0.04)
const heuristic = (p, goal) => separation(p, goal) + 0.4 * Math.abs(p.y - goal.y)
const key = p =>
  Math.round((p.x - bounds.left) / spacing) +
  width * (Math.round((p.z - bounds.back) / spacing) + depth * Math.round((p.y - bounds.bottom) * 2))

class Frontier {
  nodes = []
  add(node) {
    let i = this.nodes.length
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (this.nodes[parent].score <= node.score) break
      this.nodes[i] = this.nodes[parent]
      i = parent
    }
    this.nodes[i] = node
  }
  pop() {
    const nodes = this.nodes
    const first = nodes[0],
      last = nodes.pop()
    if (nodes.length) {
      let i = 0
      while (i * 2 + 1 < nodes.length) {
        let child = i * 2 + 1
        if (child + 1 < nodes.length && nodes[child + 1].score < nodes[child].score) child++
        if (nodes[child].score >= last.score) break
        nodes[i] = nodes[child]
        i = child
      }
      nodes[i] = last
    }
    return first
  }
}

export class Passage {
  constructor(ground, rocks = []) {
    this.ground = ground
    this.solids = new Map()
    this.version = 0
    this.contacts = new Float64Array(footprint.length)
    this.setRocks(rocks)
  }

  // Uma rocha sobre o teto da galeria não bloqueia o trânsito na galeria.
  setRocks(rocks) {
    this.version++
    this.solids.clear()
    for (const rock of rocks) {
      const reach = rock.radius + body.radius + margin
      for (let x = Math.floor(rock.x - reach); x <= rock.x + reach; x++) {
        for (let z = Math.floor(rock.z - reach); z <= rock.z + reach; z++) {
          const id = x + z * 64
          if (!this.solids.has(id)) this.solids.set(id, [])
          this.solids.get(id).push(rock)
        }
      }
    }
  }

  contact(x, z, level, planning = false) {
    const radius = planning ? body.radius + margin : body.radius
    const probes = planning ? envelope : footprint
    const ground = this.ground
    const y = ground.support(x, z, level, body.height)
    if (!Number.isFinite(y) || y - level > body.step || level - y > body.drop || wet(ground, x, y, z)) return NaN
    const obstacles = this.solids.get(Math.floor(x) + Math.floor(z) * 64)
    if (obstacles) {
      for (const stone of obstacles) {
        const bottom = stone.bottom ?? stone.top - 2 * stone.radius
        if (bottom >= y + body.height || stone.top <= y + body.step) continue
        if ((x - stone.x) ** 2 + (z - stone.z) ** 2 < (stone.radius + radius) ** 2) return NaN
      }
    }
    for (let i = 0; i < footprint.length; i++) {
      const [dx, dz] = probes[i]
      const foot = ground.support(x + dx, z + dz, y, body.height)
      if (!Number.isFinite(foot) || Math.abs(foot - y) > body.radius * body.grade || wet(ground, x + dx, foot, z + dz)) return NaN
      // Degraus curtos demais para afetar a inclinação média do casco
      // ainda podem prender a roda. Verificar também a primeira célula.
      if (i % 3 === 0) {
        const rim = ground.support(x + (dx * spacing) / radius, z + (dz * spacing) / radius, y, body.height)
        if (!Number.isFinite(rim) || Math.abs(rim - y) > body.step) return NaN
      }
      if (i >= 6 && Math.abs(foot - this.contacts[i - 6]) > 2 * body.radius * body.grade) return NaN
      this.contacts[i] = foot
    }
    return y
  }

  // A mesma varredura serve para validar um atalho ou o movimento físico.
  // Testar apenas o destino permitiria saltar uma fenda num quadro lento.
  trace(from, x, z, planning = false) {
    const dx = x - from.x,
      dz = z - from.z
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return null
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.04))
    let y = from.y
    for (let i = 1; i <= steps; i++) {
      y = this.contact(from.x + (dx * i) / steps, from.z + (dz * i) / steps, y, planning)
      if (!Number.isFinite(y)) return null
    }
    return { x, y, z }
  }

  // Só reutilizar rotas enquanto a origem e a geometria forem as mesmas.
  *route(from, goal) {
    const stamp = [this.version, this.ground.revision, from.x, from.y, from.z].join('/')
    if (this.origin !== stamp) {
      this.origin = stamp
      this.routes = new Map()
    }
    const cache = this.routes
    const id = [goal.x, goal.y, goal.z].join('/')
    if (!cache.has(id)) cache.set(id, yield* this.find(from, goal))
    return cache.get(id)
  }

  // A* em camadas. A busca pode ser retomada em outro passo da simulação.
  // Se o terreno mudar durante a busca, descarte o caminho antigo.
  *find(from, goal) {
    const version = this.version,
      revision = this.ground.revision
    if (
      !Number.isFinite(this.contact(from.x, from.z, from.y)) ||
      !Number.isFinite(this.contact(goal.x, goal.z, goal.y))
    )
      return null
    if (separation(from, goal) <= 3) {
      const end = this.trace(from, goal.x, goal.z, true)
      if (end && Math.abs(end.y - goal.y) <= body.step && this.trace(from, goal.x, goal.z))
        return [from, end]
    }
    const frontier = new Frontier(),
      best = new Map()
    const start = { point: from, cost: 0, score: heuristic(from, goal), prior: null }
    frontier.add(start)
    best.set(key(from), start)
    let count = 0
    while (frontier.nodes.length) {
      if (++count % 12 === 0) yield
      if (revision !== this.ground.revision || version !== this.version) return null
      const current = frontier.pop()
      const p = current.point
      if (current !== best.get(key(p))) continue
      if (separation(p, goal) < spacing * 1.45) {
        const end = this.trace(p, goal.x, goal.z, true)
        if (end && Math.abs(end.y - goal.y) <= body.step) {
          const route = [end]
          for (let n = current; n; n = n.prior) route.push(n.point)
          const waypoints = yield* this.shorten(route.reverse())
          return revision === this.ground.revision && version === this.version ? waypoints : null
        }
      }
      for (const [dx, dz] of neighbors) {
        const x = (Math.round(p.x / spacing) + dx) * spacing
        const z = (Math.round(p.z / spacing) + dz) * spacing
        const y = this.contact(x, z, p.y, true)
        if (!Number.isFinite(y)) continue
        const next = { x, y, z }
        const cost = current.cost + separation(p, next) + 0.6 * Math.abs(y - p.y)
        const id = key(next)
        if (best.has(id) && best.get(id).cost <= cost + 1e-6) continue
        if (!this.trace(p, x, z, true)) continue
        const entry = { point: next, cost, score: cost + heuristic(next, goal), prior: current }
        best.set(id, entry)
        frontier.add(entry)
      }
    }
    return null
  }

  *shorten(points) {
    const route = [points[0]]
    for (let i = 0; i < points.length - 1;) {
      let j = i + 1
      while (j + 1 < points.length) {
        if (j % 5 === 0) yield
        const b = points[j + 1]
        const pass = this.trace(points[i], b.x, b.z, true)
        if (!pass || Math.abs(pass.y - b.y) > body.step) break
        j++
      }
      route.push(points[j])
      i = j
    }
    return route
  }
}
