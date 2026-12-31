import { Color } from 'three'
import { clamp, detail, mix, shore, smooth } from './valley.js'
import { bounds, columnIndex, depth, spacing, surface, width, xAt, zAt } from './subsoil.js'

const gray = new Color(0x34353a),
  feldspar = new Color(0xa29e93)
const ochre = new Color(0xb78744),
  rust = new Color(0x9b452d)
const sand = new Color(0xb4a58a)

// Indicadores de abundância relativa e de revestimento. Não são
// percentuais químicos medidos, nem uma escala universal de cor do solo.
function column(x, z, height, dx, dz = 0, upstream = 1) {
  const slope = Math.hypot(dx, dz)
  const coast = shore(x, z)
  const shoreBand = smooth(4, 0.35, Math.abs(coast))
  const weathering = 0.5 + 0.5 * detail(x * 0.25, z * 0.25, 4)
  const runoff = smooth(0, 4.5, Math.log(upstream))
  const drainage = clamp(0.31 + 0.25 * detail(x * 0.38, z * 0.32, 4) + 0.31 * shoreBand +
    0.51 * runoff - 0.09 * slope, 0, 1)
  const pale = clamp(0.26 + 0.16 * detail(x * 0.31, z * 0.33, 3), 0.08, 0.45)
  const damp = clamp(shoreBand * smooth(0.58, 0, height) +
    (0.48 * runoff + 0.29 * drainage * smooth(0.64, -1.22, height)) * smooth(1.2, 0.1, slope), 0, 1)
  const hematite = weathering * (1 - drainage)
  const goethite = weathering * drainage
  const rock = gray.clone().lerp(feldspar, pale * 0.39)
  const cover = rock
    .clone()
    .lerp(sand, 0.49 + 0.27 * shoreBand)
    .lerp(ochre, goethite * 0.94)
    .lerp(rust, hematite * 0.93)
    .multiplyScalar(1 - 0.47 * damp)
  // Camada delgada nas encostas, espessa nas zonas de acumulação.
  const mantle = (0.105 + 0.32 * weathering + 0.23 * shoreBand + 0.11 * runoff) * (1 - smooth(0.34, 1.25, slope))
  return { height, slope, dx, dz, mantle, rock, cover, hematite, goethite, pale, damp, shoreBand }
}

// D8 sobre o relevo anterior às escavações. Cada célula contribui para
// o vizinho com maior declive, até atingir a borda ou uma depressão.
function catchments(levels) {
  const cells = new Uint32Array(levels.length).fill(1)
  const order = Uint32Array.from(levels.keys()).sort((a, b) => levels[b] - levels[a])
  for (const n of order) {
    const i = n % width, k = Math.floor(n / width)
    if (!i || !k || i === width - 1 || k === depth - 1) continue
    let steepest = 0, target = n
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const neighbor = n + a + b * width
        const fall = (levels[n] - levels[neighbor]) * (a && b ? Math.SQRT1_2 : 1)
        if (fall > steepest) {
          steepest = fall
          target = neighbor
        }
      }
    }
    if (target !== n) cells[target] += cells[n]
  }
  return cells
}

// O datum é o topo anterior à escavação. Não refazer uma capa de solo
// no fundo de cada corte. A amostragem discreta segue a grade do relevo.
export class Geology {
  constructor() {
    const data = (this.columns = new Array(width * depth))
    const levels = new Float32Array(width * depth)
    for (let k = 0; k < depth; k++)
      for (let i = 0; i < width; i++) {
        levels[columnIndex(i, k)] = surface(xAt(i), zAt(k))
      }
    const flow = catchments(levels)
    for (let k = 0; k < depth; k++)
      for (let i = 0; i < width; i++) {
        const west = Math.max(i - 1, 0),
          east = Math.min(width - 1, i + 1)
        const back = Math.max(k - 1, 0),
          front = Math.min(depth - 1, k + 1)
        const dx = (levels[columnIndex(east, k)] - levels[columnIndex(west, k)]) / ((east - west) * spacing)
        const dz = (levels[columnIndex(i, front)] - levels[columnIndex(i, back)]) / ((front - back) * spacing)
        const v = columnIndex(i, k)
        data[v] = column(xAt(i), zAt(k), levels[v], dx, dz, flow[v])
      }
  }
  at(x, z) {
    const i = Math.round((x - bounds.left) / spacing),
      k = Math.round((z - bounds.back) / spacing)
    if (i < 0 || k < 0 || i >= width || k >= depth) return column(x, z, surface(x, z), 0)
    return this.columns[columnIndex(i, k)]
  }
  material(x, y, z) {
    const c = this.at(x, z)
    const burial = Math.max(0, c.height - y)
    const buried = burial >= c.mantle
    const cover = smooth(0, 0.054, c.mantle - burial)
    return {
      host: buried ? 'basalto' : c.shoreBand > 0.55 ? 'cascalho lacustre' : 'sedimento de encosta',
      depth: burial,
      cover,
      thickness: c.mantle,
      tint: c.rock.clone().lerp(c.cover, cover).getHex(),
      minerals: buried
        ? ['plagioclásio', 'piroxênio', 'olivina', 'magnetita']
        : ['fragmentos de basalto', 'plagioclásio', c.hematite > c.goethite ? 'hematita' : 'goethita'],
    }
  }
  clast(x, z, size) {
    const c = this.at(x, z)
    // O transporte e as fraturas também afetam a forma. O mesmo basalto
    // pode ser um seixo rolado no lago ou uma lasca angular no talude.
    const rounded = c.shoreBand * smooth(0.56, 0.14, size)
    const rind = c.mantle * smooth(1.2, 0.08, size)
    return {
      host: 'basalto',
      rounded,
      tint: c.rock
        .clone()
        .lerp(c.cover, clamp(rind, 0, 0.65))
        .getHex(),
      aspect: mix(0.87, 0.57, rounded),
    }
  }
}
