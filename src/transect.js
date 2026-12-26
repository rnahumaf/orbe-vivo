import { cell, round, UNIT } from '../public/land.js'
import { fold } from '../public/planet.js'
import { centro, spacing } from '../public/soil.js'
import { reading } from './prospect.js'

// A antena mede o contraste num diâmetro de 1 m. Só as leituras centrais
// e a direção do gradiente chegam ao programa. O detector de afloramentos
// é independente e continua exigindo alcance, visada e instrumentos.
export function instrument(s, x, y, depth = 0) {
  const sample = (dx, dy) => {
    const q = fold(x + dx, y + dy)
    return reading(s, q.x, q.y, depth).grade
  }
  const dx = sample(spacing, 0) - sample(-spacing, 0)
  const dy = sample(0, spacing) - sample(0, -spacing)
  const gradient = round(Math.hypot(dx, dy) * UNIT / (2 * spacing))
  const gradientBearing = (Math.round(Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360
  return { x: x / UNIT, y: y / UNIT, at: s.t ?? 0, depth, ...reading(s, x, y, depth), gradient, gradientBearing }
}

export function recordTransect(s, data) {
  const depth = s.probe ? 1.5 : 0
  const key = s.probe?.at(-1) ?? cell(s.body.x, s.body.y)
  const { x, y } = centro(key)
  const rows = data.transect ??= []
  const index = data.sampleIndex ?? 0
  const last = rows[(index + 31) % 32]
  const same = last?.x === x / UNIT && last.y === y / UNIT && last.depth === depth
  const sample = same ? last : instrument(s, x, y, depth)
  if (!same) {
    // Substitua só uma linha do histórico por vez para manter os deltas de rádio pequenos.
    rows[index] = sample
    data.sampleIndex = (index + 1) % 32
  }
  // A camada térmica mostra a temperatura real do solo em °C. O índice
  // geológico de calor e as medições da sonda pertencem a outros instrumentos.
  const ground = s.known[key]
  if (depth || !ground || !Number.isFinite(data.climate?.temperature)) return
  const temperature = Math.round(data.climate.temperature * 10) / 10
  if (same && ground.profile?.[2] === temperature) return
  ground.profile = [s.t, sample.fracture, temperature, sample.hydration, sample.grade]
}
