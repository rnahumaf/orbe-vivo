import { clamp, noise } from './land.js'
import { moisture, terrain } from './soil.js'
export { terrain } from './soil.js'

// Os mesmos campos espaciais alimentam o tato, a termografia e a sombra no mapa.
export function sky(s) {
  const hour = (s.clock % 86400) / 3600
  const sun = hour > 6 && hour < 18 ? Math.sin(((hour - 6) * Math.PI) / 12) : 0
  const rain = s.weather === 'Chuva'
  return {
    sun,
    rain,
    seed: s.seed,
    roofs: s.roofs ?? [],
    x: 1.25 * s.t,
    y: 0.32 * s.t,
    cover: rain ? 1.12 : s.weather === 'Nublado' ? 0.94 : 0.58,
  }
}

// Cada banco de nuvens viaja com o vento, em coordenadas do mundo.
export function shade(sky, x, y) {
  for (const r of sky.roofs) if ((r.x - x) ** 2 + (r.y - y) ** 2 <= 19 ** 2) return 1
  if (!sky.sun) return 0
  const u = (x - sky.x) / 192
  const v = (y - sky.y) / 138
  const i = Math.floor(u),
    j = Math.floor(v)
  const n = noise(i, j, sky.seed + 101)
  if (n > sky.cover) return 0
  const a = (u - i - 0.5 + 0.14 * (n - 0.5)) / sky.cover
  const b = (v - j - 0.5 + 0.2 * (noise(j, i, sky.seed) - 0.5)) / sky.cover
  const edge = Math.min(
    (a * a + b * b) / 0.095,
    ((a + 0.22) ** 2 + (b - 0.045) ** 2) / 0.032,
    ((a - 0.21) ** 2 + (b + 0.03) ** 2) / 0.045,
  )
  return clamp((1.12 - edge) * 2.6, 0, 1)
}

export function exposure(sky, p) {
  if (!sky.sun) return 'noite'
  return sky.rain || shade(sky, p.x, p.y) >= 0.5 ? 'sombra' : 'sol'
}

export function surfaceHeat(sky, x, y, kind, water = 0) {
  const light = sky.sun * (1 - 0.88 * shade(sky, x, y))
  if (kind === 'rio' || kind === 'canal') return 17 + 3 * sky.sun
  const gain = { grama: 10, barro: 6, areia: 19, terra: 16, trilha: 14, caminho: 14, ponte: 12 }[kind] ?? 10
  return (
    17 +
    6 * sky.sun +
    (sky.rain ? -2 : gain * light) -
    (kind === 'barro' ? 2 : 0) -
    (kind === 'ponte' ? 0 : water * (1 + 2 * light))
  )
}

export const initialTemperature = 36
export function regulate(s, dt) {
  const p = s.body
  const air = sky(s)
  const heat = surfaceHeat(air, p.x, p.y, terrain(s, p.x, p.y), moisture(s, p.x, p.y))
  const target = 35.5 + 0.16 * (heat - 20) - 0.008 * p.wet
  p.temperature += (target - p.temperature) * -Math.expm1(-dt / 45)
}
