import test from 'node:test'
import assert from 'node:assert/strict'
import { cell, tile } from '../public/land.js'
import { MeshBatch, VERTEX_STRIDE, buildWorldMeshes, rememberedCell, visibleObjects } from '../public/mesh3d.js'
import { paisagemLocal } from '../public/landscape.js'

const bounds = { x: 192, y: 144, width: 47, height: 47 }
function scene() {
  const old = { id: 1, type: 'turbina_eolica', x: 204, y: 156, observedAt: 2, observedZ: 5, observedWind: 9 }
  const key = cell(200, 152)
  return {
    body: { x: 112, y: 156 }, seed: 42, t: 90, visionRadius: 66, visor: false,
    known: { [key]: { at: 2, soil: 'crosta', elevation: 3.5, umidade: 0.5 } },
    seen: { 1: old }, items: [{ ...old, x: 215 }, { id: 2, type: 'chapa', x: 226, y: 158 }],
    tiles: { [tile(204, 156)]: true }, tracks: {}, soil: {}, drift: {},
  }
}
const vertices = (batch) => batch.data.slice(0, batch.count * VERTEX_STRIDE)

test('o observador vê a própria lembrança e volta a ver o objeto atual ao se aproximar', () => {
  const s = scene()
  assert.deepEqual(visibleObjects(s), [s.seen[1]])
  assert.deepEqual(visibleObjects({ ...s, visor: true }), s.items)
  assert.ok(rememberedCell(s, 204, 156))
  s.body.x = 197
  assert.deepEqual(visibleObjects(s), s.items)
  assert.deepEqual(visibleObjects(s, true), [s.seen[1]])
  assert.equal(rememberedCell(s, 204, 156), false)
  s.body.desligado = true
  assert.deepEqual(visibleObjects(s), [s.seen[1]])
})

test('o relevo e a turbina lembrados não acompanham alterações remotas ou a passagem do tempo', () => {
  for (const memory of [false, true]) {
    const s = scene()
    const first = buildWorldMeshes(s, bounds, memory)
    assert.equal(first.rotores.length, 0)
    assert.equal(first.lote.data[first.piso * VERTEX_STRIDE + 2], 5)
    s.t += 45
    s.items[0].x += 10
    s.soil[cell(200, 152)] = 'canteiro'
    s.drift[cell(200, 152)] = 120
    const next = buildWorldMeshes(s, bounds, memory)
    assert.deepEqual(vertices(next.lote), vertices(first.lote))
    s.body.x = 190
    assert.equal(buildWorldMeshes(s, bounds).rotores.length, 1)
  }
})

test('a malha carrega a foto de uma região fora da janela ativa e atualiza as bordas em cache', () => {
  const s = scene()
  s.tiles = {}
  const batch = new MeshBatch(100)
  batch.blocks = new Map()
  batch.origin = { x: 0, y: 0 }
  buildWorldMeshes(s, bounds, false, null, batch)
  assert.equal(batch.data[2], 3.5)
  s.known[cell(200, 152)].elevation = 4.25
  buildWorldMeshes(s, bounds, false, null, batch)
  assert.equal(batch.data[2], 4.25)
  assert.equal(buildWorldMeshes(s, bounds, true).piso, 6)
  const both = { ...bounds, width: 95 }
  s.known[cell(232, 152)] = { soil: 'areia', elevation: 5 }
  const edge = s.known[cell(240, 152)] = { soil: 'areia', elevation: 6 }
  for (const elevation of [6, 8]) {
    edge.elevation = elevation
    const { piso } = buildWorldMeshes(s, both, false, null, batch)
    const heights = []
    for (let i = 0; i < piso * VERTEX_STRIDE; i += VERTEX_STRIDE)
      if (batch.data[i] === 240 && batch.data[i + 1] === 152) heights.push(batch.data[i + 2])
    assert.deepEqual(heights, [elevation, elevation, elevation])
  }
})

test('ao mudar a distância do visor, o cascalho em cache coincide com uma montagem nova', () => {
  const s = { ...scene(), visor: true, items: [] }
  const batch = new MeshBatch(100)
  batch.blocks = new Map()
  batch.origin = { x: 0, y: 0 }
  batch.pebbles = []
  s.body.x = 8
  buildWorldMeshes(s, bounds, false, null, batch)
  assert.equal(batch.pebbles.length, 0)
  s.body.x = 206
  buildWorldMeshes(s, bounds, false, null, batch)
  assert.ok(batch.pebbles.length > 0)
  const fresh = new MeshBatch(100)
  fresh.origin = batch.origin
  fresh.pebbles = []
  buildWorldMeshes(s, bounds, false, null, fresh)
  assert.deepEqual(batch.pebbles, fresh.pebbles)
  assert.deepEqual(vertices(batch), vertices(fresh))
})

function surface() {
  let pixels
  const target = {
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData(image) { pixels = image.data },
  }
  const render = paisagemLocal({
    width: 48, height: 48,
    getContext: () => ({ fillRect() {}, drawImage() {} }),
    ownerDocument: { createElement: () => ({ getContext: () => target }) },
  })
  const moving = new MeshBatch(3)
  return (batch, frame, changed = true) => {
    render({ centro: { x: 0, y: 0 }, largura: 48, altura: 48, inicioRobo: 0,
      atmosfera: { dia: 1, sol: [0, 0] }, ...frame }, batch, moving, changed)
    return pixels.slice()
  }
}

test('sem WebGL, um triângulo que cruza o plano próximo mantém a porção visível do visor', () => {
  const draw = surface(), batch = new MeshBatch(3)
  batch.face([-1, -3, -1], [1, -3, -1], [0, 1, 1], null, 0x886644)
  const visor = { lente: [22, 0, 0], camera: [1, 0, 0, 1], sensor: [0, 0, 66] }
  const front = draw(batch, visor)
  assert.ok(front[(24 * 48 + 24) * 4] > 0)
  assert.deepEqual(draw(batch, { ...visor, sensor: [200, 0, 66] }), front)
  batch.reset()
  batch.face([-1, 2, -1], [1, 2, -1], [0, 1, 1], null, 0x886644)
  assert.ok(draw(batch, visor).every((x) => x === 0))
})

test('o escurecimento local acompanha o sensor sem mover a câmera nem refazer a geometria', () => {
  const draw = surface(), batch = new MeshBatch(3)
  batch.face([-2, -1, 0], [2, -1, 0], [0, 2, 0], null, 0x664422)
  const frame = { lente: [48, 0, 48], camera: [1, 0, 1, 0] }
  const sample = (x) => draw(batch, { ...frame, sensor: [x, 0, 66] }, x === 0)[(24 * 48 + 24) * 4]
  const bright = sample(0)
  assert.ok(bright > 0)
  assert.ok(Math.abs(sample(74) - bright * 0.75) <= 1)
  assert.ok(Math.abs(sample(82) - bright * 0.5) <= 1)
})
