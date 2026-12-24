export const TILE = 96,
  UNIT = 16,
  SIGHT = 66,
  EDGE = 14
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
export const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
export const cell = (x, y) => Math.floor(x / 8) + ',' + Math.floor(y / 8)
export const tile = (x, y) => Math.floor(x / TILE) + ',' + Math.floor(y / TILE)
export const round = (n) => Math.round(n * 100) / 100
export const keyTime = (t) => Math.floor(t / 3600) % 24
export function stamp(seconds) {
  const two = (x) => String(Math.floor(x) % 60).padStart(2, '0')
  return String(keyTime(seconds)).padStart(2, '0') + ':' + two(seconds / 60) + ':' + two(seconds)
}
export function noise(x, y, seed = 0) {
  let n = Math.imul(x + seed, 374761393) + Math.imul(y - seed, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
export const stream = (x, seed) => 117 + 9 * Math.sin(x / 34 + (seed % 5)) + 4 * Math.cos(x / 13)
export const bridge = (x) => Math.abs(x - 226) < 11
export function ground(x, y, seed, level) {
  if (Math.abs(y - stream(x, seed)) < level + 3) {
    if (bridge(x)) return 'ponte'
    return Math.abs(y - stream(x, seed)) < level ? 'rio' : 'areia'
  }
  return 'grama'
}
export const label = {
  fruto: 'Fruto',
  arvore: 'Árvore',
  pedra: 'Pedra',
  broto: 'Broto',
  erva: 'Erva',
  tronco: 'Tronco',
  farmacia: 'Farmácia',
  loja: 'Loja',
  casa: 'Casa',
  predio: 'Sobrado',
  banco: 'Banco',
  poste: 'Poste',
  fonte: 'Chafariz',
  remedio: 'Remédio',
  placa: 'Placa',
  muda: 'Muda',
  material: 'Material',
  abrigo: 'Abrigo',
  mureta: 'Mureta',
}
export const description = {
  fruto: 'Forma arredondada vermelha',
  arvore: 'Copa verde sobre um tronco',
  pedra: 'Volume cinzento',
  broto: 'Haste fina com duas folhas',
  erva: 'Folhas de aroma intenso',
  tronco: 'Cilindro de madeira',
  farmacia: 'Construção com cruz e dispensador automático',
  loja: 'Comércio de esquina com cobertura listrada',
  casa: 'Construção residencial com telhado de barro',
  predio: 'Edifício urbano de dois pavimentos',
  banco: 'Assento de madeira e ferro na calçada',
  poste: 'Coluna metálica de iluminação urbana',
  fonte: 'Tanque circular de pedra com água',
  remedio: 'Frasco com bula',
  placa: 'Tábua com seta',
  muda: 'Folhas pequenas',
  material: 'Peça solta',
  abrigo: 'Cobertura baixa',
  mureta: 'Barreira baixa',
}
export const fixed = (o) =>
  ['arvore', 'loja', 'farmacia', 'casa', 'predio', 'banco', 'poste', 'fonte', 'placa', 'abrigo', 'mureta'].includes(
    o.type,
  )
export const solid = (o) => fixed(o) || o.type === 'pedra' || o.type === 'tronco'
export const portable = (o) =>
  !fixed(o) && !(o.type === 'pedra' && o.size >= 8) && (o.traits?.portable ?? true)
export const builds = (o) =>
  portable(o) ? (o.traits ? o.traits.build : { pedra: 'mureta', tronco: 'abrigo' }[o.type]) : undefined
export const radius = (o) =>
  o.radius ??
  (['farmacia', 'loja', 'casa', 'predio'].includes(o.type)
    ? 17
    : o.type === 'fonte'
      ? 11
      : o.type === 'poste'
        ? 3
        : o.type === 'banco'
          ? 7
          : o.type === 'pedra'
            ? (o.size ?? 6)
            : o.type === 'arvore'
              ? ([4, 5, 6][o.stage] ?? 6)
              : solid(o)
                ? 6
                : 3)
export function blocked(world, p) {
  if (!world.tiles[tile(p.x, p.y)]) return 'limite'
  if (ground(p.x, p.y, world.seed, world.level) === 'rio') return 'água profunda'
  const obstacle = world.items.find((o) => solid(o) && dist(o, p) < radius(o) + 5)
  return obstacle ? 'contato com superfície firme' : null
}
export function visible(w, p, x, y) {
  if (Math.hypot(x - p.x, y - p.y) > SIGHT || !w.tiles[tile(x, y)]) return false
  const dx = x - p.x,
    dy = y - p.y,
    dd = dx * dx + dy * dy
  if (dd < 100) return true
  return !(w.occluders ?? w.items).some((o) => {
    if (!solid(o)) return false
    const k = ((o.x - p.x) * dx + (o.y - p.y) * dy) / dd
    return (
      k > 0 &&
      k < 1 &&
      (1 - k) * (1 - k) * dd > radius(o) ** 2 &&
      (p.x + dx * k - o.x) ** 2 + (p.y + dy * k - o.y) ** 2 < radius(o) ** 2
    )
  })
}
export const position = (p) => ({ x: round(p.x), y: round(p.y) })
