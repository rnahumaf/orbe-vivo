// Projeção equiangular do cubo na esfera. Cada face tem seu próprio quadrado
// no atlas. A folga entre quadrados permite dobrar um passo além da borda.
export const SIDE = 96 * 2 ** 20
export const RADIUS = 2 * SIDE / Math.PI
const half = SIDE / 2
const stride = SIDE * 2
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const add = (a, b, n = 1) => a.map((v, i) => v + n * b[i])
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]
const unit = (v) => v.map((x) => x / Math.hypot(...v))
const faces = [
  [[1, 0, 0], [0, 1, 0]], [[0, 1, 0], [-1, 0, 0]],
  [[-1, 0, 0], [0, -1, 0]], [[0, -1, 0], [1, 0, 0]],
  [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]],
].map(([n, u], i) => ({ n, u, v: cross(n, u), x: i * stride }))
export const face = (p) => faces[Math.round(p.x / stride)] ?? faces[0]
const dominant = (v) => faces.reduce((a, b) => dot(v, a.n) >= dot(v, b.n) ? a : b)

// Desdobre a faixa vizinha para medir contatos e consultar as mesmas células
// pelos dois lados de uma aresta. Não há duplicação de recursos nas emendas.
export function fold(x, y) {
  let f = face({ x })
  for (let i = 0; i < 2; i++) {
    const dx = x - f.x
    if (dx >= -half && dx < half && y >= -half && y < half) break
    const horizontal = Math.abs(dx) >= Math.abs(y)
    const q = horizontal ? dx : y
    const g = faces.find((b) => dot(b.n, horizontal ? f.u : f.v) === Math.sign(q))
    const a = horizontal ? f.v : f.u
    const v = add(f.n.map((k) => k * (SIDE - Math.abs(q))), a, horizontal ? y : dx)
    x = g.x + dot(v, g.u)
    y = dot(v, g.v)
    f = g
  }
  return { x, y }
}
export function local(origin, p) {
  const f = face(origin), g = face(p)
  if (f === g || dot(f.n, g.n)) return p
  const v = add(g.u.map((k) => k * (p.x - g.x)), g.v, p.y)
  const along = add(v, g.n, SIDE - dot(v, f.n))
  return { x: f.x + dot(along, f.u), y: dot(along, f.v) }
}
function basis(p) {
  const f = face(p)
  const n = unit(add(add(f.n, f.u, Math.tan((p.x - f.x) / RADIUS)), f.v, Math.tan(p.y / RADIUS)))
  const v = unit(cross(n, f.u))
  return { n, v, u: cross(v, n) }
}
export function coordinates(p) {
  const { n } = basis(p)
  return { latitude: -Math.asin(n[2]) * 180 / Math.PI, longitude: Math.atan2(n[1], n[0]) * 180 / Math.PI }
}
export function distanceOnSphere(a, b) {
  const u = basis(a).n, v = basis(b).n
  return RADIUS * Math.atan2(Math.hypot(...cross(u, v)), dot(u, v))
}
export function bearing(p, target) {
  const { u, v } = basis(p), n = basis(target).n
  return Math.atan2(dot(v, n), dot(u, n))
}

// Arco de círculo máximo e transporte paralelo da orientação. Ângulo local
// em radianos, do eixo x para y. As rodas usam a distância na superfície.
export function travel(p, angle, length) {
  if (!length) return { x: p.x, y: p.y, angle }
  const { n, u, v } = basis(p)
  const t = add(u.map((k) => k * Math.cos(angle)), v, Math.sin(angle))
  const a = length / RADIUS
  const next = add(n.map((k) => k * Math.cos(a)), t, Math.sin(a))
  const f = dominant(next)
  const component = (e) => Math.atan2(dot(next, e), dot(next, f.n)) * RADIUS
  const q = { x: f.x + component(f.u), y: component(f.v) }
  const axes = basis(q)
  const tangent = add(t.map((k) => k * Math.cos(a)), n, -Math.sin(a))
  return { ...q, angle: Math.atan2(dot(tangent, axes.v), dot(tangent, axes.u)) }
}
