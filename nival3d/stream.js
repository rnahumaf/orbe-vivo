import * as T from 'three'
import { spacing, width } from './subsoil.js'

// Cada canto é compartilhado pelas colunas molhadas do mesmo andar.
// A superfície segue a queda do leito e termina na frente de molhamento.
const half = spacing / 2
const corners = [[-1, -1], [-1, 1], [1, 1], [1, -1]]

function meshData(basin) {
  const geometry = new T.BufferGeometry()
  const count = basin.cells.length
  const position = new T.BufferAttribute(new Float32Array(count * 12), 3).setUsage(T.DynamicDrawUsage)
  const motion = new T.BufferAttribute(new Float32Array(count * 12), 3).setUsage(T.DynamicDrawUsage)
  const index = new T.BufferAttribute(new Uint32Array(count * 6), 1).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('current', motion)
  geometry.setIndex(index)
  const rows = basin.cells.map(cell => corners.map(([dx, dz]) => {
    const neighbors = [cell]
    let lake = false
    for (const n of [cell.n + dx, cell.n + dz * width, cell.n + dx + dz * width]) {
      if (basin.shore.has(n) && cell.roof > 0) lake = true
      for (const next of basin.columns[n] ?? []) {
        if (next.connected && next.roof > cell.floor && next.floor < cell.roof) neighbors.push(next)
      }
    }
    return { neighbors, lake, x: cell.x + dx * half, z: cell.z + dz * half }
  }))
  function update() {
    let draw = 0
    for (let i = 0; i < count; i++) {
      const c = basin.cells[i]
      if (c.h < 0.0005) continue
      const v = i * 4
      for (let j = 0; j < 4; j++) {
        const corner = rows[i][j]
        let height = 0, samples = 0
        for (const other of corner.neighbors) {
          if (other.h < 0.0005) continue
          height += other.floor + other.h
          samples++
        }
        const y = corner.lake ? basin.source.head : Math.min(c.roof, height / samples + 0.009)
        position.setXYZ(v + j, corner.x, y, corner.z)
        const scale = 3 / Math.max(0.015, c.h)
        motion.setXYZ(v + j, c.vx * scale, c.vz * scale, corner.lake ? 1 : c.h)
      }
      index.setXYZ(draw, v, v + 1, v + 2)
      index.setXYZ(draw + 3, v, v + 2, v + 3)
      draw += 6
    }
    geometry.setDrawRange(0, draw)
    index.needsUpdate = position.needsUpdate = motion.needsUpdate = true
  }
  return { geometry, update }
}

export function stream(scene, lake, basin) {
  const material = new T.ShaderMaterial({
    uniforms: lake.material.uniforms,
    vertexShader: lake.material.vertexShader,
    fragmentShader: lake.material.fragmentShader,
    defines: { STREAM: 1 },
    side: T.DoubleSide,
  })
  let mesh, data, cells, version
  return () => {
    if (version === basin.version) return
    version = basin.version
    lake.position.y = basin.source.head
    if (!basin.cells.length) return
    if (cells !== basin.cells) {
      cells = basin.cells
      data = meshData(basin)
      if (mesh) {
        mesh.geometry.dispose()
        mesh.geometry = data.geometry
      } else {
        mesh = new T.Mesh(data.geometry, material)
        mesh.frustumCulled = false
        mesh.renderOrder = 2
        scene.add(mesh)
      }
    }
    data.update()
  }
}
