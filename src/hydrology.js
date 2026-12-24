import { cell, clamp, ground, noise, stream, tile, TILE } from '../public/land.js'
import { shade, sky } from '../public/environment.js'
import { canalFlow, indexAt, moisture, side, spacing, texture, threshold } from '../public/soil.js'

// A topografia é fixa. Só a água e o desgaste precisam ser salvos.
const basins = new WeakMap()
const drainage = [0.0025, 0.00115, 0.00048]
const absorption = [0.014, 0.011, 0.0087]
const friability = [1.25, 1, 0.67]
const horizon = 4
function elevation(seed, x, y) {
  return (
    Math.abs(y - stream(x, seed)) * 0.045 +
    2.3 * Math.sin(x / 23 + seed) +
    1.8 * Math.cos((x + y) / 19) +
    noise(x, y, seed + 820) * 1.6
  )
}
function profile(s, key) {
  const [tx, ty] = key.split(',').map(Number)
  return Array.from({ length: side * side }, (_, i) => {
    const x = tx * TILE + ((i % side) + 0.5) * spacing,
      y = ty * TILE + (Math.floor(i / side) + 0.5) * spacing
    const h = elevation(s.seed, x, y)
    let slope = 0,
      down = null
    for (const [dx, dy] of [
      [spacing, 0],
      [-spacing, 0],
      [0, spacing],
      [0, -spacing],
    ]) {
      const delta = h - elevation(s.seed, x + dx, y + dy)
      if (delta > slope) {
        slope = delta
        down = { region: tile(x + dx, y + dy), index: indexAt(x + dx, y + dy) }
      }
    }
    return {
      x,
      y,
      key: cell(x, y),
      soil: texture(s.seed, x, y),
      slope: Math.min(1, slope / 1.8),
      down,
      bank: Math.abs(y - stream(x, s.seed)),
    }
  })
}
function basin(s) {
  if (!basins.has(s)) basins.set(s, new Map())
  return basins.get(s)
}
export function prepareGround(s, regions = Object.keys(s.tiles)) {
  const oldRain = s.weather === 'Chuva' ? 1 : clamp(((s.dryAt ?? 0) - s.t) / 180, 0, 1)
  // Estime a chuva passada somente para iniciar o solo de áreas ainda sem amostras.
  if (!s.moisture || s.rainIndex == null) s.rainIndex = oldRain
  s.moisture ??= {}
  s.wear ??= {}
  s.waterAt ??= s.t
  const zones = basin(s)
  for (const region of regions) {
    if (!zones.has(region)) zones.set(region, profile(s, region))
    if (s.moisture[region]) continue
    s.moisture[region] = zones.get(region).map(({ bank, soil, x, y }) => {
      const shore = clamp(1 - (bank - s.level) / 16, 0, 1)
      const baseline = 0.19 + 0.09 * soil + 0.085 * noise(x, y, s.seed + 540)
      const recent = 0.49 * s.rainIndex
      return Math.round(10000 * clamp(baseline + recent + 0.69 * shore, 0, 1))
    })
  }
  delete s.dryAt
}

// Leva em conta a distância efetiva entre contatos. Amostras curtas evitam saltar
// células na diagonal. A pressão é distribuída em torno da linha de rolamento.
export function tread(s, from, to) {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  if (!length || s.body.held || s.body.height > 0) return
  const steps = Math.ceil(length / 1.5)
  for (let i = 0; i < steps; i++) {
    const u = (i + 0.5) / steps
    const x = from.x + (to.x - from.x) * u,
      y = from.y + (to.y - from.y) * u
    if (ground(x, y, s.seed, s.level) !== 'grama') continue
    const pressure = (length / steps) * (18 + 15 * moisture(s, x, y))
    const a = Math.floor((x - 4) / spacing),
      b = Math.floor((y - 4) / spacing)
    for (let j = b; j <= b + 1; j++)
      for (let k = a; k <= a + 1; k++) {
        const px = spacing * k + 4,
          py = spacing * j + 4,
          key = k + ',' + j
        if (!s.tiles[tile(px, py)] || s.soil[key] || ground(px, py, s.seed, s.level) !== 'grama') continue
        const weight = (1 - Math.abs(px - x) / spacing) * (1 - Math.abs(py - y) / spacing)
        const old = s.wear[key] ?? 0
        const next = clamp(old + pressure * weight, 0, 1000)
        if (next > 0) s.wear[key] = next
        if (next >= threshold && old < threshold) s.lastLook = null
      }
  }
}

function canopies(items) {
  const shadeByCell = new Map()
  for (const o of items) {
    if (o.type !== 'arvore') continue
    const radius = 10 + 3 * o.stage
    for (let j = Math.floor((o.y - radius) / spacing); j <= Math.floor((o.y + radius) / spacing); j++)
      for (let i = Math.floor((o.x - radius) / spacing); i <= Math.floor((o.x + radius) / spacing); i++) {
        const density = clamp(1 - Math.hypot(i * spacing + 4 - o.x, j * spacing + 4 - o.y) / radius, 0, 1)
        const key = i + ',' + j
        if (density) shadeByCell.set(key, Math.max(shadeByCell.get(key) ?? 0, Math.sqrt(density)))
      }
  }
  return shadeByCell
}

function canalReach(flooded) {
  if (!flooded.size) return null
  const reach = new Map()
  for (const key of flooded) {
    const [cx, cy] = key.split(',').map(Number)
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const d = Math.hypot(dx, dy)
        if (d > 2.3) continue
        const nk = cx + dx + ',' + (cy + dy)
        const strength = clamp(1 - d / 2.5, 0, 1)
        reach.set(nk, Math.max(reach.get(nk) ?? 0, strength))
      }
  }
  return reach
}

export function syncCanalMoisture(s) {
  const flooded = canalFlow(s)
  if (!flooded.size) return flooded
  prepareGround(s)
  for (const key of flooded) {
    const [cx, cy] = key.split(',').map(Number)
    const x = cx * spacing + 4,
      y = cy * spacing + 4
    const reg = s.moisture[tile(x, y)]
    if (reg) reg[indexAt(x, y)] = 10000
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = (cx + dx) * spacing + 4,
          ny = (cy + dy) * spacing + 4
        const nreg = s.moisture[tile(nx, ny)]
        if (nreg) {
          const ni = indexAt(nx, ny)
          nreg[ni] = Math.max(nreg[ni], 6200)
        }
      }
  }
  return flooded
}

export function updateGround(s) {
  const elapsed = s.t - s.waterAt
  if (elapsed <= 0 || (elapsed < horizon && s.t < s.climateAt)) return
  s.waterAt = s.t
  const air = sky(s),
    zones = basin(s)
  if (!zones.size) prepareGround(s)
  const horizonRate = air.rain ? 0.012 : 0.0015 + 0.003 * air.sun
  s.rainIndex += (Number(air.rain) - s.rainIndex) * -Math.expm1(-elapsed * horizonRate)
  const crowns = canopies(s.items)
  const flooded = canalFlow(s)
  const irrigated = canalReach(flooded)
  const inflow = new Map()
  // Com o solo saturado, parte da chuva escoa para a vizinha mais baixa.
  // O fluxo é calculado antes da absorção para não depender da ordem das regiões.
  if (air.rain)
    for (const [region, patches] of zones) {
      const water = s.moisture[region]
      for (const [i, c] of patches.entries()) {
        const d = c.down
        if (!d || !zones.has(d.region) || c.bank < s.level || water[i] < 6000 || sheltered(air, c)) continue
        const next = zones.get(d.region)[d.index]
        const runoff = ((water[i] - 6000) / 4000) * c.slope
        inflow.set(next, (inflow.get(next) ?? 0) + runoff)
      }
    }
  for (const [region, patches] of zones) {
    const water = s.moisture[region]
    for (const [i, c] of patches.entries()) {
      const { x, y, key, soil, slope, bank } = c
      const cover = crowns.get(key) ?? 0
      const daylight = air.sun * (1 - 0.9 * shade(air, x, y)) * (1 - 0.86 * cover)
      const rain = air.rain && !sheltered(air, c)
      const flow = inflow.get(c) ?? 0
      const shore = clamp(1 - (bank - s.level) / 14, 0, 1)
      const canalSeep = irrigated?.get(key) ?? 0
      const soak =
        (rain ? absorption[soil] * (1 - 0.36 * cover) * (1 - 0.22 * slope) : 0) +
        0.003 * flow +
        shore * shore * 0.009 +
        canalSeep * canalSeep * 0.011
      const loss =
        drainage[soil] * (1 + 0.22 * slope) +
        (air.rain ? 0.00016 : 0.00042 + daylight * (s.weather === 'Nublado' ? 0.00155 : 0.0035))
      const target = (soak + loss * (0.07 + soil * 0.04)) / (soak + loss)
      const wet =
        bank < s.level || flooded.has(key)
          ? 1
          : target + (water[i] / 10000 - target) * Math.exp(-(soak + loss) * elapsed)
      water[i] = Math.round(wet * 10000)
      const old = s.wear[key] ?? 0
      if (s.soil[key] || (!old && !flow)) continue
      const bare = old / 1000
      const runoff =
        rain && bank > s.level + 3 ? clamp((wet - 0.6) / 0.35, 0, 1) * slope * friability[soil] : 0
      // As raízes protegem a terra intacta. O pisoteio enfraquece a cobertura.
      const erosion = runoff * (Math.max(0, flow - 0.38) * 2.8 + bare * 1.8) * (1 - 0.68 * cover)
      const growth = 0.026 + 0.085 * wet * (0.4 + daylight)
      const next = clamp(old + elapsed * (erosion - growth), 0, 1000)
      if (next > 0) s.wear[key] = next
      else delete s.wear[key]
    }
  }
  return true
}
function sheltered(air, c) {
  return air.roofs.some((r) => (r.x - c.x) ** 2 + (r.y - c.y) ** 2 <= 19 ** 2)
}
