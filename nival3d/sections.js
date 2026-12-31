import { triTable } from 'three/addons/objects/MarchingCubes.js'
import { width, depth, levels, region, sampleIndex, xAt, yAt, zAt } from './subsoil.js'

const columns = (width - 1) / region
export const sectionCount = columns * ((depth - 1) / region)
const stride = width * levels
// Marching Cubes numera os cantos no plano XY da frente e depois no de trás.
// Sempre interpolar a partir da ponta de menor índice, inclusive nas bordas.
const corners = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
]
const edges = [
  [0, 0],
  [1, 1],
  [3, 0],
  [0, 1],
  [4, 0],
  [5, 1],
  [7, 0],
  [4, 1],
  [0, 2],
  [1, 2],
  [2, 2],
  [3, 2],
]
const steps = [levels, 1, stride]

function difference(field, n, axis, coordinate, max) {
  const step = steps[axis]
  if (coordinate === 0) return 2 * (field[n + step] - field[n])
  if (coordinate === max) return 2 * (field[n] - field[n - step])
  return field[n + step] - field[n - step]
}

// A malha física de uma região inclui todas as suas camadas. As normais
// usam amostras do volume inteiro para concordar com as regiões vizinhas.
export class Sections {
  constructor(ground) {
    this.ground = ground
    this.edges = new Int32Array((region + 1) ** 2 * levels * 4)
  }
  build(id) {
    if (!Number.isInteger(id) || id < 0 || id >= sectionCount) throw new RangeError('Região inválida.')
    const field = this.ground.field
    const left = (id % columns) * region,
      back = Math.floor(id / columns) * region
    const cache = this.edges.fill(-1)
    const positions = [],
      normals = [],
      indices = []
    function vertex(i, j, k, edge) {
      const [origin, axis] = edges[edge]
      const [u, v, w] = corners[origin]
      const x = i + u,
        y = j + v,
        z = k + w
      const a = sampleIndex(x, y, z),
        b = a + steps[axis]
      const ratio = field[a] / (field[a] - field[b])
      const dx = axis === 0 ? 1 : 0,
        dy = axis === 1 ? 1 : 0,
        dz = axis === 2 ? 1 : 0
      // A superfície pode coincidir com um canto. Compartilhar um único
      // vértice entre as arestas incidentes elimina faces de área zero.
      const t = ratio < 1e-5 ? 0 : ratio > 1 - 1e-5 ? 1 : ratio
      const corner = t === 0 || t === 1
      const end = t === 1 ? 1 : 0
      const address =
        (((z - back + end * dz) * (region + 1) + x - left + end * dx) * levels + y + end * dy) * 4 +
        (corner ? 3 : axis)
      const prior = cache[address]
      if (prior !== -1) return prior
      const index = positions.length / 3
      positions.push(xAt(x + t * dx), yAt(y + t * dy), zAt(z + t * dz))
      const slope = 2 * (field[b] - field[a])
      const nx =
        dx && !corner
          ? slope
          : (1 - t) * difference(field, a, 0, x, width - 1) + t * difference(field, b, 0, x + dx, width - 1)
      const ny =
        dy && !corner
          ? slope
          : (1 - t) * difference(field, a, 1, y, levels - 1) + t * difference(field, b, 1, y + dy, levels - 1)
      const nz =
        dz && !corner
          ? slope
          : (1 - t) * difference(field, a, 2, z, depth - 1) + t * difference(field, b, 2, z + dz, depth - 1)
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      normals.push(nx / length, ny / length, nz / length)
      cache[address] = index
      return index
    }
    for (let k = back; k < back + region; k++) {
      for (let i = left; i < left + region; i++) {
        const base = sampleIndex(i, 0, k)
        for (let j = 0; j < levels - 1; j++) {
          const a = base + j,
            b = a + stride
          const mask =
            (field[a] > 0 ? 1 : 0) |
            (field[a + levels] > 0 ? 2 : 0) |
            (field[a + levels + 1] > 0 ? 4 : 0) |
            (field[a + 1] > 0 ? 8 : 0) |
            (field[b] > 0 ? 16 : 0) |
            (field[b + levels] > 0 ? 32 : 0) |
            (field[b + levels + 1] > 0 ? 64 : 0) |
            (field[b + 1] > 0 ? 128 : 0)
          if (mask === 0 || mask === 255) continue
          for (let c = mask * 16; triTable[c] !== -1; c += 3) {
            const p = vertex(i, j, k, triTable[c]),
              q = vertex(i, j, k, triTable[c + 1]),
              r = vertex(i, j, k, triTable[c + 2])
            if (p !== q && q !== r && r !== p) indices.push(p, q, r)
          }
        }
      }
    }
    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      indices: new Uint16Array(indices),
    }
  }
}
