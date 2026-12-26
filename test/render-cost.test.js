import test from 'node:test'
import assert from 'node:assert/strict'
import { createRealisticRenderer } from '../public/realistic.js'
import { DEFAULT_PITCH } from '../public/view.js'

// A geração e a transferência dos buffers são reais. A GPU simulada
// contabiliza apenas os envios, as sombras e os pedidos de apresentação.
function fixture(t) {
  let worker
  const pending = [], events = {}
  const counters = { requests: 0, redraws: 0, shadows: 0, dynamic: 0, fixed: 0, bytes: 0 }
  const globals = {
    Image: class { decode() { return Promise.resolve() } },
    Worker: class {
      constructor() { worker = this }
      postMessage(msg, transfer) {
        counters.requests++
        pending.push(structuredClone(msg, { transfer }))
      }
    },
    self: {},
  }
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key])
  }
  const canvas = {
    width: 390, height: 510, dataset: {}, getContext: () => gl,
    addEventListener(key, fn) { events[key] = fn },
  }
  const ignore = () => {}
  const gl = new Proxy({
    canvas, createProgram: () => ({}),
    getProgramParameter: (_, key) => key === 'LINK_STATUS',
    checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
    clear(mask) { if (mask === 'DEPTH_BUFFER_BIT') counters.shadows++ },
    bufferData(_, data, usage, offset, length) {
      if (usage === 'STREAM_DRAW') counters.dynamic++
      else counters.fixed++
      counters.bytes += length == null ? data.byteLength : length * 4
    },
  }, { get: (obj, key) => obj[key] ?? (/^[A-Z_0-9]+$/.test(key) ? key : ignore) })
  const renderer = createRealisticRenderer(canvas, false, () => counters.redraws++)
  const body = { x: 100.5, y: 99.5, z: 0, angle: 0, spinL: 0, spinR: 0, dust: 0, items: [] }
  const s = { seed: 23, sceneId: 1, t: 1, player: 1, clock: 36000, weather: 'Céu aberto', body,
    team: [{ player: 2, x: 115, y: 100, body: { ...body, x: 115, y: 100 } }] }
  const scene = { id: 1, seed: 23, items: [], tiles: { '1,1': true }, known: {}, seen: {} }
  function draw(state = s, map = scene, mode = 'global', center = body) {
    return renderer.draw(map, state, mode, center, 86, 68, state.body, 0, 0, null, DEFAULT_PITCH)
  }
  function reply(data) { worker.onmessage({ data }) }
  return { counters, draw, events, s, scene, body, pending, reply }
}

test('Cópias da mesma amostra não reenviam o robô, os pares, o terreno ou as sombras', (t) => {
  const { counters, draw, s, scene } = fixture(t)
  draw()
  const start = { ...counters }
  assert.equal(start.dynamic, 2)
  assert.equal(start.shadows, 1)
  for (let i = 0; i < 120; i++) {
    const sample = structuredClone(s)
    sample.t += i / 5
    sample.body.solar = i
    assert.equal(draw(sample, structuredClone(scene)).meshRebuilt, false)
  }
  assert.deepEqual(counters, start)
  const next = structuredClone(s)
  next.body.spinL = 0.2
  draw(next)
  assert.equal(counters.dynamic, 3)
  assert.equal(counters.shadows, 2)
  next.team[0].body.items.push({ type: 'fio', pinca: 1 })
  draw(structuredClone(next))
  assert.equal(counters.dynamic, 4)
  assert.equal(counters.shadows, 3)
  draw({ ...next, clock: next.clock + 60 })
  assert.equal(counters.dynamic, 4)
  assert.equal(counters.shadows, 4)
})

test('O recorte depende das bordas do sensor e do detalhe das pedras, sem arredondar a posição', (t) => {
  const { draw, s, body, scene, counters } = fixture(t)
  const map = { ...scene, items: [{ x: body.x + 66.001, y: body.y, type: 'pilha', id: 4 }] }
  draw(s, map)
  const move = (dx) => draw({ ...s, body: { ...body, x: body.x + dx } }, map)
  move(0.00001)
  assert.equal(counters.requests, 0)
  move(0.002)
  assert.equal(counters.requests, 1)
})

test('A resposta idêntica do worker não exige quadro e a alteração do solo continua chegando à GPU', async (t) => {
  const { draw, s, scene, counters, pending, reply } = fixture(t)
  await import('../public/mesh-worker.js')
  function process() {
    const request = pending.shift()
    assert.ok(request)
    let result
    self.postMessage = (data, transfer) => { result = structuredClone(data, { transfer }) }
    self.onmessage({ data: request })
    reply(result)
    return { request, result }
  }
  draw()
  const first = { ...scene, soil: { '12,12': 'canteiro' } }
  draw(s, first)
  const a = process()
  assert.equal(a.result.unchanged, false)
  assert.equal(draw(s, first).meshRebuilt, true)
  const after = { ...counters }
  const far = { ...first, soil: { ...first.soil, '300,300': 'terra' } }
  draw(s, far)
  const b = process()
  assert.equal(b.request.uploaded, a.request.requestId)
  assert.equal(b.request.reuseId, a.request.requestId)
  assert.equal(b.result.unchanged, true)
  assert.deepEqual(counters, { ...after, requests: after.requests + 1 })
  const near = { ...far, soil: { '12,12': 'terra' } }
  draw(s, near)
  const c = process()
  assert.equal(c.request.uploaded, b.request.requestId)
  assert.equal(c.request.reuseId, b.request.requestId)
  assert.equal(c.result.unchanged, false)
  assert.equal(draw(s, near).meshRebuilt, true)
  assert.equal(counters.shadows, after.shadows + 1)
  assert.equal(counters.dynamic, after.dynamic)
  assert.ok(counters.fixed > after.fixed)
})

test('A troca de mundo invalida o lote pendente e a restauração recarrega os dois robôs', (t) => {
  const { draw, s, scene, pending, reply, events, counters } = fixture(t)
  draw()
  assert.equal(draw(s, scene, 'known'), null)
  const old = pending.shift()
  const next = { ...s, sceneId: 9 }, map = { ...scene, id: 9 }
  assert.equal(draw(next, map).meshRebuilt, true)
  reply({ version: old.version, requestId: old.requestId, data: new Float32Array(0) })
  assert.equal(counters.redraws, 0)
  assert.equal(draw(next, map).meshRebuilt, false)
  const before = { ...counters }
  events.webglcontextlost({ preventDefault() {} })
  assert.equal(draw(next, map), null)
  events.webglcontextrestored()
  assert.equal(draw(next, map).meshRebuilt, true)
  assert.equal(counters.dynamic, before.dynamic + 2)
  assert.equal(counters.shadows, before.shadows + 1)
  assert.equal(draw(next, map, 'visor'), null)
  assert.equal(pending[0].uploaded, 0)
  assert.equal(pending[0].reset, true)
})
