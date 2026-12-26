import test from 'node:test'
import assert from 'node:assert/strict'
import { codec } from '../cloud/storage.js'
import { Life } from '../src/life.js'
import { Station, C } from '../src/station.js'
import { streams } from '../src/stream.js'
import { applyDelta } from '../public/delta.js'
import { render } from '../public/pixels.js'

const wire = (value) => JSON.parse(JSON.stringify(value))

function laboratory() {
  const archive = { current: () => null, budget: () => ({}), start(s) { s.id = 1 }, save() {} }
  const app = new Life(archive, { demonstration: true })
  const reads = { packets: 0, memory: 0 }
  app.station = new Station(app, C, {
    encode: codec.encode,
    decode(data) {
      const value = codec.decode(data)
      if (value.view) reads.packets++
      else reads.memory++
      return value
    },
  })
  app.start()
  return { app, radio: app.station, s: app.s, reads }
}

test('o rádio decodifica só a última imagem entregue e reutiliza a memória de poses vizinhas', () => {
  const { app, radio, s, reads } = laboratory()
  app.tick(0.95)
  assert.equal(radio.view(s).waiting, true)
  app.tick(0.55)
  assert.deepEqual(reads, { packets: 0, memory: 0 })
  const view = radio.view(s)
  assert.ok(view.t > 0 && view.t <= s.t - 1)
  assert.deepEqual(radio.scene(s, 'global', s.t), { id: 0, waiting: true })
  assert.deepEqual(radio.scene(s, 'visor'), radio.scene(s, 'global'))
  assert.deepEqual(reads, { packets: 1, memory: 0 })
  const first = radio.scene(s, 'known')
  assert.ok(first.route.length && Object.keys(first.known).length)
  app.tick(0.25)
  const next = radio.scene(s, 'path')
  assert.ok(radio.view(s).t > view.t)
  assert.deepEqual(next.route, first.route)
  assert.deepEqual(reads, { packets: 2, memory: 1 })
  app.tick(0.7)
  radio.scene(s, 'path')
  assert.deepEqual(reads, { packets: 3, memory: 2 })
})

test('global e visor preservam a superfície e os sensores desenham os mesmos pixels sem a trilha', () => {
  const { app, radio, s } = laboratory()
  const push = streams({ immutableScenes: true })
  let version = 0, last
  app.action(s.id, 'pulse', { left: 100, right: 100 })
  app.tick(1)
  for (let i = 0; i < 10; i++) {
    app.tick(0.2)
    const view = radio.view(s)
    const map = radio.scene(s, 'global', view.t)
    const response = wire(push('scene', 1, version, map))
    last = applyDelta(last, response)
    version = response.version
    assert.deepEqual(last, radio.scene(s, 'visor', view.t))
    const { known, seen, route, ...surface } = radio.scene(s, 'path', view.t)
    assert.deepEqual(last, surface)
    assert.ok(route.length && Object.keys(known).length && Object.keys(seen).length)
    if (i !== 0 && i !== 9) continue
    for (const mode of ['terreno', 'termica', 'objetos']) {
      const sensor = { ...last, ...view }
      assert.deepEqual(render(sensor, mode, 80, 64), render({ ...sensor, known, seen, route }, mode, 80, 64))
    }
  }
  assert.ok(s.distance > 0)
})

test('o deslocamento da trilha cheia e a troca de objetos preservam a base e não geram uma edição por campo', () => {
  const push = streams({ immutableScenes: true })
  const point = (at) => ({ x: at * 2, y: at % 31, leg: 7, at, cut: at === 10 })
  const route = Array.from({ length: 3000 }, (_, i) => point(i))
  const items = [{ id: 1, type: 'fio', x: 25, y: 16 }, { id: 2, type: 'chapa', x: 41, y: 32 }]
  const base = { id: 1, route, items }
  const initial = wire(push('scene', 1, 0, base))
  const next = { id: 1, route: [...route.slice(1), point(3000)], items: items.toReversed() }
  const delta = wire(push('scene', 1, initial.version, next))
  assert.equal(delta.edits.length, 3)
  assert.deepEqual(applyDelta(initial.snapshot, delta), next)
  assert.deepEqual(initial.snapshot, base)
  assert.deepEqual(push('scene', 1, initial.version, next).snapshot, next)
})
