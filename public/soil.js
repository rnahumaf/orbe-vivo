import { cell, noise, tile, TILE } from './land.js'

export const spacing = 8
export const side = TILE / spacing
export const threshold = 500
const tipos = ['areia', 'crosta', 'cascalho']

// A textura atravessa as bordas das regiões, inclusive em coordenadas negativas.
export function texture(seed, x, y) {
  const u = x / 52, v = y / 52, i = Math.floor(u), j = Math.floor(v)
  const faixa = (b) => noise(i, b, seed + 531) * (1 - u + i) + noise(i + 1, b, seed + 531) * (u - i)
  const n = faixa(j) * (1 - v + j) + faixa(j + 1) * (v - j)
  return n < 0.44 ? 0 : n < 0.65 ? 1 : 2
}
export const soloBase = (seed, x, y) => tipos[texture(seed, x, y)]
export function indexAt(x, y) {
  return (Math.floor(y / spacing) - Math.floor(y / TILE) * side) * side +
    Math.floor(x / spacing) - Math.floor(x / TILE) * side
}
export function moisture(s, x, y) {
  return (s.moisture?.[tile(x, y)]?.[indexAt(x, y)] ?? 0) / 10000
}
export function coverAt(s, key) {
  return s.soil?.[key] ?? (s.wear?.[key] >= threshold ? 'trilha' : undefined)
}
export function terrain(s, x, y) {
  return coverAt(s, cell(x, y)) ?? soloBase(s.seed, x, y)
}
export function centro(chave) {
  const [x, y] = chave.split(',').map(Number)
  return { x: x * spacing + 4, y: y * spacing + 4 }
}
