import { cell, clearance, dist, label, position, tile, UNIT } from '../public/land.js'
import { centro } from '../public/soil.js'
import { offset, direction } from './navigation.js'
import { locaisParaSoltar, object } from './ruinas.js'
import { column, draw } from './resources.js'
import { seep } from './field.js'

// O cabeçote de escavação usa energia e comunicação por cabo. O chassi e o
// painel ficam na superfície. Uma célula mede 50 cm, a galeria fica a 1,5 m.
const reach = 12 * UNIT
const directions = ['N', 'L', 'S', 'O']
function entrance(s) {
  return Object.keys(s.dug).map(centro).filter((q) =>
    dist(q, s.body) <= 17 && s.soil[cell(q.x, q.y)] === 'terra' &&
    s.items.every((o) => clearance(q, o) > 1))
    .sort((a, b) => dist(a, s.body) - dist(b, s.body))[0]
}
export function tunnelOptions(s) {
  if (s.body.inside) return []
  const path = s.probe
  if (!path) {
    const q = entrance(s)
    if (!q) return []
    const id = cell(q.x, q.y)
    return [{ title: s.tunnels[id]?.shaft ? 'Inserir sonda no poço' : 'Abrir poço de 1,5 m', direcao: 'baixo', id }]
  }
  const actions = [{ title: 'Recolher sonda', direcao: 'cima' }]
  if (path.length > 1) actions.push({ title: 'Recuar 50 cm no túnel', direcao: 'voltar' })
  if ((path.length - 1) * 8 + 1.5 * UNIT >= reach) return actions
  for (const d of directions) {
    const q = offset(centro(path.at(-1)), direction(d), 8)
    const id = cell(q.x, q.y)
    if (path.includes(id) || !s.tiles[tile(q.x, q.y)]) continue
    const title = s.tunnels[id] ? 'Avançar no túnel' : 'Escavar túnel'
    actions.push({ title: title + ' · ' + d + ' · 50 cm', direcao: d, id })
  }
  return actions
}

export function tunnel(s, d, emit) {
  if (!tunnelOptions(s).some((a) => a.direcao === d.direcao && a.id === d.id)) return 'Acesso ao subsolo bloqueado.'
  if (d.direcao === 'cima') {
    delete s.probe
    return 'Sonda recolhida.'
  }
  if (d.direcao === 'voltar') s.probe.pop()
  else {
    const q = centro(d.id)
    if (!s.tunnels[d.id]) {
      const slice = s.root.exoplanet === 1 ? column(s, q) : null
      const n = slice ? null : draw(s, 'tunel', q.x, q.y)
      if (slice?.hard || n > 0.94) return 'Rocha compacta. Escolha outra direção.'
      const tipo = slice ? slice.deep :
        n < 0.000002 ? 'platina' : n < 0.00002 ? 'agua' : n < 0.06 ? 'substrato' : n < 0.13 ? 'sucata' : null
      if (tipo) {
        const local = locaisParaSoltar(s, s.probe ? centro(s.probe[0]) : q, [tipo])?.[0]
        if (!local) return 'Sem espaço para descarregar o material na superfície.'
        const achado = object(s, tipo, local.x, local.y, true, slice && tipo === 'substrato' ? 1 : undefined)
        if (slice && tipo === 'agua') seep(s, s.probe ? centro(s.probe[0]) : q, slice.head)
        emit('achado', { objeto: achado, texto: 'A sonda trouxe ' + label[tipo].toLowerCase() + ' à superfície.' })
      }
      s.tunnels[d.id] = { player: s.player, at: s.t }
      if (slice) {
        const { layer, temperature, head } = slice
        Object.assign(s.tunnels[d.id], { layer, pore: { temperature, head } })
      }
    }
    if (d.direcao === 'baixo') {
      s.tunnels[d.id].shaft = true
      s.probe = [d.id]
    } else s.probe.push(d.id)
  }
  const tip = centro(s.probe.at(-1))
  const cable = (1 + 0.5 * s.probe.length).toLocaleString('pt-BR')
  const tipReading = s.tunnels[s.probe.at(-1)]
  const texto = 'Sonda a 1,5 m de profundidade · Cabo ' + cable + ' de 12 m · Trecho ' + s.probe.at(-1) +
    (tipReading?.pore ? ' · ' + tipReading.layer + ' · ' + tipReading.pore.temperature.toLocaleString('pt-BR') + ' °C' : '')
  emit('tunel', { posicao: position(tip), trajeto: s.probe.slice(), texto })
  return texto
}
