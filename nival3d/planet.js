import { clamp, mix, smooth, tau } from './valley.js'

export const dayMinutes = 20
export const dayDuration = dayMinutes * 60000

// Equinócio a 35° N. O eixo +x aponta para leste e -z para norte.
const latitude = (35 * Math.PI) / 180
export function climate(now) {
  const hour = ((now % dayDuration) / dayDuration) * 24
  const angle = (hour / 24 - 0.5) * tau
  const elevation = Math.cos(latitude) * Math.cos(angle)
  const light = smooth(-0.16, 0.24, elevation)
  // Máximo de temperatura à tarde. O lago varia menos que o solo seco.
  const warmth = Math.cos(angle - Math.PI / 4)
  const air = 16 + 6 * warmth
  return {
    hour,
    light,
    air,
    water: 15 + 1.6 * Math.cos(angle - 1.22),
    solar: Math.max(0, elevation),
    sun: [-Math.sin(angle), elevation, Math.sin(latitude) * Math.cos(angle)],
  }
}

export function soilTemperature(weather, column, y, covered) {
  const depth = Math.max(0, column.height - y)
  if (covered) return 13 + (weather.air - 13) * 0.07 * Math.exp(-depth)
  const [sx, sy, sz] = weather.sun
  const incident = sy > 0 ? Math.max(0, sy - sx * column.dx - sz * column.dz) : 0
  const heating = (incident * (1 - 0.6 * column.damp)) / Math.hypot(1, column.slope)
  const ground = mix(weather.air + 10 * heating, weather.water, column.damp)
  return mix(ground, 13, 1 - Math.exp(-depth * 0.42))
}

export function atmosphere(weather, column, y) {
  const nearest = (value) => Math.round(value * 10) / 10
  return {
    horaLocal: nearest(weather.hour) % 24,
    arC: nearest(weather.air - y * 0.0065),
    lagoC: nearest(weather.water),
    umidadeRelativaPct: Math.round(clamp(67 - 3 * (weather.air - 16) + 13 * column.damp, 20, 98)),
    pressaoKPa: nearest(101.3 * Math.exp(-y / 8400)),
    oxigenioPct: 20.9,
  }
}
