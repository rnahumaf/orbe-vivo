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

// Insetos podem visitar folhas e brotos. Aves e roedores procuram frutos.
// O ponto de parada fica a uma pequena distância do alimento.
function forage(s, a) {
  let best = 40,
    target
  for (const o of s.items) {
    if (o.type !== 'fruto' && !(a.family === 'inseto' && (o.type === 'erva' || o.type === 'broto'))) continue
    if (o.rot || Math.abs(o.x - a.x) >= best || Math.abs(o.y - a.y) >= best) continue
    const d = dist(a, o)
    if (d < best && visible(s, a, o.x, o.y)) {
      best = d
      target = o
    }
  }
  return target
}

function tryMove(s, a, vx, vy, elapsed, flying) {
  const p = { x: a.x + vx * elapsed, y: a.y + vy * elapsed }
  if (!s.tiles[tile(p.x, p.y)]) return false
  if (!flying && blocked(s, p) && !(a.family === 'anfibio' && ground(p.x, p.y, s.seed, s.level) === 'rio'))
    return false
  Object.assign(a, p, { vx, vy })
  return true
}

export function moveAnimals(s, dt) {
  const alert = s.plan?.kind === 'rolar' ? 24 : 15
  const elapsed = Math.min(dt, 0.2)
  for (const a of s.fauna) {
    const k = a.family,
      flying = k === 'ave' || k === 'inseto'
    const flee = k !== 'inseto' && dist(s.body, a) < alert && visible(s, a, s.body.x, s.body.y)
    // Uma aproximação interrompe o repouso sem reiniciar a fuga a cada passo.
    if (s.t >= a.next || (flee && !a.fleeing)) {
      const n = ++a.step
      const r = noise(a.id, n, s.seed + 85)
      a.fleeing = flee
      const food = !flee && r > 0.5 && (flying || k === 'roedor') && forage(s, a)
      let angle = flee
        ? Math.atan2(a.y - s.body.y, a.x - s.body.x)
        : food
          ? Math.atan2(food.y - a.y, food.x - a.x)
          : noise(n, a.id, s.seed + 31) * Math.PI * 2
      if (!flee && k === 'anfibio' && Math.abs(a.y - stream(a.x, s.seed)) > s.level + 6)
        angle = (Math.sign(stream(a.x, s.seed) - a.y) * Math.PI) / 2
      const reach = food ? dist(a, food) - (k === 'inseto' ? 2 : 5) : Infinity
      const rest = !flee && (r < (k === 'inseto' ? 0.1 : 0.38) || reach <= 0.5)
      const speed = rest ? 0 : speeds[k] * (flee ? 1.4 : 1)
      a.vx = Math.cos(angle) * speed
      a.vy = Math.sin(angle) * speed
      const walk = k === 'anfibio' || k === 'inseto' ? 0.55 : 1 + r * 1.8
      a.next = s.t + (rest ? 2 + r * 6 : Math.min(walk, reach / speed))
    }
    if (!a.vx && !a.vy) continue
    if (tryMove(s, a, a.vx, a.vy, elapsed, flying)) continue
    // Na fuga, tente passar de lado antes de parar contra uma barreira.
    if (flee && tryMove(s, a, -a.vy, a.vx, elapsed, flying)) continue
    if (flee && tryMove(s, a, a.vy, -a.vx, elapsed, flying)) continue
    a.vx = a.vy = 0
    a.next = s.t + 0.3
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
