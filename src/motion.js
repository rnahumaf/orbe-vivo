import { throughGate } from './interior.js'
import { clamp, clearance, dist, itemWeightKg, radius, relevo, round, tile, UNIT } from '../public/land.js'
import { altitude, chassis, heightAt } from '../public/relief.js'
import { balance, land, strike, traction as contactForces } from './balance.js'
import { compact } from './piles.js'
import { moisture } from '../public/soil.js'
import { tires } from './imprints.js'
import { pull } from './rigging.js'
import { bearing, distanceOnSphere, face, fold, travel } from '../public/planet.js'
import { resistance } from './contact.js'
import { tread } from './hydrology.js'

export const TRACK = chassis.track, WHEEL = chassis.radius, TOP = 48
const gravity = 9.81 * UNIT
const signed = (r) => Math.atan2(Math.sin(r), Math.cos(r))

export function stop(p) {
  p.left = p.right = 0
}
export function suspension(s) {
  const p = s.body
  if (p.inside) {
    p.z = altitude(s, p.x, p.y)
    p.pitch = p.roll = 0
    return
  }
  const h = (a, d) => heightAt(s, { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d })
  const incline = (a, d) => Math.atan2(h(a, d) - h(a, -d), 2 * d)
  p.z = heightAt(s, p)
  p.pitch = incline(p.angle, 3.7)
  p.roll = incline(p.angle - Math.PI / 2, TRACK / 2)
}

// As duas formas de controle usam os mesmos eixos. A soma das velocidades
// move o centro, a diferença define a velocidade angular em rad/s.
export function driveStep(s, dt, carga, ceu, target) {
  const p = s.body, plan = s.plan
  const piso = { areia: 0.78, crosta: 0.98, cascalho: 0.74, trilha: 1, terra: 0.8 }[plan.terreno] ?? 1
  const forces = contactForces(s, p, carga, plan.left + plan.right < 0 ? -1 : 1)
  const traction = forces.efficiency * piso * (relevo(s.items, p) > 0 ? 0.64 : 1) * (1 - ceu.vento * 0.004) * carga.speedMult *
    clamp((p.solar - 0.12) / (13 * carga.energyMult), 0.08, 1) * (1 - 0.25 * s.alarm)
  p.grip = traction
  const slope = clamp(1 - 0.56 * Math.sin(p.pitch), 0.48, 1.08)
  const limite = Math.min(TOP, plan.speed) * traction / (1 + (p.tow?.kg ?? 0) * 0.22)
  let l, r, arrived = false
  if (target) {
    const error = signed(bearing(p, target) - p.angle)
    const remaining = distanceOnSphere(p, target)
    const turn = Math.min(14, limite)
    const pivot = clamp(error * TRACK / (2 * dt), -turn, turn)
    // Primeiro alinhe o eixo. Para avançar em linha reta, module as duas rodas juntas.
    if (Math.abs(error) > 0.00001) {
      l = pivot
      r = -pivot
    } else {
      const speed = Math.min(limite * slope, Math.abs(p.left + p.right) / 2 + forces.acceleration * dt)
      if (speed < 0.0001) return { obstacle: 'Tração insuficiente na encosta' }
      l = r = Math.min(speed, remaining / dt)
      arrived = remaining <= speed * dt + 1e-7
    }
  } else {
    // A inércia de uma carga pesada limita a aceleração e a inversão.
    const delta = forces.acceleration * dt
    const motor = (before, power) => before + clamp(limite * power / 100 *
      (plan.left === -plan.right ? 1 : power < 0 ? 2 - slope : slope) - before, -delta, delta)
    l = motor(p.left, plan.left)
    r = motor(p.right, plan.right)
  }
  const rotation = (l - r) * dt / TRACK
  const length = (l + r) * dt / 2
  const chord = rotation ? length * Math.sin(rotation / 2) / (rotation / 2) : length
  const next = travel(p, p.angle + rotation / 2, chord)
  if (arrived) Object.assign(next, fold(target.x, target.y))
  next.angle = signed(next.angle + rotation / 2)
  const passage = plan.kind === 'passagem'
  const obstacle = (length && (passage ? throughGate(s, next) : resistance(s, p, next))) || pull(s, next)
  if (obstacle) {
    p.impactAt = s.t
    stop(p)
    return { obstacle }
  }
  const crossed = face(p) !== face(next)
  const expanded = tile(p.x, p.y) !== tile(next.x, next.y)
  if (!crossed && !(passage && (p.inside || s.items.some((o) => o.id === plan.door && clearance(next, o) < 3)))) {
    tread(s, p, next)
    tires(s, p, next, carga.weightKg + (p.tow?.kg ?? 0) * 0.25)
  }
  p.left = l
  p.right = r
  p.spinL += l * dt / WHEEL
  p.spinR += r * dt / WHEEL
  p.angle = next.angle
  p.x = next.x
  p.y = next.y
  const meters = Math.abs(length) / UNIT
  s.distance += meters
  p.skill = clamp(p.skill + meters * 0.001, 0, 1)
  return { arrived, crossed, expanded }
}

export function release(s, item, point, impulse) {
  const mass = itemWeightKg(item)
  const p = s.body
  const top = heightAt(s, point)
  item.z = impulse != null ? top : Math.max(top, p.z + 3.84)
  item.vz = 0
  const speed = impulse != null ? Math.min(28, 7 / mass) : (p.left + p.right) / 2
  const a = impulse ?? p.angle
  item.vx = speed * Math.cos(a)
  item.vy = speed * Math.sin(a)
  item.x = point.x
  item.y = point.y
  delete item.support
  delete item.supports
  delete item.guardarEm
  delete item.pinca
}

// Passos curtos evitam atravessar um obstáculo. O piso dissipa energia
// por atrito, e cada impacto vertical conserva apenas uma fração da velocidade.
export function settleObjects(s, dt, emit) {
  balance(s, emit)
  const settled = []
  for (const o of s.items) {
    if (o.vz == null) continue
    for (let left = dt; left > 0; left -= 0.025) {
      const h = Math.min(left, 0.025)
      const next = fold(o.x + o.vx * h, o.y + o.vy * h)
      const collides = (q, r) => dist(next, q) < radius(o) + r && dist(next, q) < dist(o, q)
      if (!s.tiles[tile(next.x, next.y)] || [s.body, ...s.others].some((p) => collides(p, 6)) ||
          strike(s, o, next)) {
        o.vx = o.vy = 0
      } else Object.assign(o, next)
      o.vz -= gravity * h
      const previousZ = o.z
      o.z += o.vz * h
      if (land(s, o, previousZ, emit)) break
      const floor = heightAt(s, o)
      if (o.z > floor) continue
      o.z = floor
      o.vz = o.vz < -12 ? -0.14 * o.vz : 0
      const slope = (x, y) => heightAt(s, { x: o.x + x, y: o.y + y }) - floor
      const gx = slope(1, 0), gy = slope(0, 1)
      const normal = gravity / Math.hypot(1, gx, gy)
      const friction = (o.type === 'fio' ? 0.47 : o.type === 'chapa' ? 0.32 : 0.26) *
        (1 - 0.42 * moisture(s, o.x, o.y))
      o.vx -= gx * normal * h
      o.vy -= gy * normal * h
      const speed = Math.hypot(o.vx, o.vy)
      const damping = speed ? Math.max(0, 1 - normal * friction * h / speed) : 0
      o.vx *= damping
      o.vy *= damping
      if (!o.vz && !damping) {
        for (const key of ['vx', 'vy', 'vz', 'z']) delete o[key]
        settled.push(o)
        s.revision = (s.revision ?? 0) + 1
        emit('repouso', { objeto: o.id, x: round(o.x), y: round(o.y) })
        break
      }
    }
  }
  for (const o of settled)
    if (s.items.includes(o)) compact(s, s.items.filter((it) => dist(it, o) <= 16 && !it.support))
}
