import { buried, dist, itemVolumeL, portable, radius, vivo } from '../public/land.js'

// Somente peças físicas em repouso podem integrar uma pilha. A representação
// compacta não entra nos sorteios de objetos. As peças conservam sua identidade.
function eligible(o) {
  return portable(o) && !vivo(o) && !o.sorted && !o.tow && !o.links && !o.anchored && !buried(o) && o.vz == null
}
function measure(pile) {
  const liters = pile.members.reduce((sum, item) => sum + itemVolumeL(item), 0)
  pile.camadas = pile.members.length
  pile.radius = Math.min(pile.radius, 4 * Math.sqrt(pile.camadas))
  pile.height = Math.min(pile.radius * 0.31, Math.sqrt(liters * 1.15))
}
export function compact(s, objects = s.items) {
  const loose = objects.filter(eligible)
  const grouped = new Set()
  const piles = []
  for (const center of loose) {
    if (grouped.has(center)) continue
    const members = loose.filter((o) => !grouped.has(o) && dist(center, o) <= 14)
    if (members.length < 4) continue
    const mean = (prop) => Math.round(members.reduce((n, o) => n + o[prop], 0) / members.length)
    const q = { x: mean('x'), y: mean('y') }
    const spread = Math.max(...members.map((o) => dist(o, q) + radius(o)))
    const r = Math.max(5, Math.min(spread, 4 * Math.sqrt(members.length)))
    if (s.items.some((o) => !members.includes(o) && !grouped.has(o) && dist(o, q) < r + radius(o))) continue
    const pile = { id: ++s.serial, type: 'monte', ...q, born: s.t, radius: r, camadas: members.length, members }
    measure(pile)
    for (const o of members) grouped.add(o)
    piles.push(pile)
    s.items.push(pile)
  }
  if (piles.length) {
    s.items = s.items.filter((o) => !grouped.has(o))
    s.root.revision = (s.root.revision ?? 0) + 1
  }
  return piles
}

export const exterior = ({ members, mechanical, cargo, ...visible }) => visible
export const layer = (o, depth = o.camadas) => o.members?.[depth - 1]
export function uncover(s, pile, position) {
  const part = pile.members.pop()
  s.root.revision = (s.root.revision ?? 0) + 1
  pile.camadas = pile.members.length
  if (!pile.camadas) s.items.splice(s.items.indexOf(pile), 1)
  else measure(pile)
  Object.assign(part, position, { sorted: true })
  s.items.push(part)
  return part
}
