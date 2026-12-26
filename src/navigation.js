import { bearing } from '../public/planet.js'
import { around } from './spatial.js'
import { cell, clearance, dist, round, SIGHT, solid, UNIT, visible } from '../public/land.js'

const angles = { N: -2, NE: -1, L: 0, SE: 1, S: 2, SO: 3, O: 4, NO: 5 }
export const bearings = Object.keys(angles)
export function direction(key) {
  const a = Number.isFinite(key) ? key : ((angles[key] ?? 0) * Math.PI) / 4
  return { x: Math.cos(a), y: Math.sin(a) }
}
export const offset = (p, v, length) => ({ x: p.x + v.x * length, y: p.y + v.y * length })

// O contorno do corpo precisa caber na passagem. Medimos somente segmentos
// visíveis, sem consultar o terreno atrás das ruínas nem prever uma expansão.
function visibleFloor(s) {
  const p = s.body
  const nearby = around(s).filter((o) => solid(o) && clearance(p, o) <= SIGHT)
  const view = { tiles: s.tiles, occluders: nearby, weather: s.weather }
  const obstacles = nearby.filter((o) => visible(view, p, o.x, o.y))
  return (pt) =>
    visible(view, p, pt.x, pt.y) &&
    !s.others?.some((o) => !o.inside && dist(o, pt) < 10) &&
    !obstacles.some((o) => clearance(pt, o) < 5)
}

// Distância livre por direção em metros. O tato ainda verifica cada passo.
export function openings(s) {
  if (s.body.inside) return {}
  const open = visibleFloor(s)
  const results = {}
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16
    const v = { x: Math.cos(a), y: Math.sin(a) }
    let length = 0
    for (let n = 1; n <= UNIT * 3; n++) {
      if (!open(offset(s.body, v, n))) break
      length = n
    }
    const sector = bearings[(Math.round(i / 4) + 2) % 8]
    if (length >= 4) results[sector] = Math.max(results[sector] ?? 0, round(length / UNIT))
  }
  return results
}

// Em uma curva entre duas ruínas, nenhum raio reto precisa apontar para
// a saída. Procure caminhos curtos no piso visto, em passos de um pixel.
// A busca termina no limite da visão. Nunca há consulta à área escondida.
const neighbors = bearings
  .map((key) => direction(key))
  .map((v) => ({ x: Math.round(v.x), y: Math.round(v.y) }))
export function passage(s, heading, remaining) {
  const start = s.body
  const limit = UNIT * 3
  const open = visibleFloor(s)
  // Preserve qualquer azimute livre. A busca discreta fica para passagens estreitas.
  if (heading) {
    const length = Math.min(UNIT, remaining)
    const base = Math.atan2(heading.y, heading.x)
    for (let i = 0; i <= 12; i++) {
      const a = base + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.19
      const v = direction(a)
      let d = 0
      while (d < length && open(offset(start, v, Math.min(d + 1, length)))) d = Math.min(d + 1, length)
      if (d === length) return [offset(start, v, length)]
    }
  }
  const tracks = s.route.slice(-80).filter((pt) => dist(pt, start) < limit + UNIT)
  const root = { x: start.x, y: start.y, steps: 0 }
  const stride = 2 * limit + 1
  const seen = new Uint8Array(stride * stride)
  const key = (p) => Math.round(p.y - start.y + limit) * stride + Math.round(p.x - start.x + limit)
  seen[key(root)] = 1
  const queue = [root]
  let best,
    top = -Infinity
  for (const at of queue) {
    for (const v of neighbors) {
      const point = offset(at, v, 1)
      const d = dist(point, start)
      if (d > limit || seen[key(point)]) continue
      if (!open(point)) {
        seen[key(point)] = 1
        continue
      }
      if (!open(offset(at, v, 0.5))) continue
      seen[key(point)] = 1
      point.steps = at.steps + Math.hypot(v.x, v.y)
      point.parent = at
      queue.push(point)
      if (d < 4) continue
      const advance = heading ? heading.x * (point.x - start.x) + heading.y * (point.y - start.y) : 0
      let clearance = UNIT
      for (const pt of tracks)
        clearance = Math.min(clearance, Math.max(Math.abs(pt.x - point.x), Math.abs(pt.y - point.y)))
      const familiar = s.known[cell(point.x, point.y)]
      const score = d + advance * 0.55 + clearance - 0.25 * (point.steps - d) + (familiar ? 0 : 4)
      if (score > top) {
        top = score
        best = point
      }
    }
  }
  if (!best) return []
  // Conserve o primeiro metro e ajuste o restante na próxima observação local.
  const path = []
  for (let p = best; p.parent; p = p.parent) path.push(p)
  path.reverse()
  const points = []
  let previous = root,
    lastDirection,
    left = Math.min(UNIT, remaining)
  for (const point of path) {
    const dx = point.x - previous.x,
      dy = point.y - previous.y
    const length = Math.hypot(dx, dy)
    if (lastDirection?.x === dx && lastDirection.y === dy) points.pop()
    const step = Math.min(length, left) / length
    points.push({ x: previous.x + dx * step, y: previous.y + dy * step })
    left -= length
    if (left < 0.001) break
    previous = point
    lastDirection = { x: dx, y: dy }
  }
  return points
}

// Desconte a distância percorrida, inclusive ao fazer curvas.
export function nextPassage(s, emit) {
  const plan = s.plan
  const leg = s.legs.at(-1)
  const left = plan.reflex
    ? (plan.reflex.at + plan.reflex.limit - s.distance) * UNIT
    : plan.explore - (s.distance - leg.distance) * UNIT
  if (left < 0.05) return false
  if (plan.waypoint) plan.heading = direction(bearing(s.body, plan.waypoint))
  const next = passage(s, plan.reflex ? null : plan.heading, left)
  if (!next.length) return false
  plan.points.push(...next)
  emit('trecho_planejado', { turno: s.turn, de: { x: s.body.x, y: s.body.y }, pontos: next })
  return true
}
