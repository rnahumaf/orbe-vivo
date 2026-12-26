import { dist, round, SIGHT, UNIT } from '../public/land.js'
import { series } from './telemetry.js'

// O limite vale para a consulta inteira. Preserve as duas pontas da
// trajetória mesmo quando houver mais alertas do que posições disponíveis.
function sample(rows, limit) {
  if (rows.length <= limit) return rows
  return Array.from({ length: limit }, (_, i) => rows[Math.round(i * (rows.length - 1) / (limit - 1))])
}

export function history(s, range) {
  const mine = (e) => (e.orbe == null || e.orbe === s.player) && e.at <= s.t
  const rows = series(s, Math.min(s.t, range?.end ?? s.t))
    .filter((e) => mine(e) && !e.off && e.at >= (range?.start ?? s.t - 120))
  const markers = rows.filter((e, i) => e.event || !i || i === rows.length - 1)
  const points = new Set(sample(markers, 24))
  for (const point of sample(rows, 16)) if (points.size < 24) points.add(point)
  const telemetria = rows.filter((e) => points.has(e)).map((e) => {
    const { at, solar, demand, temperature, integrity, wear, dust, traction, speed, distance, pitch,
      weather, pressure, humidity, gust, shelter, load, event, soil, wet } = e
    return { at, solar, demand, temperature, integrity, wear, dust, traction, speed, distance, pitch,
      weather, pressure, humidity, gust, shelter, load, event, ...(shelter ? {} : { soil, wet }) }
  })

  const events = (s.episodes ?? []).filter(mine)
  const selected = new Set()
  if (events.length) selected.add(events[0])
  if (range) {
    for (const e of sample(events.filter((e) => e.at >= range.start && e.at <= range.end), 6)) selected.add(e)
  }
  // Registros de outras passagens pelo mesmo local podem anteceder a janela recente.
  const nearby = events.filter((e) => e.leg !== s.turn && Number.isFinite(e.x) && Number.isFinite(e.y) &&
    dist(e, s.body) <= SIGHT && e.shelter === Boolean(s.body.inside))
  for (const e of sample(nearby, 2)) selected.add(e)
  for (let i = events.length - 1; i >= 0 && selected.size < 14; i--) selected.add(events[i])
  const episodios = events.filter((e) => selected.has(e)).map((e) => {
    const { id, at, type, text, measurement, leg, distance, weather, shelter, integrity } = e
    const distanciaAtualM = Number.isFinite(e.x) && Number.isFinite(e.y) ? round(dist(e, s.body) / UNIT) : undefined
    return { id, at, type, text, measurement, leg, distance, weather, shelter, integrity, distanciaAtualM }
  })
  return { episodios, telemetria, intervalo: range }
}
