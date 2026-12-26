import { buildWorldMeshes, emitirObjeto, MeshBatch, VERTEX_STRIDE } from '../public/mesh3d.js'
import { alcanceVisual, clamp } from '../public/land.js'
import { sky } from '../public/environment.js'
import { png } from './png.js'

// Câmera de bordo. Projeta os mesmos triângulos do mapa com profundidade
// por pixel, sem precisar de WebGL ou de uma janela aberta no servidor.
export function photograph(s, camera) {
  const width = 192, height = 120, focal = 116, horizon = 42
  const data = new Uint8ClampedArray(width * height * 4)
  const depth = new Float32Array(width * height).fill(Infinity)
  const far = alcanceVisual(s, camera), light = sky(s)
  const gain = 0.15 + light.sol * light.luz
  for (let i = 0; i < depth.length; i++)
    data.set([140 * gain, 192 * gain, 212 * gain, 255], i * 4)
  const lote = new MeshBatch()
  lote.origin = camera
  const { rotores } = buildWorldMeshes(s, {
    x: camera.x - far, y: camera.y - far, width: far * 2, height: far * 2,
  }, false, null, lote)
  for (const o of rotores) emitirObjeto(lote, o, { seed: s.seed, tempo: s.t, vento: light.vento })
  const u = Math.cos(camera.angle), v = Math.sin(camera.angle), d = lote.data
  const project = (i) => {
    const dx = d[i], dy = d[i + 1], z = dx * u + dy * v
    return [width / 2 + focal * (dy * u - dx * v) / z, horizon + focal * (camera.z + 3 - d[i + 2]) / z, z]
  }
  const n = VERTEX_STRIDE
  for (let i = 0; i < lote.count * n; i += n * 3) {
    const [ax, ay, a] = project(i), [bx, by, b] = project(i + n), [cx, cy, c] = project(i + 2 * n)
    if (Math.min(a, b, c) <= 0.1) continue
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (Math.abs(det) < 0.001) continue
    const maxX = Math.min(width - 1, Math.max(ax, bx, cx)), maxY = Math.min(height - 1, Math.max(ay, by, cy))
    const shade = gain * (0.5 + clamp(d[i + 5] + d[i + 4] * 0.4, 0, 1))
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= maxY; y++) {
      for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= maxX; x++) {
        const p = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det
        const q = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det
        if (p < 0 || q < 0 || p + q > 1) continue
        const k = y * width + x, z = 1 / (p / a + q / b + (1 - p - q) / c)
        if (z >= depth[k] || z > far) continue
        depth[k] = z
        const haze = (z / far) ** 2
        for (let j = 0; j < 3; j++)
          data[4 * k + j] = d[i + 8 + j] * 255 * shade * (1 - haze) + haze * (205 - j * 23) * gain
      }
    }
  }
  return 'data:image/png;base64,' + png({ width, height, data })
}
