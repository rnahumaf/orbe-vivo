import test from 'node:test'
import assert from 'node:assert/strict'
import { earthwork, packCut, unpackCut } from '../nival3d/earthworks.js'
import { emptyLab, recordWork, recordTrail } from '../nival3d/laboratory.js'
import { soilStore } from '../nival3d/excavation.js'
import { spacing } from '../nival3d/subsoil.js'
import { validCall } from '../nival3d/protocol.js'

const channel = { modo: 'canal', x1: 1, z1: -8.6, x2: 6.4, z2: -8.6, fundo1: -0.23, fundo2: -0.42, largura: 1.25 }
const tunnel = { modo: 'tunel', x1: 9, z1: -5.65, x2: 12.9, z2: -4.65, fundo1: 0.53, fundo2: -0.42, largura: 1.94 }

function cut({ ground, water }, args) {
  const plan = ground.planCut(args)
  assert.ok(plan.dirty.size > 0)
  plan.apply()
  water.rebuild(ground)
}

function balance(water) {
  const volume = water.cells.reduce((sum, c) => sum + c.h * spacing ** 2, 0)
  assert.ok(water.cells.every(c => c.h >= -1e-9 && c.floor + c.h <= c.roof + 1e-9))
  assert.ok(Math.abs(volume - water.transferred) < 1e-8)
  assert.ok(Math.abs(volume + water.extra + water.capacity * water.source.head) < 1e-8)
}

test('contrato métrico com limites de alcance, declividade, altura, largura e proteção da base', () => {
  for (const args of [channel, tunnel]) {
    assert.ok(validCall({ name: 'cavar', args }))
    assert.deepEqual(unpackCut(packCut(args)), args)
  }
  for (const invalid of [{ modo: 'ponte' }, { x2: 22 }, { fundo1: 6 }, { largura: 0.5 }, { z1: -14, z2: -14 },
    { fundo1: NaN }, { x1: 0, z1: 0, x2: 2, z2: 1 }, { modo: 'tunel' }, { x2: 1 }, { x1: 25, x2: 25.5 }])
    assert.equal(earthwork({ ...channel, ...invalid }), null)
  assert.equal(validCall({ name: 'cavar', args: { ...channel, livre: true } }), false)
})

test('túnel oblíquo conserva teto e piso distintos, sem alagar vazios isolados', () => {
  const soil = soilStore([])
  const { ground, water } = soil
  const top = ground.topAt(tunnel.x2, tunnel.z2)
  cut(soil, tunnel)
  assert.equal(ground.topAt(tunnel.x2, tunnel.z2), top)
  assert.ok(ground.air(tunnel.x2, tunnel.fundo2 + 1, tunnel.z2) > 0)
  assert.ok(ground.air(tunnel.x2, tunnel.fundo2 + 2.1, tunnel.z2) < 0)
  assert.ok(Math.abs(ground.support(tunnel.x2, tunnel.z2, tunnel.fundo2) - tunnel.fundo2) < 0.05)
  water.advance(10)
  assert.ok(!water.hasPath && water.sleeping && !water.transferred)
  assert.equal(ground.rampCuts, 0)
})

test('uma soleira interrompe o escoamento até ser rebaixada, sem saltar ao fundo da ravina', () => {
  const soil = soilStore([])
  const { water } = soil
  cut(soil, { ...channel, x2: 3.5, fundo2: 0.19 })
  cut(soil, { ...channel, x1: 3.5, fundo1: 0.19 })
  water.advance(25, 750)
  assert.ok(water.transferred > 0)
  assert.equal(water.hasPath, false)
  assert.equal(water.canyonVolume, 0)
  balance(water)
  cut(soil, { ...channel, x1: 2.1, x2: 5.3 })
  assert.equal(water.hasPath, true)
  assert.equal(water.reached, false)
  water.advance(0.5, 15)
  assert.ok(water.flow > 0 && !water.reached)
  water.advance(20, 600)
  assert.ok(water.reached && water.canyonVolume > 0)
  balance(water)
})

test('o relógio físico é independente do FPS e preserva água e cortes ao reabrir o mundo', async () => {
  const lab = recordWork(emptyLab(), channel, 1000)
  assert.equal(recordWork(lab, channel, 1001), undefined)
  const next = recordTrail(lab, [[2, 0.32, -2]], { cuts: 0 })
  assert.deepEqual(lab.works, next.works)
  const live = soilStore([]), opened = soilStore([])
  cut(live, channel)
  for (let i = 0; i < 1200; i++) live.water.advance(1 / 60)
  await opened.restore(next.works, 21000)
  assert.deepEqual(opened.water.report(), live.water.report())
  assert.equal(opened.water.report().direcao, 'do lago para o cânion')
  assert.ok(Math.abs(opened.water.canyonVolume - live.water.canyonVolume) < 0.01)
  assert.ok(Math.abs(opened.water.source.head - live.water.source.head) < 0.001)
  assert.ok(live.water.canyonVolume > 0.05)
  assert.ok(live.water.source.head < 0)
  balance(live.water)
  const later = soilStore([])
  await later.restore(next.works, 86401000)
  assert.ok(later.water.sleeping && later.water.reached)
  assert.ok(later.water.canyonVolume > live.water.canyonVolume)
  assert.equal(later.water.flow, 0)
  assert.equal(later.water.report().direcao, null)
  balance(later.water)
})
