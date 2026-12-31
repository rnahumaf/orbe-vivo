import { height, smooth, noise, detail } from './valley.js'
import { shelf, caveFloor } from './ramp.js'
import { earthwork, offset } from './earthworks.js'
export { entrance, chamber, boreStep } from './ramp.js'

// A densidade é positiva no ar e negativa na rocha. Todas as regiões
// compartilham as amostras das faces. As medidas são em metros.
export const spacing = 0.2
export const region = 15
export const bounds = { left: -4, right: 26, back: -14, front: 4, bottom: -5, top: 10 }
const { left, right, back, front, bottom, top } = bounds
export const width = Math.round((right - left) / spacing) + 1
export const depth = Math.round((front - back) / spacing) + 1
export const levels = Math.round((top - bottom) / spacing) + 1
export const columnIndex = (i, k) => k * width + i
export const sampleIndex = (i, j, k) => columnIndex(i, k) * levels + j
export const xAt = i => left + i * spacing
export const zAt = k => back + k * spacing
export const yAt = j => bottom + j * spacing
const toX = x => (x - left) / spacing
const toZ = z => (z - back) / spacing
const toY = y => (y - bottom) / spacing

// Incisão entre derrames de basalto. A jusante, o talvegue se afasta
// da travessia e recebe uma ravina lateral. A parede que fica na parte
// interna de cada curva retém um talude mais largo de fragmentos.
function ravine(x, z) {
  if (x < 4 || x > 12.5 || z > -3.72) return 0
  const t = -z - 4
  const bend = Math.sin(1.23 * t + 0.46)
  const lower = smooth(2.6, 6.8, t)
  const axis = 7.06 + (0.22 + 0.55 * lower) * bend + 0.26 * lower * Math.sin(2.1 * t)
  const dx = x - axis
  const joints = detail(x * 1.32, z * 1.65, 3)
  const bank = (dx > 0 ? 1 : -1) * bend
  const retreat = 0.39 * smooth(0, -0.64, dx) * smooth(2.3, 0.6, t)
  const radius = 0.85 + retreat + lower * (0.53 + 0.22 * bank) + 0.12 * joints + 0.11 * Math.cos(2.63 * t)
  const head = Math.hypot(dx, Math.max(0, 0.96 - t) * 0.81)
  const cross = head / radius
  const cut = 0.32 * smooth(1.05, 0.61, cross) + 0.48 * smooth(0.84, 0.36, cross)
    + 0.2 * smooth(0.72 - 0.16 * bank, 0.14, cross)
  const depth = 2.56 + lower * 1.06 + 0.25 * detail(0.74 * x, 0.69 * z, 3)
  const branch = Math.abs(z + 8.9 + (x - 7) * 0.78 + 0.25 * Math.sin(3 * x) + 0.1 * joints)
  const gully = 1.85 * smooth(0.86, 0.04, branch) * smooth(10.9, 7.8, x) * smooth(6.6, 7.4, x)
  return Math.max(cut * depth * smooth(-0.28, 0.51, t), gully)
}

export function surface(x, z) {
  const original = height(x, z)
  const blend = smooth(3.8, 5.9, x) * smooth(28, 23.5, x) * smooth(-21, -13.6, z) * smooth(8, 2, z)
  if (!blend) return original
  const joints = detail(0.78 * x, 0.93 * z, 3)
  const step = 0.11 * smooth(5.91, 6.09, x + 0.12 * noise(x, z * 1.42))
  const terrace = shelf - 0.11 + step + 0.019 * joints +
    0.12 * smooth(0.52, 2.5, Math.abs(z + 3.1)) * smooth(1.4, 3, Math.abs(x - 9)) * noise(x, z)
  const edge = z + 1.8 + 0.23 * Math.sin(1.57 * x) + 0.19 * joints + 0.2 * noise(x * 0.41, z)
  const cliff = (2.27 + 0.55 * joints) * (0.71 * smooth(-0.06, 0.64, edge) + 0.29 * smooth(0.36, 1.9, edge))
    * smooth(17, 11, x)
  const spine = Math.hypot((x - 19.6) / 5.36, (z + 6) / 7.2)
  const spur = smooth(9.9, 12.65, x) * smooth(16.2, 13.6, x) * smooth(5.3, 1.45, Math.abs(z + 6))
  const mountain =
    smooth(1, 0.42, spine) * (5.47 + 1.1 * detail(x * 0.46, z * 0.45, 5)) +
    spur * (2.3 + 0.55 * detail(x * 0.91, z * 0.78, 4))
  return original + blend * (terrace + mountain - ravine(x, z) - cliff - original)
}

// A faixa de cascalho da plataforma termina nas encostas. Perto de uma
// borda, reduzir o bloco até que a base fique apoiada no relevo.
export function stoneAt(x, z, size, stretch) {
  const y = surface(x, z)
  const gravel = smooth(5, 5.72, x) * smooth(15.7, 14, x) * smooth(-11.5, -9, z) * smooth(0.1, -1.5, z)
  size = Math.min(size, size * (1 - gravel) + 0.078 * gravel)
  if (x > 5 && x < 24 && size > 0.15) {
    while (
      size > 0.15 &&
      (Math.abs(surface(x + size, z) - y) > size ||
        Math.abs(surface(x - size, z) - y) > size ||
        Math.abs(surface(x, z + size) - y) > size ||
        Math.abs(surface(x, z - size) - y) > size)
    )
      size *= 0.6
  }
  return { x, y, z, size, stretch }
}

function naturalAir(x, z) {
  // A coluna de basalto e o fosso existem antes de qualquer escavação.
  const rough = detail(x * 1.4, z * 1.4, 3)
  const edge = 1 - ((x - 19.36) / 4.12) ** 2 - ((z + 6) / 4.05) ** 2 + 0.065 * rough
  const pillar = Math.hypot(x - 19.14, z + 6.08) - 0.76 - 0.09 * rough
  const crack = 1.88 * smooth(0.65, 0.34, Math.abs(x - 17.96)) * smooth(-6.6, -7.24, z)
  const floor = caveFloor + 0.034 * rough - crack + 0.15 * smooth(19.8, 21.7, x)
  const ceiling = caveFloor + 1.32 + Math.sqrt(Math.max(0, edge)) * 2.12 + 0.31 * rough
  return { floor, ceiling, wall: Math.min(2 * edge, pillar) }
}

// A cápsula remove material em três dimensões. A base acompanha a
// inclinação da ferramenta para manter transitável a emenda entre golpes.
export function excavation({ x, y, z, grade = 0, heading = Math.PI / 2, limit = bottom + 0.2 }) {
  if (
    ![x, y, z, grade, heading, limit].every(Number.isFinite) ||
    Math.abs(grade) > 0.4 ||
    limit > top - 2.6 ||
    x < left + 1.6 ||
    x > right - 1.6 ||
    z < back + 1.6 ||
    z > front - 1.6 ||
    y < bottom + 0.6 ||
    y > top - 2.6
  ) {
    throw new RangeError('Escavação fora dos limites do vale.')
  }
  return { x, y, z, grade, heading, limit }
}

export class Subsoil {
  constructor(edits = []) {
    this.field = new Float32Array(width * levels * depth)
    this.spans = new Array(width * depth)
    this.revision = 0
    this.rampCuts = 0
    this.works = []
    for (let k = 0; k < depth; k++) {
      const z = zAt(k)
      for (let i = 0; i < width; i++) {
        const x = xAt(i),
          ground = surface(x, z)
        const cave = x > 14.4 && x < 24.2 && z > -10.9 && z < -0.9 ? naturalAir(x, z) : null
        const offset = sampleIndex(i, 0, k)
        for (let j = 0; j < levels; j++) {
          const y = yAt(j)
          let air = y - ground
          if (cave && cave.wall > -0.5) {
            const rim = smooth(-0.52, 1.04, y)
            const wall =
              cave.wall +
              0.115 * noise(x * 2.8 + y * 1.4, z * 2 - y * 1.8) -
              rim * (0.28 + 0.17 * noise(y * 4 + x, z * 3 - y))
            air = Math.max(air, Math.min(y - cave.floor, cave.ceiling - y, wall))
          }
          this.field[offset + j] = air
        }
        this.updateColumn(i, k)
      }
    }
    for (const edit of edits) this.cut(edit)
  }

  // O topo da coluna muda com uma vala. Um túnel pode deixar o topo intacto.
  topAt(x, z) {
    const i = Math.round(toX(x)), k = Math.round(toZ(z))
    if (i < 0 || i >= width || k < 0 || k >= depth) return surface(x, z)
    return this.spans[columnIndex(i, k)].at(-2)
  }

  // Preparar só as colunas tocadas. A prévia tem a mesma API de apoio,
  // sem alterar rocha, revisão ou água antes da confirmação do servidor.
  planCut(input) {
    const cut = earthwork(input)
    if (!cut) throw new RangeError('Corte fora dos limites.')
    const draft = Object.create(this)
    draft.spans = this.spans.slice()
    const changes = [], dirty = new Set()
    let removed = false
    const { x1, z1, x2, z2, largura, fundo1, fundo2, modo } = cut
    const radius = largura / 2, reach = radius + 0.24
    const start = Math.min(fundo1, fundo2)
    const tunnel = modo === 'tunel'
    for (let k = Math.floor(toZ(Math.min(z1, z2) - reach)); k <= Math.ceil(toZ(Math.max(z1, z2) + reach)); k++) {
      for (let i = Math.floor(toX(Math.min(x1, x2) - reach)); i <= Math.ceil(toX(Math.max(x1, x2) + reach)); i++) {
        const x = xAt(i), z = zAt(k)
        const { t, distance } = offset(cut, x, z)
        if (distance > reach) continue
        const floor = fundo1 + (fundo2 - fundo1) * t
        const ratio = distance / radius
        const ceiling = tunnel ? floor + 1.88 - 0.47 * ratio ** 2 : Infinity
        const bottom = tunnel ? floor : floor + 0.48 * Math.max(0, (ratio - 0.45) / 0.55) ** 2
        const index = columnIndex(i, k), base = index * levels
        const next = this.field.slice(base, base + levels)
        let changed = false
        for (let j = Math.floor(toY(start - 0.28)); j < levels && yAt(j) < ceiling + 0.3; j++) {
          const h = yAt(j)
          const wall = radius - distance + 0.055 * noise(x * 3.2 + h, z * 4.3 - h)
          const amount = Math.fround(Math.min(h - bottom, ceiling - h, wall))
          if (amount > next[j] && amount >= -0.24) {
            if (next[j] <= 0 && amount > 0) removed = true
            next[j] = amount
            changed = true
          }
        }
        if (!changed) continue
        const spans = []
        for (let j = 1; j < levels; j++)
          if ((next[j - 1] > 0) !== (next[j] > 0))
            spans.push(yAt(j - 1) + spacing * next[j - 1] / (next[j - 1] - next[j]))
        if (next[levels - 1] > 0) spans.push(Infinity)
        draft.spans[index] = spans
        changes.push({ base, index, next })
        for (let v = -2; v <= 1; v++) for (let u = -2; u <= 1; u++)
          if (i + u >= 0 && k + v >= 0 && i + u < width - 1 && k + v < depth - 1)
            dirty.add(Math.floor((i + u) / region) + (width - 1) / region * Math.floor((k + v) / region))
      }
    }
    const revision = this.revision
    return { draft, dirty, removed, apply: () => {
      if (this.revision !== revision) throw new Error('O terreno mudou durante o corte.')
      for (const { base, index, next } of changes) {
        this.field.set(next, base)
        this.spans[index] = draft.spans[index]
      }
      this.works.push(cut)
      if (dirty.size) this.revision++
      return dirty
    } }
  }

  updateColumn(i, k) {
    const a = sampleIndex(i, 0, k)
    const spans = []
    let prev = this.field[a]
    for (let j = 1; j < levels; j++) {
      const next = this.field[a + j]
      if (prev > 0 !== next > 0) spans.push(yAt(j - 1) + (spacing * prev) / (prev - next))
      prev = next
    }
    if (prev > 0) spans.push(Infinity)
    this.spans[columnIndex(i, k)] = spans
  }

  // Para cada coluna podem coexistir o piso de um túnel e o terreno
  // transitável vários metros acima dele. Nunca trocar de andar por engano.
  support(x, z, level, clearance = 1.14) {
    if (!Number.isFinite(level) || !Number.isFinite(x) || !Number.isFinite(z)) return NaN
    const fx = toX(x),
      fz = toZ(z)
    const i = Math.floor(fx),
      k = Math.floor(fz)
    if (i < 0 || k < 0 || i >= width - 1 || k >= depth - 1) return NaN
    let result = 0
    for (let q = 0; q < 4; q++) {
      const u = q & 1,
        v = q >> 1
      const w = (u ? fx - i : 1 - fx + i) * (v ? fz - k : 1 - fz + k)
      if (w < 1e-6) continue
      const spans = this.spans[columnIndex(i + u, k + v)]
      let found = false
      for (let b = 0; b < spans.length; b += 2) {
        const floor = spans[b]
        if (Math.abs(floor - level) > 0.44 || spans[b + 1] - floor < clearance) continue
        result += floor * w
        found = true
        break
      }
      if (!found) return NaN
    }
    return result
  }

  covered(x, y, z) {
    const i = Math.round(toX(x)),
      k = Math.round(toZ(z))
    if (i < 0 || k < 0 || i >= width || k >= depth) return false
    const spans = this.spans[columnIndex(i, k)]
    for (let m = 0; m < spans.length; m += 2) {
      if (y >= spans[m] && y < spans[m + 1]) return Number.isFinite(spans[m + 1])
    }
    return false
  }

  air(x, y, z) {
    const fx = toX(x),
      fy = toY(y),
      fz = toZ(z)
    const i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz)
    if (i < 0 || k < 0 || i >= width - 1 || k >= depth - 1 || j >= levels - 1) return y - surface(x, z)
    if (j < 0) return -1
    let amount = 0
    for (let q = 0; q < 4; q++) {
      const u = q & 1,
        v = q >> 1,
        ix = sampleIndex(i + u, j, k + v)
      const w = (u ? fx - i : 1 - fx + i) * (v ? fz - k : 1 - fz + k)
      amount += w * (this.field[ix] * (1 - fy + j) + this.field[ix + 1] * (fy - j))
    }
    return amount
  }

  cut(edit) {
    const { x, y, z, grade, heading, limit } = excavation(edit)
    const dx = Math.sin(heading),
      dz = Math.cos(heading)
    const dirty = new Set()
    const radius = 1.16
    const center = Math.max(y, limit)
    const start = Math.floor(toY(center - 0.55)),
      end = Math.ceil(toY(center + 2.47))
    for (let k = Math.floor(toZ(z - radius)); k <= Math.ceil(toZ(z + radius)); k++) {
      for (let i = Math.floor(toX(x - radius)); i <= Math.ceil(toX(x + radius)); i++) {
        const a = xAt(i) - x,
          b = zAt(k) - z
        const d = Math.hypot(a, b)
        if (d > radius + 0.19) continue
        const floor = Math.max(limit, y + (a * dx + b * dz) * grade)
        const ceiling = floor + 1.74 - 0.32 * (a * dz - b * dx) ** 2 + 0.059 * noise(xAt(i) * 4, zAt(k) * 4)
        const offset = sampleIndex(i, 0, k)
        let changed = false
        for (let j = start; j <= end; j++) {
          const h = yAt(j)
          const wall = radius - d + 0.072 * noise(xAt(i) * 3.7 + h * 2.14, zAt(k) * 3.4 - h * 3.2)
          const amount = Math.fround(Math.min(h - floor, ceiling - h, wall))
          if (amount <= this.field[offset + j] || amount < -0.35) continue
          changed = true
          this.field[offset + j] = amount
        }
        if (!changed) continue
        this.updateColumn(i, k)
        // Incluir as faces adjacentes e a amostra extra usada pelas normais.
        const columns = (width - 1) / region
        for (let b = -2; b <= 1; b++) {
          for (let a = -2; a <= 1; a++) {
            dirty.add(Math.floor((i + a) / region) + columns * Math.floor((k + b) / region))
          }
        }
      }
    }
    this.rampCuts++
    if (dirty.size) this.revision++
    return dirty
  }
}
