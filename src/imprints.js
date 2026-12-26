import { cell, clamp, itemWeightKg, radius, relevo } from '../public/land.js'
import { chassis, contact, stampIndex } from '../public/relief.js'
import { moisture, soloBase } from '../public/soil.js'

// O desenho vem da trajetória de contato de cada pneu. Os pares dianteiro e
// traseiro coincidem em linha reta e se separam ao manobrar. O limite por
// amostra mantém o custo do terreno independente do número de passagens.
function cut(s, a, b, width, load, blade = false) {
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy)
  if (length < 0.001 || length > 10 || relevo(s.items, b) > 0.5) return
  const n = Math.ceil(length / 0.55)
  const soft = { areia: 1, cascalho: 0.44, crosta: 0.29 }[soloBase(s.seed, b.x, b.y)]
  const force = load * (soft + moisture(s, a.x, a.y)) * length / n
  for (let j = 0; j < n; j++) {
    const t = (j + 0.5) / n
    const u = a.x + dx * t, v = a.y + dy * t
    const r = width / 2 + (blade ? 0.93 : 0.28)
    for (let x = Math.ceil(u - r); x <= u + r; x++)
      for (let y = Math.ceil(v - r); y <= v + r; y++) {
        const d = Math.hypot(x - u, y - v)
        if (d > r) continue
        const key = cell(x, y)
        if (s.soil[key] === 'canteiro' || s.tunnels[key]?.shaft) continue
        const group = s.tracks[key] ??= {}
        const i = stampIndex(x, y)
        const rim = blade && d > width / 2 + 0.18
        const amount = Math.max(1, Math.round(force * (1 - d / (r + 0.15))))
        group[i] = clamp((group[i] ?? 0) + (rim ? -amount : amount), -40, blade ? 110 : Math.max(group[i] ?? 0, 28))
      }
  }
  s.root.surfaceRevision = (s.root.surfaceRevision ?? 0) + 1
}

export function tires(s, from, to, weight) {
  for (const side of [-chassis.track / 2, chassis.track / 2])
    for (const axle of [-chassis.wheelbase / 2, chassis.wheelbase / 2])
      cut(s, contact(from, axle, side), contact(to, axle, side), chassis.tire, 6 + weight * 0.5)
}
export function scrape(s, o, next) {
  const width = o.type === 'chapa' ? 4.4 : o.type === 'fio' ? 0.95 : radius(o) * 0.85
  cut(s, o, next, width * (o.scale ?? 1), 7 + 10 * itemWeightKg(o), true)
}
