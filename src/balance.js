import { clamp, clearance, dist, hands, itemWeightKg, portable, radius, UNIT, vivo } from '../public/land.js'
import { heightAt } from '../public/relief.js'
import { MeshBatch, Montagem, VERTEX_STRIDE } from '../public/geometria.js'
import { part3D } from '../public/parts3d.js'
import { moisture } from '../public/soil.js'
import { sky } from '../public/environment.js'
import { fold, local } from '../public/planet.js'
import { around } from './spatial.js'
import { patch, reactions } from './support-polygon.js'

const G = 9.81
// Altura e área de apoio são medidas na malha da peça. A área útil é
// menor que o retângulo envolvente em peças com ressaltos ou terminais.
const bounds = new Map()
export function shape(o) {
  const key = [o.type, o.variant, o.scale].join('/')
  if (bounds.has(key)) return bounds.get(key)
  const batch = new MeshBatch(1200)
  part3D(new Montagem(batch, 0, 0, 0), o)
  let height = 0, halfWidth = 0, halfDepth = 0
  for (let i = 0; i < batch.count * VERTEX_STRIDE; i += VERTEX_STRIDE) {
    halfWidth = Math.max(halfWidth, Math.abs(batch.data[i]))
    halfDepth = Math.max(halfDepth, Math.abs(batch.data[i + 1]))
    height = Math.max(height, batch.data[i + 2])
  }
  const ratio = o.type === 'pilha' ? 0.53 : 0.85
  const rx = halfWidth * ratio, ry = halfDepth * ratio
  const footprint = Math.min(rx, ry)
  const resistance = ({ circuito: 10, controlador: 12, pilha: 35, fio: 7, chapa: 65, substrato: 4 })[o.type] ?? 48
  const result = { height, footprint, resistance, rx, ry }
  if (bounds.size > 2048) bounds.clear()
  bounds.set(key, result)
  return result
}

export const supporting = (s, o) => o && s.items.some((q) => q.support === o.id || q.supports?.includes(o.id))
const stable = (o) => portable(o) && !vivo(o) && !o.tow && o.vz == null
const bottom = (s, o) => o.z ?? heightAt(s, o)
const top = (s, o) => bottom(s, o) + shape(o).height
const byId = (a, b) => a.id - b.id
const tolerance = UNIT * 0.004

function setBases(o, ids) {
  if (!ids.includes(o.support)) o.support = ids[0]
  if (ids.length > 1) o.supports = ids
  else delete o.supports
}

// Um obstáculo lateral só intercepta a queda quando os intervalos
// verticais se cruzam. Preserve a saída de uma penetração já existente.
export function strike(s, o, next) {
  const end = { ...o, ...next }
  for (const q of around(s, o)) {
    if (q === o || q.type === 'monte') continue
    if (!portable(q) || vivo(q)) {
      if (clearance(next, q) < radius(o) && clearance(next, q) < clearance(o, q)) return true
      continue
    }
    if (dist(next, q) > 8 || o.z >= top(s, q) || o.z + shape(o).height <= bottom(s, q)) continue
    const after = patch(end, q, shape)
    if (after && after.area > (patch(o, q, shape)?.area ?? 0) + 1e-10) return true
  }
  return false
}

// Primeiro plano cruzado na descida. O contato é inelástico, com
// atrito de Coulomb durante o deslizamento. Uma peça recém-tombada
// já começa no plano e não pode ser capturada outra vez pela mesma face.
export function land(s, o, previousZ, emit) {
  if (o.vz >= 0 || !portable(o) || vivo(o)) return false
  const contacts = [], floor = heightAt(s, o)
  let level = floor
  for (const q of around(s, o)) {
    if (q === o || !stable(q) || dist(o, q) > 8 || !patch(o, q, shape)) continue
    const z = top(s, q)
    if (previousZ <= z || o.z > z + tolerance || z <= floor) continue
    level = Math.max(level, z)
    contacts.push({ base: q, z })
  }
  if (!contacts.length || o.z > level) return false
  const speed = Math.hypot(o.vx, o.vy)
  const friction = (0.61 - 0.22 * moisture(s, o.x, o.y)) * -o.vz
  if (speed > friction) {
    o.vx *= 1 - friction / speed
    o.vy *= 1 - friction / speed
    o.vz = 0
    // Separe as faces por uma unidade de precisão para que o passo
    // seguinte também intercepte o plano enquanto houver contato.
    o.z = level + Number.EPSILON * Math.max(1, Math.abs(level))
    return false
  }
  const ids = contacts.filter((c) => level - c.z <= tolerance).map((c) => c.base.id).sort((a, b) => a - b)
  for (const key of ['vx', 'vy', 'vz']) delete o[key]
  o.z = level
  o.sorted = true
  setBases(o, ids)
  s.root.revision = (s.root.revision ?? 0) + 1
  emit('apoio', { base: o.support, bases: ids, peca: o.id })
  return true
}

// Ao mirar a borda, o braço pode alcançar o vão até uma segunda
// superfície nivelada. A posição final ainda precisa tocar as duas.
function placement(s, part, base, offset) {
  const { angle } = s.body, x = Math.cos(angle), y = Math.sin(angle)
  const d = offset * 0.94 * shape(base).footprint
  const level = top(s, base)
  const nearby = around(s, base).filter((o) => o !== base && portable(o) && !vivo(o) && dist(o, base) < 10).sort(byId)
  let point = fold(base.x + d * x, base.y + d * y)
  if (offset) {
    let best = Infinity
    for (const o of nearby) {
      if (!stable(o) || Math.abs(top(s, o) - level) > tolerance) continue
      const q = local(base, o), dx = q.x - base.x, dy = q.y - base.y
      const gap = Math.hypot(dx, dy)
      if (!gap || gap >= best || dx * x + dy * y < 0.8 * gap) continue
      const mid = { ...part, ...fold(base.x + dx / 2, base.y + dy / 2) }
      if (!patch(mid, base, shape) || !patch(mid, o, shape)) continue
      point = { x: mid.x, y: mid.y }
      best = gap
    }
  }
  const placed = { ...part, ...point }
  const bases = [base]
  let z = level
  for (const o of nearby) {
    if (!patch(placed, o, shape)) continue
    const surface = top(s, o)
    if (stable(o) && Math.abs(surface - level) <= tolerance) {
      bases.push(o)
      z = Math.max(z, surface)
    } else if (surface > level && bottom(s, o) < level + shape(part).height) return
  }
  return { ...point, z, bases: bases.filter((o) => z - top(s, o) <= tolerance).sort(byId).map((o) => o.id) }
}

export function stackOptions(s, near, add) {
  for (const part of hands(s.body)) {
    if (vivo(part)) continue
    for (const base of near) {
      if (!stable(base)) continue
      const ref = { alvo: 'v' + base.id, peca: 'v' + part.id }
      if (placement(s, part, base, 0)) add('Empilhar ' + ref.peca + ' sobre ' + ref.alvo, 'empilhar', { ...ref, ajuste: 0 })
      if (placement(s, part, base, 1)) add('Apoiar ' + ref.peca + ' na borda de ' + ref.alvo, 'empilhar', { ...ref, ajuste: 1 })
    }
  }
}
export function stack(s, part, base, offset, emit) {
  const p = s.body
  if (!stable(part) || !stable(base) || !hands(p).includes(part) || !s.items.includes(base)) return 'Apoio indisponível.'
  const point = placement(s, part, base, offset ?? 0)
  if (!point) return 'Apoio indisponível.'
  const { x, y, z, bases } = point
  const torque = G * itemWeightKg(part) * dist(p, point) / UNIT
  if (z > p.z + 10 || torque > 16) return 'Altura ou torque acima do limite das pinças.'
  p.items.splice(p.items.indexOf(part), 1)
  delete part.pinca
  delete part.guardarEm
  Object.assign(part, { x, y, z, support: base.id, sorted: true })
  setBases(part, bases)
  s.items.push(part)
  emit('apoio', { base: base.id, bases, peca: part.id, torque })
  return 'Peça v' + part.id + ' apoiada sobre v' + base.id + '.'
}

function fall(s, o, failure, emit) {
  delete o.support
  delete o.supports
  const { angle, reason } = failure
  const speed = reason === 'sem contato' ? 0 : Math.min(12, Math.sqrt(G * UNIT * shape(o).height / 2))
  o.vx = speed * Math.cos(angle)
  o.vy = speed * Math.sin(angle)
  o.vz = 0
  s.root.revision = (s.root.revision ?? 0) + 1
  emit('desabamento', { texto: 'A peça v' + o.id + ' perdeu apoio.', objeto: o.id, motivo: reason })
}

function forces(s, o, above, wind) {
  const { height, footprint } = shape(o)
  const area = 2 * footprint * height / UNIT ** 2
  const weight = G * itemWeightKg(o)
  const floor = heightAt(s, o)
  const sx = heightAt(s, { x: o.x + 1, y: o.y }) - floor
  const sy = heightAt(s, { x: o.x, y: o.y + 1 }) - floor
  const fx = wind * area - weight * sx, fy = -weight * sy
  const load = weight + above.load
  // Os esforços horizontais chegam pelo topo. O peso próprio e o
  // arrasto do vento atuam a meia altura. Momentos em N × unidade.
  const x = (above.mx + height * (above.fx + fx / 2)) / load
  const y = (above.my + height * (above.fy + fy / 2)) / load
  return { x, y, load, fx: fx + above.fx, fy: fy + above.fy }
}

const emptyLoad = () => ({ load: 0, mx: 0, my: 0, fx: 0, fy: 0 })
function transmit(loads, force, shares) {
  for (const { contact, fraction, mx, my } of shares) {
    const { base, dx, dy } = contact
    const sum = loads.get(base) ?? emptyLoad()
    sum.load += fraction * force.load
    sum.mx += (mx - dx * fraction) * force.load
    sum.my += (my - dy * fraction) * force.load
    sum.fx += force.fx * fraction
    sum.fy += force.fy * fraction
    loads.set(base, sum)
  }
}

// Refaça os contatos de baixo para cima. A altura crescente impede
// ciclos. Uma superfície que se afastou não sustenta a peça a distância.
function contactsAt(s, o, objects, network) {
  const patches = []
  let z = -Infinity
  for (const id of o.supports ?? [o.support]) {
    const base = objects.get(id)
    if (!stable(base) || (base.support && !network.has(base))) continue
    const c = patch(o, base, shape)
    if (!c) continue
    c.z = top(s, base)
    z = Math.max(z, c.z)
    patches.push(c)
  }
  if (!patches.length) return
  o.z = z
  network.set(o, patches.filter((c) => z - c.z <= tolerance).sort((a, b) => byId(a.base, b.base)))
}

export function balance(s, emit) {
  const parts = s.items.filter((o) => o.support)
  if (!parts.length) return
  const objects = new Map(s.items.map((o) => [o.id, o]))
  parts.sort((a, b) => a.z - b.z || byId(a, b))
  const network = new Map(), failures = new Map(), broken = new Set()
  for (const o of parts) contactsAt(s, o, objects, network)
  const wind = (sky(s).vento / 3.6) ** 2 * 0.55
  // A soma inclui todas as ramificações acima da mesma base. Se ela
  // ceder, recalcule as reações das restantes antes de liberar as peças.
  let changed
  do {
    changed = false
    const loads = new Map()
    for (let i = parts.length - 1; i >= 0; i--) {
      const o = parts[i]
      if (failures.has(o)) continue
      const contacts = (network.get(o) ?? []).filter((c) => !broken.has(c.base) && !failures.has(c.base))
      network.set(o, contacts)
      const force = forces(s, o, loads.get(o) ?? emptyLoad(), wind)
      const shares = contacts.length && reactions(contacts, force)
      const friction = shares && shares.reduce((sum, { contact: { base }, fraction }) =>
        sum + fraction * (0.61 - 0.22 * moisture(s, base.x, base.y)), 0)
      if (!shares || Math.hypot(force.fx, force.fy) > friction * force.load) {
        const overloaded = (o.supports ?? [o.support]).some((id) => broken.has(objects.get(id)))
        const reason = !contacts.length ? (overloaded ? 'sobrecarga' : 'sem contato') :
          shares ? 'deslizamento' : 'tombamento'
        const x = shares ? force.fx : force.x - (contacts[0]?.dx ?? 0)
        const y = shares ? force.fy : force.y - (contacts[0]?.dy ?? 0)
        failures.set(o, { angle: Math.atan2(y, x), reason })
        changed = loads.has(o) || changed
        continue
      }
      transmit(loads, force, shares)
    }
    for (const [base, sum] of loads) {
      const limit = shape(base).resistance * (1 - 0.35 * moisture(s, base.x, base.y))
      if (sum.load <= limit) continue
      broken.add(base)
      changed = true
    }
  } while (changed)
  for (const o of parts) {
    if (failures.has(o)) fall(s, o, failures.get(o), emit)
    else setBases(o, network.get(o).map((c) => c.base.id))
  }
}

export function traction(s, p, load, slope) {
  const mass = 7.8 + load.weightKg
  const wheelRadius = 1.75 / UNIT
  const tilt = Math.atan(Math.hypot(Math.tan(p.pitch), Math.tan(p.roll)))
  const normal = mass * G * Math.cos(tilt)
  const wet = moisture(s, p.x, p.y)
  const friction = (s.plan.terreno === 'areia' ? 0.68 : 0.84) * (1 - 0.54 * wet)
  const torque = 4 * 1.65 * clamp(p.solar / 9, 0.15, 1)
  const pull = Math.min(torque / wheelRadius, friction * normal)
  const gravity = mass * G * Math.sin(p.pitch) * slope
  const resistance = (p.tow?.kg ?? 0) * G * (0.45 + 0.26 * wet)
  let forward = 0
  for (const o of hands(p)) forward += itemWeightKg(o) * 8.2
  const center = (forward - (load.weightKg - forward / 8.2) * 2.8) / mass
  const stability = clamp(1 - Math.abs(center - 4.3 * Math.tan(p.pitch)) / 4, 0.25, 1)
  return { acceleration: Math.max(0, pull - gravity - resistance) / mass * UNIT,
    efficiency: clamp((1 - 0.47 * wet) * stability, 0.15, 1), torque }
}
