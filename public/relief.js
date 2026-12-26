import { cell, clamp, clearance, noise, relevo } from './land.js'
import { fold } from './planet.js'

// Relevo multiescala. Nós comuns às faces usam a mesma amostra no atlas.
const fade = (n) => n * n * (3 - 2 * n)
function wave(seed, x, y, step) {
  const i = Math.floor(x / step), j = Math.floor(y / step)
  const a = fade(x / step - i), b = fade(y / step - j)
  const sample = (i, j) => {
    const q = fold(i * step, j * step)
    return noise(q.x / step, q.y / step, seed) - 0.5
  }
  const row = (k) => sample(i, k) * (1 - a) + sample(i + 1, k) * a
  return row(j) * (1 - b) + row(j + 1) * b
}
export function natural(s, x, y) {
  // O pátio de desembarque foi terraplenado.
  const mix = fade(clamp((Math.hypot(x - 128, y - 176) - 82) / 88, 0, 1))
  if (!mix) return 0
  return mix * (32 * wave(s.seed + 93, x, y, 256) + 20 * wave(s.seed + 94, x, y, 64) +
    5 * wave(s.seed + 95, x, y, 32))
}
const surfaces = new WeakMap()
export function ground(s) {
  const root = s.root ?? s
  const last = surfaces.get(root)
  if (last?.items === root.items && last.count === root.items.length && last.revision === root.revision && last.seed === s.seed) return last
  const pads = root.items.filter((o) => o.type === 'conteiner').map((o) => ({ ...o, level: natural(s, o.x, o.y) }))
  const piles = new Map()
  for (const o of root.items) {
    if (o.type !== 'monte') continue
    const r = o.radius ?? 20
    for (let x = Math.floor((o.x - r - 1) / 8) * 8; x <= o.x + r + 1; x += 8)
      for (let y = Math.floor((o.y - r - 1) / 8) * 8; y <= o.y + r + 1; y += 8) {
        const key = cell(x, y)
        if (!piles.has(key)) piles.set(key, [])
        piles.get(key).push(o)
      }
  }
  const cache = new Map()
  function staticVertex(x, y) {
    const key = x + ',' + y
    if (cache.has(key)) return cache.get(key)
    let h = natural(s, x, y)
    for (const o of pads) {
      if (Math.abs(o.x - x) > 90 || Math.abs(o.y - y) > 65) continue
      h = o.level + (h - o.level) * fade(clamp((clearance({ x, y }, o) - 8) / 28, 0, 1))
    }
    if (cache.size >= 50000) cache.clear()
    cache.set(key, h)
    return h
  }
  const vertex = (x, y) => staticVertex(x, y) + (root.drift?.[cell(x, y)] ?? 0) / 100
  function base(x, y) {
    const i = Math.floor(x / 8) * 8, j = Math.floor(y / 8) * 8
    const u = (x - i) / 8, v = (y - j) / 8
    if (!u && !v) return vertex(i, j)
    return vertex(i, j) * (1 - Math.max(u, v)) + vertex(i + 8, j + 8) * Math.min(u, v) +
      (u > v ? vertex(i + 8, j) * (u - v) : vertex(i, j + 8) * (v - u))
  }
  const result = { items: root.items, count: root.items.length, revision: root.revision, seed: s.seed, base, piles }
  surfaces.set(root, result)
  return result
}

// Por ponto de contato guardamos a profundidade em centésimos de unidade.
// Valores negativos correspondem à terra deslocada para a borda do sulco.
export const stampIndex = (x, y) => (x & 7) + 8 * (y & 7)
export const imprint = (s, x, y) => s.tracks?.[cell(x, y)]?.[stampIndex(x, y)] ?? 0
export function altitude(s, x, y) {
  const h = ground(s).base(x, y)
  if (!s.tracks) return h
  const i = Math.floor(x), j = Math.floor(y)
  const u = x - i, v = y - j
  const depth = imprint(s, i, j) * (1 - Math.max(u, v)) + imprint(s, i + 1, j + 1) * Math.min(u, v) +
    (u > v ? imprint(s, i + 1, j) * (u - v) : imprint(s, i, j + 1) * (v - u))
  return h - depth * 0.01
}
export function heightAt(s, p) {
  const { x, y } = p
  const h = altitude(s, x, y)
  const piles = ground(s).piles.get(cell(x, y))
  if (!piles) return h
  const i = Math.floor(x), j = Math.floor(y)
  const u = x - i, v = y - j
  const rise = (x, y) => relevo(piles, { x, y })
  return h + rise(i, j) * (1 - Math.max(u, v)) + rise(i + 1, j + 1) * Math.min(u, v) +
    (u > v ? rise(i + 1, j) * (u - v) : rise(i, j + 1) * (v - u))
}
export const chassis = Object.freeze({ track: 6.6, wheelbase: 4.5, tire: 1.38, radius: 1.75 })
export function contact(p, along, side) {
  const c = Math.cos(p.angle), a = Math.sin(p.angle)
  return { x: p.x + c * along - a * side, y: p.y + a * along + c * side }
}

// Linha de visada entre a objetiva e a superfície. O amostrador usa a mesma
// diagonal de cada triângulo, inclusive quando há areia ou material amontoado.
export function aboveHorizon(s, p, point, height = 0, sample) {
  if (p.inside) return true
  const dx = point.x - p.x, dy = point.y - p.y
  const length = Math.hypot(dx, dy)
  if (length > 96 || length <= 12) return true
  const eye = (sample ? sample(p.x, p.y) : heightAt(s, p)) + (p.type === 'explorador' ? 3 : 9)
  const end = (point.z ?? (sample ? sample(point.x, point.y) : heightAt(s, point))) + height
  for (let i = 4; i < length - 1; i += 4) {
    const t = i / length
    const x = p.x + t * dx, y = p.y + t * dy
    if ((sample ? sample(x, y) : heightAt(s, { x, y })) > eye + t * (end - eye) + 0.04) return false
  }
  return true
}

// Durante uma aquisição muitos raios atravessam a mesma face. Guarde os
// quatro vértices naturais apenas até o fim da leitura. Onde há marcas ou
// pilhas, consulte os triângulos finos usados pelo contato das rodas.
export function scanSurface(s, origin) {
  const { base, piles } = ground(s)
  const cache = new Map()
  const left = Math.floor(origin.x / 8), top = Math.floor(origin.y / 8)
  return (x, y) => {
    const i = Math.floor(x / 8), j = Math.floor(y / 8)
    const id = (i - left) * 64 + j - top
    let q = cache.get(id)
    const a = 8 * i, b = 8 * j
    if (q === undefined) {
      const key = cell(a, b), tracks = s.tracks
      const fine = piles.has(key) || tracks && (tracks[key] || tracks[cell(a + 8, b)] ||
        tracks[cell(a, b + 8)] || tracks[cell(a + 8, b + 8)])
      q = fine ? null : [base(a,b), base(a+8,b), base(a+8,b+8), base(a,b+8)]
      cache.set(id, q)
    }
    if (!q) return heightAt(s, { x, y })
    const u = (x - a) / 8, v = (y - b) / 8
    return q[0] * (1 - Math.max(u, v)) + q[2] * Math.min(u, v) + (u > v ? q[1] * (u - v) : q[3] * (v - u))
  }
}
