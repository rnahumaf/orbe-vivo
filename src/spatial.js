import { tile, TILE } from '../public/land.js'
import { side } from '../public/soil.js'

// Reserve uma região além da janela de objetos para as costuras do relevo.
// As células já estão no endereço canônico da face em que foram gravadas.
const surfaces = new WeakMap()
const fields = ['soil', 'wear', 'tracks', 'drift']
export function localSurface(s) {
  const root = s.root
  const tiles = {}, moisture = {}
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const key = tile(s.body.x + i * TILE, s.body.y + j * TILE)
    if (!root.tiles[key]) continue
    tiles[key] = true
    moisture[key] = root.moisture[key]
  }
  if (Object.keys(tiles).length === Object.keys(root.tiles).length)
    return { tiles, moisture, soil: s.soil, wear: s.wear, tracks: s.tracks, drift: s.drift }

  // Compartilhe a indexação entre os clientes do mesmo passo. Só as
  // células próximas entram na comparação do cursor de cada jogador.
  const tag = [s.t, s.serial, root.revision, root.surfaceRevision, root.waterAt].join('/')
  let index = surfaces.get(root)
  if (index?.tag !== tag || index.items !== root.items) {
    const buckets = new Map()
    for (const field of fields) {
      for (const key of Object.keys(root[field])) {
        const comma = key.indexOf(',')
        const region = Math.floor(key.slice(0, comma) / side) + ',' + Math.floor(key.slice(comma + 1) / side)
        if (!buckets.has(region)) buckets.set(region, {})
        const bucket = buckets.get(region)
        ;(bucket[field] ??= {})[key] = root[field][key]
      }
    }
    index = { tag, items: root.items, buckets }
    surfaces.set(root, index)
  }
  const result = { tiles, moisture, soil: {}, wear: {}, tracks: {}, drift: {} }
  for (const key of Object.keys(tiles)) {
    const bucket = index.buckets.get(key)
    if (bucket) for (const field of fields) Object.assign(result[field], bucket[field])
  }
  return result
}

// As regiões ativas de orbes distantes não participam das consultas locais.
// A janela inclui a margem dos maiores obstáculos e dobra nas faces vizinhas.
const indices = new WeakMap()
export function around(s, center = s.body) {
  const root = s.root ?? s
  if (s.items.length < 90) return s.items
  const tag = [s.t, root.revision, s.serial, s.items.length].join('/')
  let index = indices.get(root)
  if (index?.tag !== tag || index.items !== s.items) {
    const buckets = new Map()
    for (const o of s.items) {
      const id = tile(o.x, o.y)
      if (!buckets.has(id)) buckets.set(id, [])
      buckets.get(id).push(o)
    }
    index = { tag, items: s.items, buckets, windows: new Map() }
    indices.set(root, index)
  }
  const id = tile(center.x, center.y)
  if (index.windows.has(id)) return index.windows.get(id)
  const result = []
  const visited = new Set()
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const key = tile(center.x + i * TILE, center.y + j * TILE)
    if (visited.has(key)) continue
    visited.add(key)
    const bucket = index.buckets.get(key)
    if (bucket) result.push(...bucket)
  }
  index.windows.set(id, result)
  return result
}
