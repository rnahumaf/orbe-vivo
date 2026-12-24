import { clamp, dist, noise, UNIT, visible } from '../public/land.js'

const resting = (s) => s.body.sleepUntil > 0 || s.plan?.kind === 'descanso'

// O esforço sobe com o deslocamento efetivo e se dissipa mais devagar.
// Carregar o Orbe não conta como deslocamento por esforço próprio.
export function exert(s, dt, meters, working) {
  const p = s.body
  const speed = dt > 0 ? (meters * UNIT) / dt : 0
  const load = clamp(Math.max(working ? 0.65 : 0, speed / 6), 0, 1)
  const seconds = load > p.effort ? 1.5 : resting(s) ? 4 : 9
  p.effort += (load - p.effort) * -Math.expm1(-dt / seconds)
}

// O Jev e o desenho do corpo recebem os mesmos ritmos, em ciclos por minuto.
export function rhythms(s) {
  if (s.end) return { breaths: 0, pulse: 0 }
  const p = s.body
  const sleep = resting(s)
  const tension = sleep ? 0 : s.learned.alarm
  const heat = clamp((p.temperature - 37) / 2, 0, 1)
  const demand = p.effort + 0.35 * tension + 0.18 * heat + (p.ill ? 0.16 : 0)
  return {
    breaths: Math.round((sleep ? 12 : 22) + 19 * demand),
    pulse: Math.round((sleep ? 49 : 74) + 62 * demand),
  }
}

// Revalide também entre passos. Uma intervenção pode retirar um alvo de
// vista antes do próximo avanço do relógio.
export function sightLine(s) {
  const a = s.attention
  if (!a || a.until <= s.t || resting(s) || s.body.held || s.end || s.plan?.kind === 'rolar') return null
  const target = a.animal
    ? s.fauna.find((o) => o.id === a.animal)
    : s.items.find((o) => o.id === a.object)
  if (!target || !visible(s, s.body, target.x, target.y)) return null
  return { signal: (a.animal ? 'a' : 'v') + target.id, x: target.x, y: target.y }
}

export function watchMovement(s) {
  if (s.body.held || resting(s) || s.end || s.plan?.kind === 'rolar') {
    s.attention = null
    return
  }
  if (s.attention) {
    if (sightLine(s)) return
    // Após acompanhar o mesmo movimento por alguns segundos, solte o olhar.
    s.attention = null
    s.glanceAt = s.t + 0.8 + noise(s.turn, s.t, s.seed) * 1.6
  }
  if (s.t < (s.glanceAt ?? 0)) return
  let closest = 3 * UNIT
  for (const a of s.fauna) {
    if (!a.vx && !a.vy) continue
    const distance = dist(s.body, a)
    if (distance >= closest || !visible(s, s.body, a.x, a.y)) continue
    closest = distance
    s.attention = { animal: a.id, until: s.t + 1.6 + 1.9 * noise(a.id, s.t, s.seed) }
  }
}
