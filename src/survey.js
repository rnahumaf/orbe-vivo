import { aboveHorizon, altitude, heightAt } from '../public/relief.js'
import { around } from './spatial.js'
import { activeItems, buried, clearance, dist, door, position, SIGHT, solid, visible, vivo } from '../public/land.js'
import { exterior, layer } from './piles.js'
import { draw } from './resources.js'

export const DETAIL = 10

export function detectable(s, p, o) {
  if (p.inside) return !p.desligado && p.inside.id === o.id
  const point = o.type === 'conteiner' ? door(o) : o
  if (buried(o) || !visible(s, p, point.x, point.y)) return false
  const surface = s.surface ?? s.root
  return !surface || aboveHorizon(surface, p, point, solid(o) ? 8 : 0.65)
}

// Um ciclo mede até dez sinais. Consultar o estado ou abrir o mapa não avança
// o cursor. Só outra aquisição muda a amostra no mesmo local.
export function survey(s, p = s.body) {
  const local = (p.inside ? activeItems(s) : around(s, p)).filter((o) => clearance(p, o) <= SIGHT)
  const view = { surface: s, tiles: s.tiles, weather: s.weather, occluders: local.filter(solid) }
  const signals = local.filter((o) => detectable(view, p, o)).sort((a, b) =>
    clearance(p, a) - clearance(p, b) || a.id - b.id)
  const scan = p === s.body && s.scan && dist(s.scan, p) < 8 ? s.scan : null
  const start = scan && signals.length > DETAIL ? (scan.page * DETAIL) % signals.length : 0
  const ranked = start ? signals.slice(start).concat(signals.slice(0, start)) : signals
  const detail = ranked.slice(0, DETAIL)
  const rest = ranked.slice(DETAIL)
  return { detail, rest, page: (scan?.page ?? 0) + 1 }
}

function composition(objects) {
  const metal = objects.filter((o) => ['chapa', 'fio', 'sucata', 'pilha', 'peca', 'carcaca', 'circuito'].includes(o.type))
  const organic = objects.filter((o) => vivo(o) || o.type === 'residuo')
  const hints = [metal.length * 2 >= objects.length ? 'Predomina metal' : 'Materiais misturados']
  if (objects.some((o) => ['fio', 'circuito'].includes(o.type))) hints.push('possível fiação')
  if (objects.some((o) => ['peca', 'sucata', 'carcaca'].includes(o.type))) hints.push('indícios de peças')
  hints.push(organic.length * 5 > objects.length ? 'possível matéria orgânica' : 'sinal orgânico fraco')
  return hints.join(', ') + '.'
}
export function summary(rest) {
  if (!rest.length) return
  const count = rest.length > 14 ? 'Muitos sinais' : rest.length > 4 ? 'Vários sinais' : 'Poucos sinais'
  return count + ' sem identificação. ' + composition(rest)
}

export function pileReading(s, o) {
  const previous = s.seen[o.id]
  const pass = previous?.camadas === o.camadas ? previous.leitura ?? 1 : 1
  const samples = []
  for (let i = 0; i < 6; i++) {
    const depth = o.camadas - i % o.camadas
    const n = draw(s, 'eco', o.x, o.y, depth + 10 * i)
    const type = n < 0.64 / pass ? ['fio', 'sucata', 'terra', 'peca'][i % 4] : layer(o, depth)?.type
    samples.push({ type })
  }
  const top = layer(o)?.type
  const hint = pass < 3 ? '' : !top ? ' Eco superficial fraco.' :
    ['fio', 'pilha', 'circuito'].includes(top) ? ' Possível componente elétrico perto do topo.' :
      ' Forma irregular próxima à superfície.'
  return { leitura: pass, estimativa: composition(samples) + hint }
}

export function scanAgain(s, target) {
  const { detail, rest, page } = survey(s)
  if (target) {
    const o = detail.find((item) => item.type === 'monte' && 'v' + item.id === target)
    if (!o) return 'Pilha fora da leitura atual.'
    const previous = s.seen[o.id]
    const leitura = Math.min(3, 1 + (previous?.camadas === o.camadas ? previous.leitura ?? 1 : 1))
    s.seen[o.id] = { ...exterior(o), leitura, observedAt: s.t,
      observedZ: o.z ?? (o.type === 'monte' ? altitude(s, o.x, o.y) : heightAt(s, o)) }
    const reading = pileReading(s, o)
    Object.assign(s.seen[o.id], reading)
    return 'Pilha v' + o.id + ' · Leitura ' + leitura + '. ' + reading.estimativa
  }
  if (!rest.length) return 'Todos os sinais de superfície já estão na leitura.'
  s.scan = { ...position(s.body), page: page * DETAIL < detail.length + rest.length ? page : 0 }
  const next = survey(s)
  return 'Leitura ' + next.page + ' · ' + next.detail.map((o) => 'v' + o.id).join(', ') + '. ' + summary(next.rest)
}
