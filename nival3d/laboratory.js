import { deposits, requiredCuts } from './deposits.js'
import { boreStep } from './ramp.js'
import { species } from './mineralogy.js'
import { shore } from './shore.js'
import { earthwork, packCut, unpackCut, workLimit } from './earthworks.js'

export const emptyLab = () => ({ version: 0, samples: [] })

// As obras usam a mesma versão transacional do percurso. O horário vem
// da persistência e permite reconstruir a frente de água entre dois cortes.
export function recordWork(lab, input, now) {
  const cut = earthwork(input)
  const works = lab.works ?? []
  if (!cut || works.length >= workLimit || !Number.isSafeInteger(now)) return
  const packed = packCut(cut)
  if (works.some(entry => packed.every((v, i) => v === entry[i]))) return
  return { ...lab, version: lab.version + 1, works: [...works, [...packed, now]] }
}

const apron = (x, z) => Math.hypot(x, z) < 1.15
const span = 1.5
// A caminhada marca a superfície em planta. Desníveis, curvas ou voltar
// sobre o próprio rastro nunca abrem uma nova tentativa de coleta.
export function area(x, z) {
  return Math.floor((x + 4) / span) + Math.floor((z + 14) / span) * 32
}

export function visited(lab) {
  return new Set([...lab.samples.map(([x, , z]) => area(x, z)), ...(lab.areas ?? [])])
}

function chance(key, salt) {
  let v = Math.imul(key + salt, 0x9e3779b1)
  v = Math.imul(v ^ (v >>> 16), 0x85ebca6b)
  return ((v ^ (v >>> 13)) >>> 0) / 4294967296
}

const veins = deposits.map(site => {
  const cut = site.index == null ? null : boreStep(site.index)
  return {
    x: site.x ?? cut.x,
    y: site.bank ? 0.3 : (site.level ?? Math.max(cut.y, cut.limit)),
    z: site.z ?? cut.z + site.side,
    mineral: species[site.kind].name,
    cuts: requiredCuts(site),
  }
})

// O sorteio é estável por área, inclusive quando não há nada. A posição
// de referência é o centro do trecho, independente do FPS e do sentido.
function gather(stock, key, level, cuts, digging = false) {
  const cell = key & 511
  const x = (cell % 32 + 0.5) * span - 4
  const z = (Math.floor(cell / 32) + 0.5) * span - 14
  const add = name => { stock[name] = (stock[name] ?? 0) + 1 }
  const rich = new Set()
  for (const vein of veins) {
    if ((!digging && cuts < vein.cuts) || Math.abs(level - vein.y) > (digging ? 1.65 : 0.95)) continue
    if (Math.hypot(x - vein.x, z - vein.z) <= 1.65) rich.add(vein.mineral)
  }
  for (const name of rich) if (chance(key, name.charCodeAt(0)) < 0.92) add(name)
  if (digging || level < -0.6 || x > 8) {
    if (chance(key, 71) < 0.8) add('basalto')
  } else if (Math.abs(shore(x, z)) < 4.6) {
    if (chance(key, 13) < 0.77) add('barro')
    if (chance(key, 17) < 0.72) add('cascalho')
  } else if (chance(key, 19) < 0.35) add('cascalho')
}

export function recordTrail(lab, points, { cuts = 0 } = {}) {
  if (!Array.isArray(points) || !points.length || points.length > 40) return
  const seen = visited(lab)
  const areas = [...(lab.areas ?? [])]
  const stock = { ...lab.stock }
  for (const point of points) {
    if (!Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) return
    const [x, y, z] = point
    if (x < -4 || x > 26 || y < -5 || y > 10 || z < -14 || z > 4) return
    const key = area(x, z)
    if (apron(x, z) || seen.has(key)) continue
    seen.add(key)
    areas.push(key)
    gather(stock, key, y, cuts)
  }
  return { ...lab, version: lab.version + 1, areas, stock }
}

// Só cortes confirmados participam. O mesmo volume cruzado por outra
// obra não rende duas vezes. Uma camada mais funda pode conter outro veio.
export function resources(lab, cuts, legacy = []) {
  const stock = { ...lab.stock }
  // Amostras de versões anteriores já pertencem ao Orbe, mesmo em trânsito.
  for (const [x, y, z, id] of lab.samples) {
    const site = deposits.find(d => d.id === id)
    const name = site ? species[site.kind].name : y < -0.6 ? 'basalto' : shore(x, z) < 4 ? 'barro' : 'cascalho'
    stock[name] = (stock[name] ?? 0) + 1
  }
  for (const id of legacy) {
    const site = deposits.find(d => d.id === id)
    if (site) {
      const name = species[site.kind].name
      stock[name] = (stock[name] ?? 0) + 1
    }
  }
  const layers = new Set()
  function dig(x, y, z) {
    const key = area(x, z) + 512 * (1 + Math.floor((y + 5) / 0.75))
    if (layers.has(key)) return
    layers.add(key)
    gather(stock, key, y, cuts, true)
  }
  for (let i = 0; i < cuts; i++) {
    const cut = boreStep(i)
    dig(cut.x, Math.max(cut.y, cut.limit), cut.z)
  }
  for (const entry of lab.works ?? []) {
    const cut = unpackCut(entry)
    if (!cut) continue
    const { x1, z1, x2, z2, fundo1, fundo2 } = cut
    const steps = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.3)
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      dig(x1 + t * (x2 - x1), fundo1 + t * (fundo2 - fundo1), z1 + t * (z2 - z1))
    }
  }
  return stock
}
