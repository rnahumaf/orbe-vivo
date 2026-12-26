import { layer, uncover } from './piles.js'
import { survey } from './survey.js'
import { column, draw } from './resources.js'
import { aoAlcance, blocked, cell, clamp, dist, label, position, radius, UNIT, visible, vivo } from '../public/land.js'
import { centro, moisture } from '../public/soil.js'
import { UMIDADE_PLANTIO } from '../public/nature.js'
import { bearings, direction, offset } from './navigation.js'
import { molhar } from './hydrology.js'
import { locaisParaSoltar, object } from './ruinas.js'

export function workSite(s, rumo, alcance = 10) {
  if (s.body.inside || !bearings.includes(rumo)) return null
  const p = offset(s.body, direction(rumo), alcance)
  const ponto = centro(cell(p.x, p.y))
  return visible(s, s.body, ponto.x, ponto.y) && !blocked(s, ponto) ? ponto : null
}

// Cada depósito é finito e independe do instante da escavação.
function deposito(s, p) {
  const chave = cell(p.x, p.y)
  if (s.dug[chave]) return null
  if (s.root.exoplanet === 1) return column(s, p).shallow
  const n = draw(s, 'subsolo', p.x, p.y)
  if (n < 0.000002) return 'platina'
  if (n < 0.00002) return 'agua'
  if (n < 0.045) return 'substrato'
  if (n < 0.08) return 'peca'
  if (n < 0.18) return 'sucata'
  return null
}
export const monteEm = (s, p) => s.items.find((o) => o.type === 'monte' && dist(o, p) <= radius(o))

// Uma fração da água sob pressão escapa antes da coleta. A evaporação e
// o escoamento ficam com a hidrologia e a umidade do chassi afeta a corrosão.
export function seep(s, outlet, head) {
  const loss = 0.12 + 0.36 * head
  molhar(s, outlet, loss)
  const splash = loss * Math.max(0, 1 - dist(s.body, outlet) / (2 * UNIT))
  s.body.umidade = clamp(s.body.umidade + 12 * splash, 0, 100)
}

const livre = (s, p) => s.items.every((o) => dist(o, p) > radius(o) + 1)
export function locaisDeTrabalho(s) {
  const locais = { escavar: [], preparar: [], plantar: [], regar: [], oco: [] }
  if (s.body.inside) return locais
  for (const rumo of bearings) {
    const p = workSite(s, rumo)
    if (!p || !livre(s, p)) continue
    const tipo = s.soil[cell(p.x, p.y)]
    if (tipo === 'canteiro') {
      if (moisture(s, p.x, p.y) >= UMIDADE_PLANTIO) locais.plantar.push(rumo)
      if (moisture(s, p.x, p.y) < 0.45) locais.regar.push(rumo)
    } else if (tipo === 'terra') locais.preparar.push(rumo)
    else {
      locais.escavar.push(rumo)
      if (s.root.exoplanet === 1 ? column(s, p).porous : deposito(s, p)) locais.oco.push(rumo)
    }
  }
  return locais
}
export function escavar(s, plano, emit) {
  const p = workSite(s, plano.direcao)
  const monte = plano.alvo ? s.items.find((o) => 'v' + o.id === plano.alvo) : p && monteEm(s, p)
  let tipo
  if (monte) {
    if (monte.type !== 'monte' || !aoAlcance(s.body, monte) || !visible(s, s.body, monte.x, monte.y))
      return 'O morro saiu do alcance.'
    if (!survey(s).detail.includes(monte)) return 'Preciso examinar a pilha primeiro.'
    tipo = layer(monte)?.type
    if (!tipo) return 'Pilha esgotada.'
  } else {
    if (plano.alvo || !p || !locaisDeTrabalho(s).escavar.includes(plano.direcao))
      return 'Solo ocupado ou já escavado.'
    tipo = deposito(s, p)
  }
  const local = tipo && locaisParaSoltar(s, monte ?? p, [tipo])?.[0]
  if (tipo && !local) return 'Preciso liberar espaço para os achados antes de cavar.'
  let achado
  if (monte) {
    achado = uncover(s, monte, local)
    emit('escavacao', { monte: monte.id, camadas: monte.camadas })
  } else {
    const chave = cell(p.x, p.y)
    if (s.root.exoplanet === 1 && tipo === 'agua') seep(s, p, column(s, p).head / 2)
    s.dug[chave] = true
    s.soil[chave] = 'terra'
    delete s.wear[chave]
    emit('solo', { celula: chave, tipo: 'terra', posicao: p })
  }
  if (!tipo) return s.root.exoplanet === 1 ? 'Regolito exposto. Posso abrir um poço para a sonda.' :
    'Terra exposta. Preciso de água e substrato para preparar o canteiro.'
  achado ??= object(s, tipo, local.x, local.y, true, s.root.exoplanet === 1 && tipo === 'substrato' ? 1 : undefined)
  const texto = `Encontrei ${label[tipo].toLowerCase()} ao cavar.`
  emit('achado', { objeto: achado, texto })
  return texto
}

export function preparar(s, rumo, emit) {
  if (!locaisDeTrabalho(s).preparar.includes(rumo)) return 'Preciso de terra livre e escavada.'
  const itens = s.body.items
  const agua = itens.find((o) => o.type === 'agua'), substrato = itens.find((o) => o.type === 'substrato')
  if (!agua || !substrato) return 'Faltam água ou substrato para o canteiro.'
  const p = workSite(s, rumo)
  s.soil[cell(p.x, p.y)] = 'canteiro'
  molhar(s, p, 0.46)
  s.body.items = itens.filter((o) => o !== agua && o !== substrato)
  const texto = 'Canteiro preparado. Posso transplantar enquanto houver umidade.'
  emit('canteiro', { posicao: p, agua: agua.id, substrato: substrato.id, texto })
  return texto
}
export function regar(s, alvo, rumo, emit) {
  const solo = !alvo && locaisDeTrabalho(s).regar.includes(rumo) && workSite(s, rumo)
  if (!solo && (!vivo(alvo) || !aoAlcance(s.body, alvo))) return 'Não há cultivo ao alcance.'
  const ponto = alvo || solo
  const i = s.body.items.findIndex((o) => o.type === 'agua')
  if (i < 0) return 'Não tenho água para regar.'
  if (moisture(s, ponto.x, ponto.y) >= 0.75) return 'Já há água suficiente.'
  const [agua] = s.body.items.splice(i, 1)
  molhar(s, ponto, 0.48)
  if (alvo) alvo.vigor = clamp(alvo.vigor + 14, 0, 100)
  const texto = 'Usei uma ampola de água para regar.'
  emit('rega', { agua: agua.id, posicao: position(ponto), texto })
  return texto
}
