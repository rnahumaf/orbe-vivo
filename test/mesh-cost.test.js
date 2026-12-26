import test from 'node:test'
import assert from 'node:assert/strict'
import { cell, tile } from '../public/land.js'
import { buildWorldMeshes, MeshBatch, VERTEX_STRIDE } from '../public/mesh3d.js'

const limits = { x: -192, y: -192, width: 384, height: 384 }
const origin = { x: -512, y: -512 }
function sample() {
  const view = {
    id: 1, seed: 342, visor: false, visionRadius: 66, body: { x: 0, y: 0 },
    known: {}, seen: {}, items: [], soil: {}, tiles: {}, tracks: {}, drift: {}, moisture: {}, wear: {},
  }
  const kinds = ['ruina', 'carcaca', 'painel_solar', 'pilha', 'sucata', 'circuito']
  for (let x = -192; x < 192; x += 8) for (let y = -192; y < 192; y += 8) {
    const key = cell(x, y)
    view.tiles[tile(x, y)] = true
    view.known[key] = { soil: 'areia', umidade: 0.1, elevation: (x + y) / 36, at: 1 }
    if (!(x % 48) && !(y % 48)) {
      const id = view.items.length + 1
      const o = { id, type: kinds[id % kinds.length], x: x + 20, y: y + 15, variante: id % 4 }
      view.items.push(o)
      view.seen[id] = { ...o, observedAt: 3, observedZ: 5 }
    }
  }
  return view
}

const bytes = (lote) => Buffer.from(lote.data.buffer, lote.data.byteOffset, lote.count * VERTEX_STRIDE * 4)

test('o worker reaproveita o lote confirmado e mantém os mesmos bytes de uma montagem independente', async (t) => {
  let last
  globalThis.self = { postMessage(data, transfer) { last = structuredClone(data, { transfer }) } }
  t.after(() => { delete globalThis.self })
  await import('../public/mesh-worker.js')
  const view = sample()
  let version = 1, requestId = 0, memory = false
  function render({ uploaded = requestId, reuseId = requestId, reset = false, open, changes = view } = {}) {
    const reuse = last?.data
    const data = { version, requestId: ++requestId, uploaded, reuseId, reset: reset || !reuse,
      origin, limits, memory, open, view: changes, reuse }
    self.onmessage({ data: structuredClone(data, { transfer: reuse ? [reuse.buffer] : [] }) })
    if (reuse) assert.equal(reuse.byteLength, 0)
    const fresh = new MeshBatch(8192)
    fresh.blocks = new Map()
    fresh.pebbles = []
    fresh.origin = origin
    const reference = buildWorldMeshes(view, limits, memory, open, fresh)
    assert.equal(last.requestId, requestId)
    assert.equal(last.version, version)
    assert.equal(last.piso, reference.piso)
    assert.deepEqual(last.rotores, reference.rotores)
    assert.deepEqual(last.pebbles, fresh.pebbles)
    assert.ok(bytes(last).equals(bytes(fresh)), 'Divergência no pedido ' + requestId)
    return last.unchanged
  }
  assert.equal(render(), false)
  view.ambienteEm = 10
  view.known['1,1'].at++
  view.seen[1].observedAt++
  assert.equal(render(), true)
  assert.equal(render({ changes: {} }), true)
  assert.equal(render({ changes: {}, uploaded: requestId - 1 }), false)
  assert.equal(render({ changes: {}, reuseId: requestId - 1 }), false)
  assert.equal(render({ reset: true }), false)
  view.body.x = 25
  assert.equal(render({ changes: { body: view.body } }), false)
  view.tracks['-1,0'] = { 2: 22 }
  assert.equal(render(), false)
  view.drift['0,0'] = 30
  view.moisture['0,0'] = Array(144).fill(2000)
  assert.equal(render(), false)
  view.visor = true
  version++
  assert.equal(render({ uploaded: 0 }), false)
  view.items[0].links = [2]
  view.items[1].anchored = true
  assert.equal(render(), false)
  view.items[1].x += 5
  assert.equal(render(), false)
  view.visor = false
  memory = true
  version++
  assert.equal(render({ uploaded: 0 }), false)
  view.body.x = -55
  view.items[1].x += 2
  assert.equal(render(), true)
  view.known['1,1'].elevation += 2
  assert.equal(render(), false)
  view.seen[1].observedZ++
  assert.equal(render(), false)
  view.seen[1].type = 'turbina_eolica'
  view.seen[1].observedWind = 20
  assert.equal(render(), false)
  view.seen[1].observedAt++
  assert.equal(render(), false)
  assert.equal(render({ changes: {} }), true)
  view.seen[64].variante = 1
  view.seen[64].x += 4
  assert.equal(render(), false)
  view.known = {}
  view.seen = {}
  assert.equal(render(), false)
  assert.equal(last.count, 0)
  assert.ok(last.data.length <= 65536)
})
