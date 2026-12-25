import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBatch, VERTEX_STRIDE } from '../public/mesh3d.js'
import {
  MAT_AMPHIBIAN,
  MAT_FEATHER,
  MAT_FUR,
  MAT_REPTILE,
  MAT_WING_IRID,
  emitFauna3D,
  faunaSpeciesInfo,
} from '../public/fauna3d.js'

test('Fauna 3D articulada: todas as 5 famílias geram malhas biológicas válidas e animam em tempo real', () => {
  const cases = [
    { family: 'ave', mat: MAT_FEATHER, moving: { _flying: true, _alt: 13.5, _spd: 9, _yaw: 0.4, _bank: 0.25 }, resting: { _flying: false, _alt: 0, _spd: 0, _yaw: 0.4 } },
    { family: 'inseto', mat: MAT_WING_IRID, moving: { _resting: false, _alt: 3.2, _spd: 6, _yaw: -0.7 }, resting: { _resting: true, _alt: 0, _spd: 0, _yaw: -0.7 } },
    { family: 'anfibio', mat: MAT_AMPHIBIAN, moving: { _alt: 0, _spd: 4, _yaw: 1.1 }, resting: { _alt: 0, _spd: 0, _yaw: 1.1 } },
    { family: 'reptil', mat: MAT_REPTILE, moving: { _alt: 0, _spd: 5, _yaw: 2.2 }, resting: { _alt: 0, _spd: 0, _yaw: 2.2 } },
    { family: 'roedor', mat: MAT_FUR, moving: { _alt: 0, _spd: 7, _yaw: -1.6 }, resting: { _alt: 0, _spd: 0, _yaw: -1.6 } },
  ]

  for (const c of cases) {
    for (const [label, extra] of [['moving', c.moving], ['resting', c.resting]]) {
      const a = { id: 17, family: c.family, x: 120, y: 140, ...extra }
      const sp = faunaSpeciesInfo(a)
      assert.ok(sp.name.length > 3, `${c.family} deve ter nome de espécie`)

      const b0 = new MeshBatch(8000)
      const b1 = new MeshBatch(8000)
      emitFauna3D(b0, a, 0.1)
      emitFauna3D(b1, a, 0.35)

      assert.ok(b0.count >= 60, `${c.family} (${label}) deve gerar malha 3D articulada (>=60 verts), teve ${b0.count}`)
      assert.equal(b0.count % 3, 0)
      let foundMat = false
      let movedDiff = 0
      for (let i = 0; i < b0.count; i++) {
        const off = i * VERTEX_STRIDE
        const x = b0.data[off],
          y = b0.data[off + 1],
          z = b0.data[off + 2]
        const nx = b0.data[off + 3],
          ny = b0.data[off + 4],
          nz = b0.data[off + 5]
        const mat = Math.floor(b0.data[off + 12] + 0.001)
        assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))
        const nLen = Math.hypot(nx, ny, nz)
        assert.ok(nLen > 0.94 && nLen < 1.06, `${c.family} normal unitária (len=${nLen})`)
        if (mat === c.mat) foundMat = true
        if (i < b1.count) {
          movedDiff +=
            Math.abs(b1.data[off] - x) + Math.abs(b1.data[off + 1] - y) + Math.abs(b1.data[off + 2] - z)
        }
      }
      assert.ok(foundMat, `${c.family} deve emitir seu material biológico (${c.mat})`)
      if (label === 'moving') {
        assert.ok(movedDiff > 0.25, `${c.family} em movimento deve articular asas/pernas/cauda entre t=0.1 e t=0.35 (diff=${movedDiff})`)
      }

      // Escala biológica real relativa à barra de 1 m (16 px = 1 m): NUNCA aves do tamanho de bicicletas!
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity
      for (let i = 0; i < b0.count; i++) {
        const off = i * VERTEX_STRIDE
        const vx = b0.data[off],
          vy = b0.data[off + 1]
        if (vx < minX) minX = vx
        if (vx > maxX) maxX = vx
        if (vy < minY) minY = vy
        if (vy > maxY) maxY = vy
      }
      const span = Math.max(maxX - minX, maxY - minY)
      const maxAllowed = { ave: 4.8, inseto: 2.5, anfibio: 2.5, reptil: 4.3, roedor: 3.3 }[c.family]
      assert.ok(
        span >= 0.7 && span <= maxAllowed,
        `${c.family} (${label}) fora de escala biológica (span=${span.toFixed(2)}, máx=${maxAllowed})`,
      )
    }
  }
})
