import { local } from '../public/planet.js'

// Interseção dos retângulos úteis, em coordenadas da peça de cima.
// Uma aresta sem área não transmite carga.
export function patch(part, base, shape) {
  const a = shape(part), b = shape(base), p = local(part, base)
  const dx = p.x - part.x, dy = p.y - part.y
  const left = Math.max(-a.rx, dx - b.rx), right = Math.min(a.rx, dx + b.rx)
  const bottom = Math.max(-a.ry, dy - b.ry), top = Math.min(a.ry, dy + b.ry)
  if (left >= right || bottom >= top) return
  return { base, dx, dy, left, right, bottom, top, area: (right - left) * (top - bottom) }
}

const cross = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
function chain(points) {
  const half = []
  for (const p of points) {
    while (half.length > 1 && cross(half.at(-2), half.at(-1), p) <= 0) half.pop()
    half.push(p)
  }
  half.pop()
  return half
}

// As reações são não negativas e conservam força e os dois momentos.
// No centro, a carga se reparte por área. Rumo à borda, uma fração
// crescente se transfere aos dois vértices da aresta que recebe a carga.
export function reactions(contacts, center) {
  const points = [], origin = { x: 0, y: 0 }
  const area = contacts.reduce((sum, c) => sum + c.area, 0)
  const shares = contacts.map((c) => {
    const fraction = c.area / area
    const mx = fraction * (c.left + c.right) / 2, my = fraction * (c.bottom + c.top) / 2
    origin.x += mx
    origin.y += my
    const share = { contact: c, fraction, mx, my }
    for (const x of [c.left, c.right]) for (const y of [c.bottom, c.top]) points.push({ x, y, share })
    return share
  })
  points.sort((a, b) => a.x - b.x || a.y - b.y)
  const hull = chain(points).concat(chain(points.reverse()))
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length]
    const u = cross(origin, center, b), v = cross(origin, a, center)
    if (u < -1e-10 || v < -1e-10) continue
    const weight = cross(a, b, center)
    if (weight < -1e-10) return
    const total = Math.max(0, weight) + Math.max(0, u) + Math.max(0, v)
    if (!total) continue
    const k = Math.max(0, weight) / total
    for (const share of shares) {
      share.fraction *= k
      share.mx *= k
      share.my *= k
    }
    for (const [p, n] of [[a, u], [b, v]]) {
      const fraction = Math.max(0, n) / total
      p.share.fraction += fraction
      p.share.mx += fraction * p.x
      p.share.my += fraction * p.y
    }
    return shares
  }
}
