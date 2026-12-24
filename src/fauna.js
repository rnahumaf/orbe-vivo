import { blocked, dist, ground, noise, stream, TILE, tile, visible } from '../public/land.js'
import { animals } from '../public/nature.js'

const kinds = Object.keys(animals)
const speeds = { inseto: 6, ave: 11, roedor: 5, anfibio: 4, reptil: 2.5 }
function spawn(s, family, x, y) {
  if (!s.tiles[tile(x, y)] || s.fauna.length >= 140) return
  s.fauna.push({ id: ++s.animalSerial, family, x, y, next: 0, step: 0, vx: 0, vy: 0 })
}
export function populate(s, regions, first = false) {
  if (first) {
    spawn(s, 'inseto', s.body.x - 22, s.body.y - 9)
    spawn(s, 'ave', s.body.x + 29, s.body.y - 27)
    spawn(s, 'roedor', s.body.x - 35, s.body.y + 21)
    spawn(s, 'anfibio', 139, stream(139, s.seed) + s.level + 1)
    spawn(s, 'reptil', s.body.x + 38, s.body.y + 21)
  }
  for (const region of regions) {
    const [a, b] = region.split(',').map(Number)
    const x = (a + noise(a, b, s.seed + 72)) * TILE
    let y = (b + noise(b, a, s.seed + 13)) * TILE
    const family = kinds[Math.floor(noise(a, b, s.seed + 8) * kinds.length)]
    if (family === 'anfibio') {
      y = stream(x, s.seed) + s.level - 1
      if (tile(x, y) !== region) continue
    }
    if (family !== 'ave' && family !== 'inseto' && family !== 'anfibio' && blocked(s, { x, y })) continue
    spawn(s, family, x, y)
  }
}
export function moveAnimals(s, dt) {
  for (const a of s.fauna) {
    const k = a.family,
      flying = k === 'ave' || k === 'inseto'
    if (s.t >= a.next) {
      const n = ++a.step
      const r = noise(a.id, n, s.seed + 85)
      const flee = dist(s.body, a) < 15 && k !== 'inseto'
      let angle = flee
        ? Math.atan2(a.y - s.body.y, a.x - s.body.x)
        : noise(n, a.id, s.seed + 31) * Math.PI * 2
      if (k === 'anfibio' && Math.abs(a.y - stream(a.x, s.seed)) > s.level + 6)
        angle = (Math.sign(stream(a.x, s.seed) - a.y) * Math.PI) / 2
      const speed = !flee && r < (k === 'inseto' ? 0.1 : 0.38) ? 0 : speeds[k] * (flee ? 1.4 : 1)
      a.vx = Math.cos(angle) * speed
      a.vy = Math.sin(angle) * speed
      a.next = s.t + (speed === 0 ? 2 + r * 6 : k === 'anfibio' || k === 'inseto' ? 0.55 : 1 + r * 1.8)
    }
    if (!a.vx && !a.vy) continue
    const next = { x: a.x + a.vx * Math.min(dt, 0.2), y: a.y + a.vy * Math.min(dt, 0.2) }
    if (
      !s.tiles[tile(next.x, next.y)] ||
      (!flying && blocked(s, next) && !(k === 'anfibio' && ground(next.x, next.y, s.seed, s.level) === 'rio'))
    ) {
      a.next = s.t
      continue
    }
    Object.assign(a, next)
  }
}
export function perceivedAnimals(s) {
  return s.fauna
    .filter((a) => visible(s, s.body, a.x, a.y))
    .map((a) => ({
      sinal: 'a' + a.id,
      aspecto: animals[a.family],
      distanciaM: +(dist(s.body, a) / 16).toFixed(2),
      direitaM: +((a.x - s.body.x) / 16).toFixed(2),
      baixoM: +((a.y - s.body.y) / 16).toFixed(2),
      movimento: !!(a.vx || a.vy),
    }))
}
