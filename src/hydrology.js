import { altitude } from '../public/relief.js'
import { cell, clamp, dist, noise, tile, TILE } from '../public/land.js'
import { intensity, irradiacao, sky } from '../public/environment.js'
import { RAIO_ESTUFA } from '../public/nature.js'
import { indexAt, side, spacing, texture, threshold } from '../public/soil.js'

// Unidades de 0,01%. O escoamento trabalha sobre as mesmas cotas da malha.
const regioes = new WeakMap()
export function prepareGround(s, chaves = Object.keys(s.tiles)) {
  s.moisture ??= {}
  s.wear ??= {}
  s.waterAt ??= s.t
  s = s.root ?? s
  if (!regioes.has(s)) regioes.set(s, new Map())
  for (const chave of chaves) {
    const [tx, ty] = chave.split(',').map(Number)
    const pontos = Array.from({ length: side ** 2 }, (_, i) => {
      const x = tx * TILE + ((i % side) + 0.5) * spacing
      const y = ty * TILE + (Math.floor(i / side) + 0.5) * spacing
      return { x, y, chave: cell(x, y), tipo: texture(s.seed, x, y) }
    })
    regioes.get(s).set(chave, pontos)
    s.moisture[chave] ??= pontos.map(({ x, y, tipo }) =>
      Math.round(80 + 110 * tipo + 370 * noise(x, y, s.seed + 540)))
  }
}
export function forgetGround(s, key) {
  regioes.get(s)?.delete(key)
}
export function molhar(s, p, quantidade) {
  const regiao = s.moisture[tile(p.x, p.y)]
  const i = indexAt(p.x, p.y)
  regiao[i] = clamp(regiao[i] + Math.round(quantidade * 10000), 0, 10000)
}
export function tread(s, de, para) {
  const distancia = dist(de, para)
  if (!distancia || s.body.desligado || s.body.inside) return
  const n = Math.ceil(distancia / 1.5)
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    const chave = cell(de.x + (para.x - de.x) * t, de.y + (para.y - de.y) * t)
    if (s.soil[chave]) continue
    const antes = s.wear[chave] ?? 0
    s.wear[chave] = Math.min(1000, antes + 19 * distancia / n)
    if (antes < threshold && s.wear[chave] >= threshold) s.lastLook = null
  }
}
export const protegida = (estufas, ponto) => estufas.some((o) => dist(o, ponto) <= RAIO_ESTUFA)
export function updateGround(s, ceu = sky(s)) {
  const dt = s.t - s.waterAt
  if (dt <= 0 || (dt < 4 && s.t < s.climateAt)) return false
  s.waterAt = s.t
  if (!regioes.has(s)) prepareGround(s)
  const estufas = s.items.filter((o) => o.type === 'estufa')
  for (const [id, pontos] of regioes.get(s)) {
    const agua = s.moisture[id]
    for (let i = 0; i < pontos.length; i++) {
      const p = pontos[i]
      const cultivo = s.soil[p.chave] === 'canteiro'
      const luz = irradiacao(ceu, p.x, p.y)
      const evaporacao = [0.0036, 0.0017, 0.0028][p.tipo] + luz * 0.0038 + ceu.vento * 0.000033
      const perda = evaporacao * (cultivo ? (protegida(estufas, p) ? 0.22 : 0.68) : 1)
      const ganho = ceu.chuva ? 0.004 * intensity(ceu, p.x, p.y) : 0
      const alvo = (ganho + perda * 0.012) / (ganho + perda)
      agua[i] = Math.round(10000 * (alvo + (agua[i] / 10000 - alvo) * Math.exp(-(ganho + perda) * dt)))
    }
  }
  runoff(s, dt)
  for (const chave of Object.keys(s.wear)) {
    s.wear[chave] -= dt * (ceu.areia ? 4 : 0.08)
    if (s.wear[chave] <= 0) delete s.wear[chave]
  }
  return true
}

// Só o excedente acima da capacidade de retenção escoa. Acumule as
// transferências antes de aplicá-las para não favorecer uma direção.
export function runoff(s, dt) {
  const delta = new Map()
  const amount = (x, y) => s.moisture[tile(x, y)]?.[indexAt(x, y)]
  function move(x, y, n) {
    const key = tile(x, y)
    if (!delta.has(key)) delta.set(key, new Int32Array(side ** 2))
    delta.get(key)[indexAt(x, y)] += n
  }
  for (const [id, points] of regioes.get(s)) {
    const water = s.moisture[id]
    if (!water) continue
    for (let i = 0; i < water.length; i++) {
      if (water[i] < 1250) continue
      const { x, y, chave, tipo } = points[i]
      const excess = water[i] - (s.soil[chave] === 'canteiro' ? 4200 : 1250 + 140 * tipo)
      if (excess <= 0) continue
      const level = altitude(s, x, y) + water[i] / 10000
      let drop = 0, target
      for (const [a, b] of [[x-8,y],[x+8,y],[x,y-8],[x,y+8]]) {
        const other = amount(a, b)
        if (other == null || other >= 10000) continue
        const gradient = level - altitude(s, a, b) - other / 10000
        if (gradient > drop) {
          drop = gradient
          target = [a,b]
        }
      }
      if (!target) continue
      const [a,b] = target
      const free = 10000 - amount(a,b) - Math.max(0,delta.get(tile(a,b))?.[indexAt(a,b)] ?? 0)
      const n = Math.max(0, Math.floor(Math.min(excess, free, drop * dt * 90)))
      if (!n) continue
      move(x, y, -n)
      move(a, b, n)
    }
  }
  for (const [key, changes] of delta)
    changes.forEach((n, i) => { s.moisture[key][i] += n })
}
