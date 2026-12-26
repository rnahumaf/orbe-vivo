import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBatch, VERTEX_STRIDE, buildWorldMeshes, emitirObjeto, MESH_TYPES } from '../public/mesh3d.js'
import { MAT_BASALT, MAT_GRANITE, MAT_QUARTZ, MAT_SANDSTONE, emitRock3D } from '../public/rocks3d.js'
import { rochas as rocks } from '../public/rocks3d.js'
import { create } from '../src/world.js'

test('Rochas 3D estocásticas: todas as 4 composições geológicas geram malhas válidas, distintas e assentadas no chão', () => {
  const expectedMats = [MAT_BASALT, MAT_SANDSTONE, MAT_QUARTZ, MAT_GRANITE]
  const counts = []

  for (let comp = 0; comp < rocks.length; comp++) {
    for (const size of [4, 6, 8]) {
      const batch = new MeshBatch(20000)
      emitRock3D(batch, { id: 100 + comp * 10 + size, type: 'pedra', x: 50, y: 80, composition: comp, size }, 42)
      assert.ok(batch.count >= 120, `rocha ${rocks[comp]} size=${size} deve ter geometria esculpida (>=120 verts), teve ${batch.count}`)
      assert.equal(batch.count % 3, 0, 'malha de rocha deve conter triângulos fechados')

      let minZ = Infinity,
        maxZ = -Infinity,
        foundMat = false
      for (let i = 0; i < batch.count; i++) {
        const off = i * VERTEX_STRIDE
        const x = batch.data[off],
          y = batch.data[off + 1],
          z = batch.data[off + 2]
        const nx = batch.data[off + 3],
          ny = batch.data[off + 4],
          nz = batch.data[off + 5]
        const mat = Math.floor(batch.data[off + 12] + 0.001)
        assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), 'vértices finitos')
        const nLen = Math.hypot(nx, ny, nz)
        assert.ok(nLen > 0.95 && nLen < 1.05, `normal unitária em ${rocks[comp]} (len=${nLen})`)
        minZ = Math.min(minZ, z)
        maxZ = Math.max(maxZ, z)
        if (mat === expectedMats[comp]) foundMat = true
      }
      assert.ok(minZ >= -0.05 && minZ <= 0.5, `rocha ${rocks[comp]} deve apoiar no solo (minZ=${minZ})`)
      assert.ok(maxZ >= 3.0, `rocha ${rocks[comp]} deve ter volume 3D real (maxZ=${maxZ})`)
      assert.ok(foundMat, `rocha ${rocks[comp]} deve emitir seu shader mineral dedicado (${expectedMats[comp]})`)
      if (size === 6) counts.push(batch.count)
    }
  }
  // Confirma que composições distintas produzem morfologias genuinamente diferentes
  assert.ok(new Set(counts).size >= 3, `composições distintas devem ter morfologias variadas (${counts.join(',')})`)
})

test('Cada tipo do catálogo tem malha finita e pode ultrapassar a capacidade inicial do lote', () => {
  for (const type of MESH_TYPES) {
    const batch = new MeshBatch(24)
    emitirObjeto(batch, { id: 7, type, x: 20, y: 30, camadas: 4, variante: 0 })
    assert.ok(batch.count >= 60, `${type} deve ter geometria 3D esculpida (>=60 vértices), teve ${batch.count}`)
    assert.equal(batch.count % 3, 0)
    for (let i = 0; i < batch.count; i++) {
      const off = i * VERTEX_STRIDE
      assert.ok(batch.data.subarray(off, off + VERTEX_STRIDE).every(Number.isFinite), `${type} vértice finito`)
      assert.ok(Math.abs(Math.hypot(...batch.data.subarray(off + 3, off + 6)) - 1) < 0.01, type)
    }
  }

  const s = create(42)
  const { lote, piso, itens } = buildWorldMeshes(s, { x: 65, y: -35, width: 220, height: 305 })
  assert.ok(piso > 0 && lote.count > piso + 2000)
  assert.ok(itens.some((o) => o.type === 'ruina'))
  assert.ok(itens.some((o) => o.type === 'monte'))
})
