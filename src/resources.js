import { natural } from '../public/relief.js'
import { clamp, noise, round, TILE } from '../public/land.js'
import { createHmac, randomBytes } from 'node:crypto'
import { dynamics } from './dynamics.js'
import { geoDraw } from './geokey.js'
import { geologyVersion } from './geoversion.js'

// Só o servidor conhece a chave. A textura pode ser reproduzida pelo cliente
// sem revelar a sequência de jazidas, de escavações ou de tempestades.
export const worldKey = () => randomBytes(32).toString('hex')
export function draw(s, domain, x, y, layer = 0) {
  const bytes = createHmac('sha256', s.worldKey)
    .update([domain, x, y, layer].join('/')).digest()
  return bytes.readUInt32LE(0) / 2 ** 32
}

// Unidades litológicas contíguas. A textura pública só sugere tendências.
// A presença de jazidas depende do sorteio privado de cada região.
export function geology(s, tx, ty) {
  const x = Math.floor(tx / 9), y = Math.floor(ty / 9)
  const basalt = noise(x, y, s.seed + 531)
  const low = 0.5 - natural(s, (tx + 0.5) * TILE, (ty + 0.5) * TILE) / 57
  const basin = 0.56 * noise(Math.floor(tx / 14), Math.floor(ty / 14), s.seed + 371) + 0.44 * low
  return { basalt, basin, industry: 0.52 * basalt + 0.48 * draw(s, 'distrito', x, y) }
}

// Probabilidades por região de 6 m × 6 m. Veios de platina são ainda mais
// raros que os refúgios vegetais. A descoberta não depende de quem chegou.
export function deposit(s, tx, ty) {
  const n = draw(s, 'superficie', tx, ty)
  const { basalt, basin } = geology(s, tx, ty)
  const metal = (0.1 + 1.8 * basalt) / 32000, refuge = (0.1 + 1.8 * basin) / 6000
  if (n < metal) return 'platina'
  if (n < metal + refuge)
    return ['grama', 'planta', 'broto'][Math.floor(draw(s, 'especie', tx, ty) * 3)]
  if (n < metal + refuge + (0.1 + 1.8 * basin) / 2000) return 'agua'
  return null
}

// Fraturas de poucos metros cruzam unidades litológicas maiores. Variar a
// chave do subsolo não altera o relevo público, nem permite prever um veio
// a partir da textura. Use posições canônicas da face para todos os sorteios.
export function stratum(s, x, y, depth = 0) {
  if (geologyVersion(s, x, y) === 2) {
    const low = 0.5 - natural(s, x, y) / 57
    return rock(s, x, y, depth, low)
  }
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE)
  const { basalt, basin } = geology(s, tx, ty)
  const u = x / 48, v = y / 48, i = Math.floor(u), j = Math.floor(v)
  const row = (k) => draw(s, 'falha', i, k) * (1 - u + i) + draw(s, 'falha', i + 1, k) * (u - i)
  const fault = 1 - 2 * Math.abs(row(j) * (1 - v + j) + row(j + 1) * (v - j) - 0.5)
  const water = clamp(0.55 * basin + 0.25 * fault + 0.2 * draw(s, 'lente', tx, ty), 0, 1)
  return { basalt, basin, fault, water }
}

// A cota natural governa a drenagem. Montículos e marcas de passagem
// não mudam o aquífero. A pressão e o calor crescem com a profundidade.
function rock(s, x, y, depth, low) {
  const field = dynamics(s, x, y, depth)
  const z = depth / (depth + 1.5)
  const basin = 0.64 * field.basin + 0.36 * low
  const { basalt, fault } = field
  const heat = clamp(0.52 * field.heat + 0.18 * basalt + 0.2 * fault ** 2 + 0.2 * z, 0, 1)
  const water = clamp(0.67 * basin + 0.33 * fault + 0.2 * z - 0.1 * heat, 0, 1)
  const anomaly = 0.72 * field.anomaly + 0.28 * fault * heat
  return { basalt, basin, fault, water, heat, anomaly }
}

const columns = new WeakMap()

// O eco superficial, a posição dos aquíferos e a resistência à sonda
// dependem da mesma coluna. A água liberada só existe na primeira abertura.
export function column(s, { x, y }) {
  const root = s.root ?? s
  let cache = columns.get(root)
  if (!cache || cache.secret !== root.worldKey || cache.seed !== s.seed) {
    cache = { secret: root.worldKey, seed: s.seed, nearby: new Map() }
    columns.set(root, cache)
  }
  const { nearby } = cache
  const version = geologyVersion(s, x, y)
  const key = version + ':' + x + ',' + y
  if (nearby.has(key)) return nearby.get(key)
  const result = version === 2 ? reservoir(s, x, y) : legacyColumn(s, x, y)
  if (nearby.size >= 512) nearby.clear()
  nearby.set(key, result)
  return result
}

function layerName(hard, flooded, porous) {
  if (hard) return 'Rocha compacta'
  if (flooded) return porous ? 'Cavidade inundada' : 'Aquífero'
  return porous ? 'Galeria natural' : 'Regolito'
}

function reservoir(s, x, y) {
  const low = 0.5 - natural(s, x, y) / 57
  const { water, fault, basalt, heat } = rock(s, x, y, 1.5, low)
  const porous = fault > 0.82
  const flooded = water > 0.68 && fault > 0.55
  const head = flooded ? round(Math.min(1.5, 0.1 + 6 * (water - 0.68))) : 0
  const hard = !porous && !flooded && geoDraw(s, 'rocha', x, y, 150) < 0.23 * basalt * (1 - fault)
  const layer = layerName(hard, flooded, porous)
  const surface = rock(s, x, y, 0, low)
  const shallow = head >= 1.1 && surface.water > 0.62 ? 'agua' :
    geoDraw(s, 'sedimento', x, y) < 0.07 * surface.water ? 'substrato' : null
  const deep = flooded ? 'agua' : !hard && !porous && geoDraw(s, 'rocha', x, y, 150, 1) < 0.16 * water ? 'substrato' : null
  return { layer, hard, porous, shallow, deep, temperature: round(13 + 42 * heat), head }
}

function legacyColumn(s, x, y) {
  const { basalt, fault, water } = stratum(s, x, y)
  const porous = fault > 0.82
  const flooded = water > 0.67 && fault > 0.63
  const hard = !porous && !flooded && draw(s, 'rocha', x, y) < 0.16 * basalt
  const layer = layerName(hard, flooded, porous)
  const shallow = flooded && water > 0.77 ? 'agua' :
    draw(s, 'sedimento', x, y) < 0.07 * water ? 'substrato' : null
  const deep = flooded ? 'agua' : !hard && !porous && draw(s, 'argila', x, y) < 0.16 * water ? 'substrato' : null
  // Uma fratura em rocha vulcânica oferece mais fluxo de calor. A altura
  // de água acima da sonda é limitada pela profundidade da galeria (1,5 m).
  const temperature = round(13 + 42 * basalt * fault ** 2)
  const head = flooded ? round(Math.min(1.5, 0.1 + 5 * (water - 0.67))) : 0
  return { layer, hard, porous, shallow, deep, temperature, head }
}
