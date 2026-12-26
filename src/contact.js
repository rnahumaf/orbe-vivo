import { blocked, clearance, dist, radius, solid, UNIT } from '../public/land.js'
import { passage } from './navigation.js'

// Se já existe sobreposição, só aceite passos que reduzam a penetração
// em cada obstáculo. A regra de entrada em solo bloqueado não muda.
export function resistance(s, from, to) {
  const reason = blocked(s, to)
  if (reason !== 'contato com superfície firme') return reason
  for (const o of s.items) {
    if (!solid(o)) continue
    const after = clearance(to, o)
    if (after < 5 && after <= clearance(from, o)) return reason
  }
  return null
}

// Teste de contato curto, limitado ao raio do corpo. O restante do caminho
// continua sujeito a colisões em cada passo, inclusive durante o desvio.
export function deflect(s, aim, side = 1) {
  const p = s.body
  const heading = Math.atan2(aim.y - p.y, aim.x - p.x)
  const nearby = { ...s, tiles: s.tiles, others: s.others, weather: s.weather, soil: s.soil, items: s.items.filter((o) => solid(o) && dist(o, p) < radius(o) + 10) }
  let best = null
  for (let step = 2; step <= 8; step++) {
    for (const sign of [side, -side]) {
      const a = heading + (sign * step * Math.PI) / 8
      const x = Math.cos(a),
        y = Math.sin(a)
      let from = p
      for (let n = 1; n <= 8; n++) {
        const to = { x: p.x + (x * n) / 2, y: p.y + (y * n) / 2 }
        if (resistance(nearby, from, to)) break
        from = to
        if (!best || best.reach < n) best = { x, y, sign, reach: n }
        if (n === 8) return best
      }
    }
  }
  return best
}

export function turnAside(s, aim, contact) {
  const p = s.body,
    plan = s.plan
  const prior = plan.reflex
  const reflex = prior ?? {
    origin: { x: p.x, y: p.y },
    cause: contact,
    at: s.distance,
    turns: 0,
    limit: s.feedback?.desvio && s.feedback.deslocamentoM < 2 ? 3 : 1,
    side: s.turn % 2 ? 1 : -1,
  }
  plan.reflex = reflex
  if (reflex.turns >= 4) return false
  const remaining = Math.min(1, (reflex.limit ?? 1) - (s.distance - reflex.at)) * UNIT
  if (remaining < 0.05) return false
  // Em colisões sucessivas, procure uma saída à vista antes de tatear de novo.
  // Após um desvio curto sem progresso, o corpo pode buscar saída por até 3 m.
  const exit = s.feedback?.desvio || prior ? passage(s, null, remaining) : []
  const v = !exit.length && deflect(s, aim, reflex.side)
  if (!exit.length && !v) return false
  reflex.turns++
  if (v) reflex.side = v.sign
  plan.points = [
    { x: p.x, y: p.y },
    ...(exit.length ? exit : [{ x: p.x + v.x * remaining, y: p.y + v.y * remaining }]),
  ]
  plan.cursor = 1
  plan.speed = Math.max(10, Math.min(plan.speed, 18))
  return true
}
