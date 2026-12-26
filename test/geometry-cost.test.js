import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { MeshBatch, Montagem, VERTEX_STRIDE } from '../public/geometria.js'
import { robo3D } from '../public/robo3d.js'

function pose(i, distant = false) {
  const body = { x: 1441.375 + i * 0.09375, y: -722.125 + i * 0.0625, z: 8.25 + i * 0.001,
    angle: 0.832 + i * 0.0125, pitch: -0.029 + i * 0.0002, roll: 0.037 - i * 0.0001,
    spinL: i * 0.09, spinR: i * 0.12, items: [], dust: 0.17, bagWorn: true }
  return { body, t: 12.5 + i / 60, other: distant, distant, plan: { kind: 'deslocamento' } }
}

function poses() {
  const first = pose(0), working = pose(13), loaded = pose(78), grip = pose(22), indoors = pose(19), flat = pose(90)
  working.plan.kind = 'escavação'
  working.body.oxidacao = 53
  working.attention = { x: 1442, y: -716 }
  loaded.body.items = [{ type: 'fio', variant: 3, pinca: 1 }, { type: 'platina', pinca: 2 }, { type: 'sucata' }]
  loaded.body.dust = 0.46
  grip.body.bagWorn = false
  grip.body.grasp = { x: 1444.13, y: -712.48, z: 7.11, start: grip.t - 0.11 }
  indoors.body.inside = { id: 3 }
  indoors.body.desligado = true
  flat.body.pitch = flat.body.roll = 0
  flat.body.angle = Math.PI / 2
  return [first, working, loaded, grip, indoors, flat, pose(61, true)]
}

// Referências dos buffers Float32 da versão f61f44a, antes de compartilhar
// ângulos e pontos. O resumo cobre posição, normal, UV, cor, material e oclusão.
const reference = [
  [8004, 'daac3aa17d9c60175b408b1aa1a6690ebce31da82d62dbc278420bdf9c1a06d2'],
  [8220, '53e2dae4dba01d4910dcb8aa545fbf6671d9872cc14afb5fd9b180efb7e0c651'],
  [9828, 'abcee1e00d182d456ef512685bc462e2bccca3ad6d68eba51d4811573ecd37b3'],
  [7824, '40c0209beca2237d312241ddb4c400f34f4679b08c6db4b1aca2c1896d48809f'],
  [8004, '4aa273df6bdb46bf968fedccf9d052806c49628a2d84b3150a1551b33b4e1964'],
  [8004, '7d8d11f3e85400d74f29a1f471468388a71d88177b167013c3c8dffd12756afd'],
  [4068, 'd759e8a440a4031630a4813b59f51554280cb43113cb200a9d917a9147f6a0a8'],
]

test('Movimento, trabalho, carga, pinça, abrigo, piso plano e orbe distante preservam cada vértice', () => {
  const batch = new MeshBatch(1000)
  batch.origin = { x: 1024, y: -1024 }
  const ranges = poses().map((state) => {
    const start = batch.count
    robo3D(batch, state, state.body)
    return { start, end: batch.count }
  })
  for (const [i, { start, end }] of ranges.entries()) {
    const vertices = batch.data.subarray(start * VERTEX_STRIDE, end * VERTEX_STRIDE)
    assert.equal(end - start, reference[i][0])
    assert.equal(createHash('sha256').update(vertices).digest('hex'), reference[i][1], 'Pose ' + i)
  }
})

test('Tubo aberto fora da faixa de cache e esfera com faixas ímpares preservam a geometria', () => {
  const batch = new MeshBatch()
  const m = new Montagem(batch, -9, 14, 1.8, 2.4)
  m.tubo([3, 5, 0], [-2, 1, 8], 0.27, 0x223344, 37, 1, 0.55, true)
  m.esfera(1, 2, 3, 0.5, 0.8, 0.2, 0xeeee99, 1, 7, 5)
  assert.equal(batch.count, 390)
  const vertices = batch.data.subarray(0, batch.count * VERTEX_STRIDE)
  assert.equal(createHash('sha256').update(vertices).digest('hex'), 'fb68eb0a1fc2ea127a0dd54fbd8e5128b779171cdf2b1e97d5dbf04d6ee253f7')
})

test('Uma nova pose reaproveita os ângulos das divisões regulares', (t) => {
  const batch = new MeshBatch()
  const first = pose(0), next = pose(1)
  robo3D(batch, first, first.body)
  const sin = t.mock.method(Math, 'sin'), cos = t.mock.method(Math, 'cos')
  batch.reset()
  robo3D(batch, next, next.body)
  assert.equal(batch.count, 8004)
  // Evite limites de tempo dependentes da máquina. Antes eram 4.790 chamadas.
  assert.ok(sin.mock.callCount() + cos.mock.callCount() < 400)
})
