import { cell, dist, ground, noise, visible, blocked, position } from '../public/land.js'
import { fruit } from '../public/nature.js'
import { bearings, direction, offset } from './navigation.js'

export function workSite(s, directionKey, reach) {
  const point = position(offset(s.body, direction(directionKey), reach))
  if (
    !visible(s, s.body, point.x, point.y) ||
    blocked(s, point) ||
    ground(point.x, point.y, s.seed, s.level) === 'ponte'
  )
    return null
  return point
}

// O depósito ocupa uma célula fixa. Cobrir a escavação com um
// caminho não recompõe seu conteúdo.
function deposit(s, p) {
  const key = cell(p.x, p.y)
  if (s.dug[key] || s.soil[key] === 'terra') return null
  const [x, y] = key.split(',').map(Number)
  const n = noise(x, y, s.seed + 610)
  if (n >= 0.11) return null
  return n < 0.055
    ? {
        form: 'lâmina de ardósia',
        material: 'ardósia',
        grams: 520,
        strength: 76,
        portable: true,
        build: 'mureta',
      }
    : {
        form: 'feixe de raízes flexíveis',
        material: 'fibra',
        grams: 270,
        strength: 44,
        portable: true,
        build: 'abrigo',
      }
}
export function hollowGround(s) {
  return bearings.filter((key) => {
    const site = workSite(s, key, 9)
    return site && deposit(s, site)
  })
}
export function uncover(s, point) {
  const traits = deposit(s, point)
  s.dug[cell(point.x, point.y)] = true
  return traits
}
export function fertile(s, site) {
  return site && s.soil[cell(site.x, site.y)] === 'terra' && s.items.every((o) => dist(o, site) >= 10)
}
export function irrigated(s, point, flooded) {
  if (!flooded?.size) return false
  const [cx, cy] = cell(point.x, point.y).split(',').map(Number)
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) if (flooded.has(cx + dx + ',' + (cy + dy))) return true
  return false
}
export function plantingSites(s) {
  return bearings.filter((key) => fertile(s, workSite(s, key, 9)))
}
export const viableSeed = (o) => o?.type === 'fruto' && !o.rot
// A encomenda muda uma vez por dia. O valor só é anunciado no próprio balcão.
export function order(shop, clock) {
  return (shop.id + Math.floor(clock / 86400)) % fruit.length
}
export function price(o, shop, clock) {
  if (shop?.type !== 'loja') return 0
  if (viableSeed(o)) return o.species === order(shop, clock) ? 5 : 2
  return o.type === 'material' ? 3 : 0
}

// Mesmo estímulo no relato e no gatilho. A faixa entre entrada e saída
// impede que um passo curto na borda da percepção gere um novo despertar.
function nearestScent(s) {
  let best = Infinity,
    smell = 'vegetação',
    source
  for (const o of s.items) {
    if (o.type !== 'fruto') continue
    const label = o.rot ? 'Cheiro azedo' : 'Cheiro ' + fruit[o.species].scent
    const d = dist(s.body, o) - (label === s.plan?.scent ? 5 : 0)
    if (d >= 20 || d >= best || !visible(s, s.body, o.x, o.y)) continue
    best = d
    smell = label
    source = o
  }
  return { smell, source }
}

export const scent = (s) => nearestScent(s).smell

export function smellChange(s, note) {
  const { smell: odor, source } = nearestScent(s)
  const old = s.plan.scent
  s.plan.scent = odor
  if (old === odor || typeof old !== 'string') return false
  note(odor)
  s.aromas[old] = s.t
  const last = s.aromas[odor]
  s.aromas[odor] = s.t
  // O cheiro anunciado pelo próprio alvo já foi apresentado ao Jev.
  if (source && s.lastAction?.alvo === 'v' + source.id && !source.rot) return false
  return odor !== 'vegetação' && (last === undefined || s.t - last >= 60)
}
