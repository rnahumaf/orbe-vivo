import { aoAlcance, blocked, cell, clamp, dist, label, noise, position, radius, visible, vivo } from '../public/land.js'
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
  const n = noise(p.x, p.y, s.seed + 610)
  if (n < 0.008) return 'agua'
  if (n < 0.045) return 'substrato'
  if (n < 0.08) return 'peca'
  if (n < 0.18) return 'sucata'
  return null
}
export const monteEm = (s, p) => s.items.find((o) => o.type === 'monte' && dist(o, p) <= radius(o))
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
      if (deposito(s, p)) locais.oco.push(rumo)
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
    const n = noise(monte.x + monte.camadas * 37, monte.y, s.seed + 842)
    tipo = n < 0.012 ? 'broto' : n < 0.05 ? 'agua' : n < 0.15 ? 'substrato' :
      n < 0.27 ? 'pilha' : n < 0.41 ? 'peca' : n < 0.59 ? 'circuito' : 'sucata'
  } else {
    if (plano.alvo || !p || !locaisDeTrabalho(s).escavar.includes(plano.direcao))
      return 'Solo ocupado ou já escavado.'
    tipo = deposito(s, p)
  }
  const local = tipo && locaisParaSoltar(s, monte ?? p, [tipo])?.[0]
  if (tipo && !local) return 'Preciso liberar espaço para os achados antes de cavar.'
  if (monte) {
    monte.camadas--
    if (!monte.camadas) s.items.splice(s.items.indexOf(monte), 1)
    emit('escavacao', { monte: monte.id, camadas: monte.camadas })
  } else {
    const chave = cell(p.x, p.y)
    s.dug[chave] = true
    s.soil[chave] = 'terra'
    delete s.wear[chave]
    emit('solo', { celula: chave, tipo: 'terra', posicao: p })
  }
  if (!tipo) return 'Terra exposta. Preciso de água e substrato para preparar o canteiro.'
  const achado = object(s, tipo, local.x, local.y, true)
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
