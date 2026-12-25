import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBatch, VERTEX_STRIDE, buildWorldMeshes, emitFurniture3D } from '../public/mesh3d.js'
import { MAT_BASALT, MAT_GRANITE, MAT_QUARTZ, MAT_SANDSTONE, emitRock3D } from '../public/rocks3d.js'
import { rocks } from '../public/nature.js'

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

test('Objetos 3D esculpidos (mobília, chafariz, poste, banco, tronco e itens) geram geometria rica além de caixas simples', () => {
  const sculptedTypes = [
    'mesa',
    'cadeira',
    'cama',
    'armario',
    'bau',
    'estante',
    'fogao',
    'bancada',
    'luminaria',
    'escultura',
    'fonte',
    'tronco',
    'banco',
    'poste',
    'quartzo',
    'farinha',
    'mel',
    'refeicao',
    'vela',
    'vidro',
    'tecido',
    'argila',
  ]
  for (const type of sculptedTypes) {
    const batch = new MeshBatch(20000)
    emitFurniture3D(batch, { id: 7, type, x: 20, y: 30, facing: 'E' }, 0)
    assert.ok(batch.count >= 60, `${type} deve ter geometria 3D esculpida (>=60 vértices), teve ${batch.count}`)
    assert.equal(batch.count % 3, 0)
    for (let i = 0; i < batch.count; i++) {
      const off = i * VERTEX_STRIDE
      assert.ok(Number.isFinite(batch.data[off]) && Number.isFinite(batch.data[off + 2]), `${type} vértice finito`)
    }
  }

  // Confirma integração completa via buildWorldMeshes incluindo pedra, fonte e tronco
  const worldBatch = new MeshBatch(60000)
  const total = buildWorldMeshes(
    worldBatch,
    [
      { id: 1, type: 'pedra', x: 10, y: 10, composition: 0, size: 7 },
      { id: 2, type: 'pedra', x: 30, y: 10, composition: 1, size: 6 },
      { id: 3, type: 'pedra', x: 50, y: 10, composition: 2, size: 7 },
      { id: 4, type: 'pedra', x: 70, y: 10, composition: 3, size: 8 },
      { id: 5, type: 'fonte', x: 90, y: 10 },
      { id: 6, type: 'tronco', x: 110, y: 10 },
    ],
    { worldSeed: 42 },
  )
  assert.ok(total > 2000, `buildWorldMeshes deve emitir rochas 3D + fonte + tronco (${total} verts)`)
})
