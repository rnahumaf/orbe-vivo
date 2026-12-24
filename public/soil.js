import { cell, ground, noise, stream, tile, TILE } from './land.js'

export const spacing = 8
export const side = TILE / spacing
export const threshold = 500
const names = ['arenoso', 'franco', 'argiloso']

// As manchas de solo atravessam as bordas das regiões geradas.
export function texture(seed, x, y) {
  if (Math.abs(y - stream(x, seed)) < 22) return 0
  const u = x / 52,
    v = y / 52,
    i = Math.floor(u),
    j = Math.floor(v)
  const band = (b) => noise(i, b, seed + 531) * (1 - u + i) + noise(i + 1, b, seed + 531) * (u - i)
  const n = band(j) * (1 - v + j) + band(j + 1) * (v - j)
  return n < 0.39 ? 0 : n < 0.61 ? 1 : 2
}
export function soilName(s, x, y) {
  return names[texture(s.seed, Math.floor(x / spacing) * spacing + 4, Math.floor(y / spacing) * spacing + 4)]
}
export function indexAt(x, y) {
  return (
    (Math.floor(y / spacing) - Math.floor(y / TILE) * side) * side +
    Math.floor(x / spacing) -
    Math.floor(x / TILE) * side
  )
}
export function moisture(s, x, y) {
  return (s.moisture?.[tile(x, y)]?.[indexAt(x, y)] ?? 3000) / 10000
}
export function coverAt(s, key) {
  return s.soil?.[key] ?? (s.wear?.[key] >= threshold ? 'trilha' : undefined)
}
export function muddy(kind, water) {
  return water >= 0.66 && (kind === 'terra' || kind === 'trilha' || kind === 'caminho')
}
export function canalFlow(s) {
  const soil = s.soil
  if (!soil) return new Set()
  const canals = new Set()
  for (const [k, v] of Object.entries(soil)) if (v === 'canal') canals.add(k)
  if (!canals.size) return canals
  const flooded = new Set()
  const queue = []
  const touchesRiver = (cx, cy) => {
    const x = cx * spacing + 4,
      y = cy * spacing + 4
    if (Math.abs(y - stream(x, s.seed)) <= s.level + spacing) return true
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = (cx + dx) * spacing + 4,
          ny = (cy + dy) * spacing + 4
        if (ground(nx, ny, s.seed, s.level) === 'rio') return true
      }
    return false
  }
  for (const key of canals) {
    const [cx, cy] = key.split(',').map(Number)
    if (touchesRiver(cx, cy)) {
      flooded.add(key)
      queue.push([cx, cy])
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const [cx, cy] = queue[head]
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nk = cx + dx + ',' + (cy + dy)
        if (canals.has(nk) && !flooded.has(nk)) {
          flooded.add(nk)
          queue.push([cx + dx, cy + dy])
        }
      }
  }
  return flooded
}
export function terrain(s, x, y) {
  const base = ground(x, y, s.seed, s.level)
  if (base === 'rio' || base === 'ponte') return base
  const kind = coverAt(s, cell(x, y)) ?? base
  return muddy(kind, moisture(s, x, y)) ? 'barro' : kind
}
