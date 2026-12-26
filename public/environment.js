import { clamp, noise } from './land.js'
import { moisture, terrain } from './soil.js'
export { terrain } from './soil.js'

export const climas = {
  'Céu aberto': { vento: 9, luz: 1, cobertura: 0.32 },
  'Poeira em suspensão': { vento: 21, luz: 0.59, cobertura: 0.64 },
  'Vento forte': { vento: 52, luz: 0.83, cobertura: 0.46 },
  'Tempestade de areia': { vento: 83, luz: 0.09, cobertura: 1 },
  'Tempestade de água': { vento: 61, luz: 0.23, cobertura: 1 },
}
export function sky(s) {
  const hora = (s.clock % 86400) / 3600
  const clima = climas[s.weather] ?? climas['Céu aberto']
  const sol = hora > 6 && hora < 18 ? Math.sin(((hora - 6) * Math.PI) / 12) : 0
  return {
    ...clima,
    sol,
    chuva: s.weather === 'Tempestade de água',
    areia: s.weather === 'Tempestade de areia',
    seed: s.seed,
    x: 0.09 * clima.vento * s.t,
    y: 0.025 * clima.vento * s.t,
  }
}
// A irregularidade da frente se desloca junto com a cobertura de nuvens.
// A chuva, as rajadas, a deposição e os sensores amostram o mesmo campo.
export function intensity(ceu, x, y) {
  const u = (x - ceu.x) / 192, v = (y - ceu.y) / 192
  const i = Math.floor(u), j = Math.floor(v)
  const row = (k) => noise(i, k, ceu.seed + 101) * (1 - u + i) + noise(i + 1, k, ceu.seed + 101) * (u - i)
  return 1.16 - 0.32 * (row(j) * (1 - v + j) + row(j + 1) * (v - j))
}
export function shade(ceu, x, y) {
  const u = (x - ceu.x) / 170, v = (y - ceu.y) / 128
  const i = Math.floor(u), j = Math.floor(v)
  const n = noise(i, j, ceu.seed + 101)
  if (n > ceu.cobertura) return 0
  const d = ((u - i - 0.5) ** 2 + (v - j - 0.5) ** 2) / ceu.cobertura
  return clamp((0.2 - d) * 10, 0, 1)
}
export const irradiacao = (ceu, x, y) => ceu.sol * ceu.luz * (1 - shade(ceu, x, y) * 0.7)
export function exposure(ceu, p) {
  if (p.inside) return 'abrigado'
  if (!ceu.sol) return 'noite'
  return ceu.luz < 0.5 || shade(ceu, p.x, p.y) >= 0.5 ? 'sombra' : 'sol'
}
export function surfaceHeat(ceu, x, y, tipo, agua = 0) {
  const ganho = { areia: 37, crosta: 31, cascalho: 28, trilha: 29, terra: 25, canteiro: 22 }[tipo] ?? 30
  return 9 + 9 * ceu.sol + ganho * irradiacao(ceu, x, y) - agua * 9 - (ceu.chuva ? 3 : 0)
}
export function regulate(s, dt, ceu) {
  const p = s.body
  const piso = p.inside ? 21 : surfaceHeat(ceu, p.x, p.y, terrain(s, p.x, p.y), moisture(s, p.x, p.y))
  const alvo = piso * 0.78 + (p.desligado ? 5 : 13 + 17 * p.esforco) - 0.035 * p.umidade
  p.temperatura += (alvo - p.temperatura) * -Math.expm1(-dt / 45)
}
export function potencia(ceu, o) {
  if (o.type === 'painel_solar') return 0.32 * irradiacao(ceu, o.x, o.y)
  // O freio protege o rotor nas rajadas extremas.
  if (o.type === 'turbina_eolica' && ceu.vento < 75) return 0.28 * clamp((ceu.vento - 5) / 42, 0, 1)
  return 0
}
