import { survey, summary } from './survey.js'
import { blocked, clamp, clearance, dist, label, position, round, tile, UNIT, vivo } from '../public/land.js'
import { heightAt } from '../public/relief.js'
import { distanceOnSphere, travel } from '../public/planet.js'
import { moisture, terrain } from '../public/soil.js'
import { expand } from './ruinas.js'
import { photograph } from './photograph.js'

// Os relatórios continuam disponíveis depois do pouso. Nesse caso a unidade
// física já é um objeto do terreno e deixa de ocupar a posição do relatório.
function scoutContact(s, point, self) {
  for (const member of [s.root, ...s.root.team])
    for (const other of member.scouts)
      if (other.active && other !== self && dist(other, point) < 4) return true
  return false
}

export function launch(s, ref, program, emit) {
  const p = s.body
  const item = p.items.find((o) => o.type === 'explorador' && 'v' + o.id === ref)
  if (!item || p.inside || !item.wh || s.scouts.filter((o) => o.active).length >= 4)
    throw new Error('Lançamento indisponível.')
  const { degrees, meters, interval, pattern } = program ?? {}
  if (!['linha', 'zigue'].includes(pattern) || ![degrees, meters, interval].every(Number.isInteger) ||
    degrees < 0 || degrees > 359 || meters < 3 || meters > 60 || interval < 3 || interval > 20)
    throw new Error('Confira o programa do explorador.')
  const angle = (degrees - 90) * Math.PI / 180
  const where = travel(p, angle, 9)
  if (blocked(s, where) || s.items.some((o) => clearance(where, o) < 2) ||
    scoutContact(s, where)) throw new Error('Espaço de lançamento ocupado.')
  p.items.splice(p.items.indexOf(item), 1)
  const scout = { ...item, ...where, z: heightAt(s, where), meters, interval, pattern,
    distance: 0, next: interval, leg: 0, turns: 0, active: true }
  delete scout.pinca
  delete scout.guardarEm
  s.scouts.push(scout)
  emit('explorador', { id: item.id, texto: 'Explorador ' + item.id + ' lançado a ' + degrees + '° por ' + meters + ' m.' })
}

function transmit(s, o, emit) {
  if (distanceOnSphere(o, s.body) > 100 * UNIT) return
  const { detail: objects, rest } = survey(s, o)
  const rare = objects.find((it) => vivo(it) || it.type === 'agua' || it.type === 'platina')
  const ground = terrain(s, o.x, o.y)
  const water = Math.round(moisture(s, o.x, o.y) * 100)
  const report = { ...position(o), at: s.t, ground, water, estimate: summary(rest), rare: rare?.type, distance: round(o.distance) }
  o.report = report
  const texto = 'Explorador ' + o.id + ' · ' + report.distance.toLocaleString('pt-BR') + ' m · ' +
    ground + ' · Umidade ' + water + '%' + (rare ? ' · ' + label[rare.type] : '') +
    (o.active ? '' : ' · Percurso encerrado')
  emit('explorador', { texto, report, foto: photograph({ ...s.root, body: o, root: s.root, items: objects }, o) })
  if (rare && !s.beacons.some((b) => b.id === rare.id)) {
    const beacon = { id: rare.id, type: rare.type, ...position(rare), player: s.player, at: s.t }
    s.beacons.push(beacon)
    emit('sinal', { ...beacon, texto: 'Explorador ' + o.id + ' detectou ' + label[rare.type].toLowerCase() + '.' })
  }
}

export function advanceScouts(s, dt, emit) {
  for (const o of s.scouts) {
    if (!o.active) continue
    const length = Math.min(dt * 1.4, o.meters - o.distance)
    const next = travel(o, o.angle, length * UNIT)
    const cost = (2.4 + 0.2 * Math.abs(o.volts - 5)) * dt / 3600
    o.wh = Math.max(0, o.wh - cost)
    if (blocked(s, next) || dist(s.body, next) < 7 || scoutContact(s, next, o)) {
      o.angle += Math.PI / 5
      o.turns++
    } else {
      o.turns = 0
      const region = tile(o.x, o.y)
      Object.assign(o, next)
      o.z = heightAt(s, o)
      if (region !== tile(o.x, o.y)) expand(s, false, emit, o)
      o.distance += length
    }
    if (o.distance >= o.meters - 1e-6 || o.turns > 10 || o.wh <= 0) o.active = false
    if ((o.distance >= o.next || !o.active) && o.wh > 0) {
      transmit(s, o, emit)
      o.wh = clamp(o.wh - 0.0005, 0, o.wh)
      o.next += o.interval
      if (o.pattern === 'zigue') o.angle += (o.leg++ % 2 ? -1 : 1) * Math.PI / 3
    }
    if (!o.active) {
      const unit = { ...position(o), type: o.type, id: o.id, wh: o.wh, volts: o.volts, kg: o.kg, born: o.born }
      s.items.push(unit)
    }
  }
  s.scouts = s.scouts.filter((o) => o.active || o.report && s.t - o.report.at < 90)
}
