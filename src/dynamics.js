import { face, fold, RADIUS } from '../public/planet.js'
import { UNIT } from '../public/land.js'
import { geoDraw } from './geokey.js'

const worlds = new WeakMap()
const fixed = (n) => Math.round(n * 1e9) / 1e9
const output = (n) => Math.round(n * 1e6) / 1e6
const intensity = (n) => output(0.5 + 0.5 * Math.tanh(n / 2))

// Uma trajetória por mundo, nunca por amostra. Passos fixos de Euler no
// sistema de Lorenz. Descartamos o início antes de ler os coeficientes.
function lorenz(draw) {
  let x = 2 * draw(0) - 1, y = 2 * draw(1) - 1, z = 20 + draw(2)
  function advance(steps = 80) {
    for (let i = 0; i < steps; i++) {
      const dx = 10 * (y - x), dy = x * (28 - z) - y, dz = x * y - 8 * z / 3
      x = fixed(x + 0.005 * dx)
      y = fixed(y + 0.005 * dy)
      z = fixed(z + 0.005 * dz)
    }
    return [Math.tanh(x / 9), Math.tanh((z - 24) / 9)]
  }
  advance(1200)
  return advance
}

// Experimento com três massas iguais no plano. A suavização evita
// singularidades nos encontros. O integrador atualiza velocidades antes
// das posições e só fornece coeficientes, sem simular órbitas em jogo.
function gravity(draw) {
  const bodies = [0, 1, 2].map((i) => {
    const a = i * 2 * Math.PI / 3 + 0.5 * draw(i), speed = 0.25 + 0.45 * draw(i + 3)
    const x = Math.cos(a), y = Math.sin(a)
    return { x, y, vx: -y * speed, vy: x * speed }
  })
  return () => {
    for (let step = 0; step < 70; step++) {
      for (const a of bodies) for (const b of bodies) {
        if (a === b) continue
        const x = b.x - a.x, y = b.y - a.y, r2 = x * x + y * y + 0.04
        const k = 0.01 / (r2 * Math.sqrt(r2))
        a.vx = fixed(a.vx + x * k)
        a.vy = fixed(a.vy + y * k)
      }
      for (const a of bodies) {
        a.x = fixed(a.x + 0.01 * a.vx)
        a.y = fixed(a.y + 0.01 * a.vy)
      }
    }
    const [a, b] = bodies
    return [Math.tanh(a.x - b.x), Math.tanh(a.y - b.y)]
  }
}

function spectrum(root, mode) {
  let cache = worlds.get(root)
  if (cache?.key !== root.worldKey) {
    cache = { key: root.worldKey, modes: new Map() }
    worlds.set(root, cache)
  }
  if (cache.modes.has(mode)) return cache.modes.get(mode)
  const draw = (i) => geoDraw(root, 'dinamica', 0, 0, 0, i)
  let next
  if (mode === 'chaos') next = lorenz(draw)
  else if (mode === 'gravity') next = gravity(draw)
  else if (mode === 'baseline') next = () => [0, 0]
  else throw new RangeError('Modo de dinâmica desconhecido.')

  // As mesmas ondas nos três modos, com deformação nula no controle.
  const bands = [640, 180, 95, 58, 36, 23].map((length, index) =>
    [0, 1, 2, 3].map((i) => {
      const sample = (lane) => geoDraw(root, 'ondas', index, i, 0, lane)
      const angle = 2 * Math.PI * sample(0), z = 2 * sample(1) - 1
      const k = 2 * Math.PI / (length * (0.75 + sample(2) / 2)), r = k * Math.sqrt(1 - z * z)
      const [u, v] = next()
      return {
        x: fixed(r * Math.cos(angle)), y: fixed(r * Math.sin(angle)), z: fixed(k * z),
        depth: fixed(k * (4 * sample(3) - 2)), phase: fixed(2 * Math.PI * sample(4)),
        u: fixed(1.4 * u), v: fixed(1.4 * v),
      }
    }))
  cache.modes.set(mode, bands)
  return bands
}

export function dynamics(s, x, y, depth = 0, mode = 'chaos') {
  if (![x, y, depth].every(Number.isFinite) || depth < 0) throw new RangeError('Posição geológica inválida.')
  const bands = spectrum(s.root ?? s, mode)
  // A mesma direção radial dos dois lados da aresta, em metros.
  const p = fold(x, y), f = face(p)
  const a = Math.tan((p.x - f.x) / RADIUS), b = Math.tan(p.y / RADIUS)
  const scale = RADIUS / UNIT / Math.sqrt(1 + a * a + b * b)
  const axis = (i) => fixed(scale * (f.n[i] + a * f.u[i] + b * f.v[i]))
  const X = axis(0), Y = axis(1), Z = axis(2)
  function band(index, u = 0, v = 0) {
    let sum = 0
    for (const w of bands[index])
      sum += Math.sin(w.x * X + w.y * Y + w.z * Z + w.depth * depth + w.phase + w.u * u + w.v * v)
    return sum / Math.SQRT2
  }
  const plate = band(0), foldAxis = band(1, plate)
  const rock = band(2, plate, foldAxis), seam = band(3, foldAxis, rock)
  const lens = band(4, rock, seam), grain = band(5, seam, lens)
  const offset = 0.8 * seam + 0.48 * foldAxis + 0.33 * grain
  const fault = output(Math.exp(-2.3 * offset * offset))
  const basalt = intensity(0.64 * plate + 0.71 * rock + 0.29 * grain)
  const basin = intensity(-0.6 * plate + 0.67 * foldAxis + 0.44 * lens)
  const heat = intensity(0.68 * rock + 0.64 * lens + 0.95 * (fault - 0.42))
  const anomaly = intensity(0.8 * grain + 0.5 * lens + 0.29 * rock)
  return { fault, basin, basalt, heat, anomaly }
}
