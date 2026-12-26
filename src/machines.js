import { aoAlcance, canCarryMore, clamp, dist, hands, itemWeightKg, round, UNIT, vivo } from '../public/land.js'
import { moisture } from '../public/soil.js'
import { intensity, sky } from '../public/environment.js'
import { heightAt } from '../public/relief.js'
import { compile, maxStroke } from './blueprint.js'

export function install(s, design, points) {
  const { nodes, history } = compile(design)
  if (points.length !== nodes.length) throw new Error('A planta não cabe nesta região.')
  const id = s.serial + 1
  const group = nodes.map((n, i) => {
    const site = points[i]
    const radius = Math.hypot(n.width, n.height) * UNIT / 2
    const mechanical = { ...n, origin: { ...site }, group: id, index: i }
    if (!i) Object.assign(mechanical, { history, q: 0, speed: 0, heat: 0, work: 0 })
    const geometry = { axis: n.axis, shape: n.shape, width: n.width, height: n.height,
      material: n.material, thickness: n.thickness, offset: 0, vane: n.sail > 0 }
    const o = { id: ++s.serial, type: 'maquina', ...site, born: s.t, radius, mechanical, geometry }
    if (i) {
      const parent = points[n.parent]
      geometry.link = { x: parent.x - site.x, y: parent.y - site.y,
        z: heightAt(s, parent) - heightAt(s, site) }
    }
    return o
  })
  s.items.push(...group)
  return group
}

// O cliente recebe a geometria exposta, sem receita, estoque oculto, força
// da mola, parâmetros de transmissão, história geológica ou leituras futuras.
export function outer(o) {
  const { mechanical, cargo, ...surface } = o
  surface.geometry = structuredClone(o.geometry)
  if (cargo) surface.onTop = { type: cargo.type, variant: cargo.variant, scale: cargo.scale }
  return surface
}

export function instrument(o) {
  const g = o.geometry
  if (!g) return
  return { forma: g.shape, material: g.material, larguraCm: round(g.width * 100),
    cursoAparente: g.axis, deslocamento: round(g.offset), unidade: g.axis === 'giro' ? 'rad' : 'm',
    comCarga: Boolean(o.cargo) }
}

export function manipulations(s, o, add) {
  const alvo = 'v' + o.id
  if (hands(s.body).length < 2) {
    add('Mover junta · ' + alvo, 'acionar', { alvo, sign: 1 })
    add('Inverter esforço · ' + alvo, 'acionar', { alvo, sign: -1 })
  }
  if (o.geometry.axis !== 'vertical') return
  if (o.cargo) add('Retomar carga da guia · ' + alvo, 'retomar', { alvo })
  else for (const item of hands(s.body)) if (!vivo(item))
    add('Apoiar v' + item.id + ' na guia · ' + alvo, 'lastro', { alvo, part: item.id })
}

export function operate(s, o, d, emit) {
  const p = s.body
  if (!o || !aoAlcance(p, o) || !o.mechanical || p.desligado) throw new Error('Junta fora de alcance.')
  if (d.ato === 'acionar') {
    if (p.grasp || hands(p).length >= 2) throw new Error('Pinças ocupadas.')
    p.grasp = { id: o.id, x: o.x, y: o.y, z: heightAt(s, o) + 3 + (o.geometry.axis === 'vertical' ? o.geometry.offset * UNIT : 0), sign: d.sign, start: s.t, until: s.t + 1.5, initial: o.geometry.offset }
  } else {
    if (o.geometry.axis !== 'vertical' || o.geometry.offset > 0.49) throw new Error('Apoio alto demais.')
    if (d.ato === 'lastro') {
      const part = hands(p).find((it) => it.id === d.part)
      if (!part || o.cargo || vivo(part) || itemWeightKg(part) * 9.81 * dist(p, o) / UNIT > 16)
        throw new Error('Apoio ocupado ou torque insuficiente.')
      p.items.splice(p.items.indexOf(part), 1)
      delete part.pinca
      delete part.guardarEm
      o.cargo = part
    } else {
      const part = o.cargo
      if (!part || hands(p).length >= 2 || !canCarryMore(p.items, part, p.bagWorn).ok ||
          itemWeightKg(part) * 9.81 * dist(p, o) / UNIT > 16) throw new Error('Carga indisponível.')
      part.pinca = hands(p).some((a) => a.pinca === 1) ? 2 : 1
      p.items.push(part)
      delete o.cargo
    }
    emit('ensaio', { texto: 'Guia ' + d.alvo + (o.cargo ? ' recebeu carga.' : ' liberou a peça.') })
  }
  p.servoAt = s.t
  s.root.revision = (s.root.revision ?? 0) + 1
}

// Integração implícita no ponto médio. Cada relação de eixo transforma
// velocidade e força recíprocas. A inércia equivalente usa a razão ao quadrado.
export function solve(s, components, dt, air, crew, emit) {
  const m = components[0].mechanical
  let inertia = 0, k = 0, drive = 0, gravity = 0, drag = 0.018, limit = 12
  for (const o of components) {
    const n = o.mechanical, r = n.drive, spin = n.axis === 'giro'
    const mass = n.kg + itemWeightKg(o.cargo)
    inertia += mass * r * r * (spin ? n.width ** 2 / 8 : 1)
    k += n.spring * r * r
    if (n.axis === 'vertical') gravity += mass * 9.81 * r
    if (!spin) limit = Math.min(limit, (n.stroke ?? maxStroke[n.axis]) / r)
    const wind = air.vento * intensity(air, o.x, o.y) / 3.6
    const lever = spin ? n.width / 2 : 1
    drive += 0.55 * wind ** 2 * n.area * n.sail * lever * r
    drag += (0.02 + moisture(s, o.x, o.y) * 0.09 + Math.abs(m.speed) * 0.009 + (n.damping ?? 0)) * r * r
    for (const member of crew) {
      const p = member.body, grip = p.grasp
      if (grip?.id !== o.id) continue
      if (s.t >= grip.until || !aoAlcance(p, o) || member.pilot.evacuating || p.desligado || member.end || member.plan) {
        const text = 'Junta v' + o.id + ' · Variação de ' + round(o.geometry.offset - grip.initial) +
          (spin ? ' rad' : ' m') + ' sob esforço da pinça.'
        emit('ensaio', { orbe: member.player, texto: text, leitura: instrument(o),
          variacao: round(o.geometry.offset - grip.initial), unidade: spin ? 'rad' : 'm' })
        member.lastTouch = text
        delete p.grasp
        continue
      }
      grip.x = o.x
      grip.z = heightAt(s, o) + 3 + (n.axis === 'vertical' ? o.geometry.offset * UNIT : 0)
      const arm = Math.max(0.12, dist(p, o) / UNIT)
      const force = Math.min(16 / arm, 35, 0.65 * Math.min(8, p.solar) / Math.max(0.1, Math.abs(m.speed * r * lever)))
      drive += grip.sign * force * lever * r
    }
  }
  const speed = m.speed, q = m.q
  const average = (inertia * speed + dt / 2 * (drive - gravity - k * q)) /
    (inertia + dt / 2 * drag + dt * dt / 4 * k)
  let next = clamp(q + average * dt, 0, limit)
  for (const gate of components) {
    if (gate.geometry.axis !== 'horizontal') continue
    const future = { x: gate.mechanical.origin.x + next * gate.mechanical.drive * UNIT, y: gate.y }
    const obstructed = (p, r) => dist(p, future) < gate.radius + r && dist(p, future) < dist(p, gate)
    if (crew.some((c) => obstructed(c.body, 5)) ||
        s.items.some((o) => o !== gate && o.mechanical?.group !== m.group && obstructed(o, o.radius ?? 3))) next = q
  }
  m.q = next
  m.speed = next === q || next === limit || !next ? 0 : 2 * average - speed
  const energy = (a, v) => 0.5 * inertia * v * v + 0.5 * k * a * a + gravity * a
  const work = drive * (next - q)
  m.work += work
  m.heat += Math.max(0, energy(q, speed) + work - energy(next, m.speed))
  if (Math.abs(next - q) < 1e-8) return
  for (const o of components) {
    const n = o.mechanical
    o.geometry.offset = n.drive * next
    if (n.axis === 'horizontal') o.x = n.origin.x + o.geometry.offset * UNIT
  }
  s.revision = (s.revision ?? 0) + 1
}

export function mechanisms(s, dt, emit) {
  const groups = new Map()
  for (const o of s.items) {
    if (!o.mechanical) continue
    const key = o.mechanical.group
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(o)
  }
  if (!groups.size) return
  const air = sky(s), crew = [s, ...s.team]
  for (const parts of groups.values()) {
    parts.sort((a, b) => a.mechanical.index - b.mechanical.index)
    if (parts[0].mechanical.index === 0) solve(s, parts, dt, air, crew, emit)
  }
}
