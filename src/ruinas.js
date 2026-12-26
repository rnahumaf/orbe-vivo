import { blueprint, candidate } from './blueprint.js'
import { install } from './machines.js'
import { compact, exterior } from './piles.js'
import { identify, partAt } from './parts.js'
import { deposit, draw, geology } from './resources.js'
import { catalogo, dist, noise, radius, TILE, tile, visible } from '../public/land.js'
import { caracterizar } from '../public/nature.js'
import { centro } from '../public/soil.js'
import { prepareGround } from './hydrology.js'

export function object(s, type, x, y, silvestre = false, variant) {
  if (type === 'monte' || !Object.hasOwn(catalogo, type)) throw new Error('Tipo de objeto desconhecido.')
  const o = { id: ++s.serial, type, x: Math.round(x), y: Math.round(y), born: s.t }
  s.items.push(identify(s, caracterizar(s, o, silvestre), variant))
  return o
}

// O raio inclui toda a base. Reserve espaço para as rodas e para a saída do abrigo.
export function cabeNoSolo(s, objeto, folga = 1) {
  const r = radius(objeto)
  if (dist(objeto, s.body) < r + 6 || s.others?.some((p) => dist(p, objeto) < r + 6)) return false
  for (const dx of [-r, r])
    for (const dy of [-r, r])
      if (!s.tiles[tile(objeto.x + dx, objeto.y + dy)]) return false
  for (const [chave, tipo] of Object.entries(s.soil))
    if (tipo === 'canteiro' && dist(objeto, centro(chave)) < r + 3) return false
  return !s.items.some((o) => dist(o, objeto) < r + radius(o) + folga)
}

// Reserve todos os lugares antes de consumir uma camada ou desmontar o alvo.
// Uma peça solta pode ficar sobre o morro. A altura acompanha as camadas restantes.
export function locaisParaSoltar(s, origem, tipos) {
  const p = s.body
  const area = { ...s, tiles: s.tiles, others: s.others, weather: s.weather, soil: s.soil, items: s.items.filter((o) => o !== origem && o.type !== 'monte') }
  const rumo = Math.atan2((origem.y ?? p.y) - p.y, (origem.x ?? p.x) - p.x)
  const candidatos = origem.type ? [] : [origem]
  for (const raio of [12, 18]) {
    for (let i = 0; i < 16; i++) {
      const a = rumo + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI / 8
      candidatos.push({ x: Math.round(p.x + raio * Math.cos(a)), y: Math.round(p.y + raio * Math.sin(a)) })
    }
  }
  const locais = []
  for (const type of tipos) {
    const ponto = candidatos.find((q) =>
      cabeNoSolo(area, { ...q, type }, 0.5) && visible(area, p, q.x, q.y))
    if (!ponto) return null
    area.items.push({ ...ponto, type })
    locais.push(ponto)
  }
  return locais
}

// Um antigo pátio de triagem serve de origem. Sinais de vida ficam além da vista inicial.
const patio = [
  ['conteiner', 100, 180],
  ['ruina', 96, 103, 0],
  ['ruina', 165, 88, 1],
  ['ruina', 247, 139, 2],
  ['ruina', 80, 270, 3],
  ['carcaca', 173, 211],
  ['sucata', 173, 182],
  ['pilha', 175, 168],
  ['fio', 113, 120],
  ['circuito', 155, 145],
  ['painel_solar', 207, 190],
]

// O módulo trouxe um único lote de peças. O terreno ao redor não fornece
// componentes industriais. Os afloramentos só aparecem na leitura de campo.
function pouso(s) {
  const base = object(s, 'conteiner', 100, 180)
  for (const type of ['chapa', 'peca', 'peca', 'fio', 'circuito', 'pilha'])
    base.estoque.push(identify(s, { id: ++s.serial, type, born: s.t }))
  object(s, 'painel_solar', 162, 225)
  object(s, 'pilha', 175, 168)
  object(s, 'circuito', 155, 145)
  object(s, 'fio', 113, 120)
  object(s, 'sucata', 173, 182, false, 5).name = 'Suporte do módulo de pouso'
}

function povoar(s, tx, ty) {
  const seed = Math.floor(draw(s, 'regiao', tx, ty) * 2 ** 32)
  const sorteio = (i) => noise(i, ty, seed)
  const hub = Math.round(tx / 3) * 3
  if (ty % 3 === 0 && Math.max(Math.abs(hub), Math.abs(ty)) >= 6 && draw(s, 'abrigo', hub, ty) < 0.55) {
    if (hub === tx) object(s, 'conteiner', tx * TILE + TILE / 2, ty * TILE + TILE / 2)
    return
  }
  const region = tx + ',' + ty
  if (candidate(s, tx, ty)) {
    const design = s.root.designs?.[region] ?? blueprint(s, tx, ty)
    const points = design.nodes.map((_, i) => ({
      x: tx * TILE + 20 + i % 3 * 24, y: ty * TILE + 30 + Math.floor(i / 3) * 28,
    }))
    if (points.every((p) => cabeNoSolo(s, { ...p, type: 'maquina', radius: 10 }))) install(s, design, points)
    if (s.root.designs) delete s.root.designs[region]
  }
  const raro = deposit(s, tx, ty)
  const densidade = geology(s, tx, ty).industry
  const plano = raro ? [raro] : []
  if (sorteio(2) < densidade * 0.8) plano.push('ruina')
  const fixos = plano.length
  const locais = []
  const fluxo = draw(s, 'fluxo', tx, ty)
  const quantidade = Math.floor(densidade * 5 + sorteio(5) * 2 + 19 * fluxo ** 5 * densidade)
  for (let i = 0; i < quantidade; i++)
    plano.push(partAt(s, tx, ty, i).type)
  for (let i = 0; i < plano.length; i++) {
    const type = plano[i]
    // A dispersão diminui em bolsões de baixa energia. Deposições sucessivas
    // podem ficar próximas de uma peça anterior ou permanecer isoladas.
    const agrupar = locais.length && sorteio(1170 + i) < fluxo * densidade ** 0.25
    const origem = agrupar && locais[Math.floor(sorteio(1190 + i) ** 2 * locais.length)]
    for (let tentativa = 0; tentativa < 7; tentativa++) {
      const k = 20 + 14 * i + tentativa * 2
      const x = origem ? origem.x + Math.round(21 * (sorteio(k) - 0.5)) : tx * TILE + 5 + Math.floor((TILE - 10) * sorteio(k))
      const y = origem ? origem.y + Math.round(21 * (sorteio(k + 1) - 0.5)) : ty * TILE + 5 + Math.floor((TILE - 10) * sorteio(k + 1))
      const o = caracterizar(s, { type, x, y }, true)
      const r = radius(o)
      if (Math.min(x - tx * TILE, y - ty * TILE, (tx + 1) * TILE - x, (ty + 1) * TILE - y) < r + 2) continue
      if (dist(o, { x: 160, y: 171 }) < 22 + r || !cabeNoSolo(s, o, origem ? 0.05 : 3)) continue
      const item = object(s, type, x, y, true, i >= fixos ? partAt(s, tx, ty, i - fixos).variant : undefined)
      if (item.especie) {
        const niche = geology(s, tx, ty)
        item.ecotype = { growth: 0.7 + 0.6 * niche.basin, water: 0.75 + 0.5 * niche.basalt }
      }
      if (i >= fixos) locais.push(item)
      break
    }
  }
  compact(s, locais)
}

export function expand(s, inicial = false, emit, origin = s.body) {
  s.root?.preload?.(origin)
  const primeiro = s.items.length
  const lista = [], cx = Math.floor(origin.x / TILE), cy = Math.floor(origin.y / TILE)
  const alcance = 2
  for (let ty = cy - alcance; ty <= cy + alcance; ty++)
    for (let tx = cx - alcance; tx <= cx + alcance; tx++) {
      const chave = tile((tx + 0.5) * TILE, (ty + 0.5) * TILE)
      if (s.tiles[chave] || s.loadTile?.(chave)) continue
      lista.push(chave)
      s.tiles[chave] = true
    }
  if (!lista.length) return lista
  if (s.root.exoplanet === 1) {
    if (inicial) pouso(s)
  } else {
    if (inicial) for (const [tipo, x, y, variante] of patio) {
      const o = object(s, tipo, x, y, true)
      if (variante != null) o.variante = variante
    }
    for (const chave of lista) povoar(s, ...chave.split(',').map(Number))
  }
  prepareGround(s, lista)
  const objetos = s.items.slice(primeiro).map(exterior)
  emit?.('expansao', { regioes: lista, objetos })
  return lista
}
