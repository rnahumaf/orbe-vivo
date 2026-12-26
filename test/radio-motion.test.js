import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { Life } from '../src/life.js'
import { C, Station } from '../src/station.js'
import { codec } from '../cloud/storage.js'
import { streams } from '../src/stream.js'
import { cell, round } from '../public/land.js'

// O teste exercita os handlers reais sem abrir uma porta ou iniciar o Worker.
const hook = registerHooks({
  resolve(name, context, next) {
    if (name !== 'cloudflare:workers') return next(name, context)
    return { shortCircuit: true, url: 'data:text/javascript,export class DurableObject {}' }
  },
})
const { Planet } = await import('../cloud/planet.js').finally(() => hook.deregister())

function laboratory() {
  const store = { current: () => null, budget: () => ({}), start(s) { s.id = 1 }, save() {} }
  const app = new Life(store, undefined, '', true)
  const radio = app.station = new Station(app, C, codec)
  app.start()
  app.s.identity = 'azul'
  const room = Object.assign(Object.create(Planet.prototype), { radio, store, clients: new Map() })
  function connect(orb) {
    let message
    const ws = { send(data) { message = JSON.parse(data) } }
    const client = { orb, player: orb.identity, expires: Infinity, stream: streams({ immutableScenes: true }),
      requests: 0, window: 0 }
    room.clients.set(ws, client)
    return {
      frame() { room.frame(ws, client); return message },
      request(path) { room.webSocketMessage(ws, JSON.stringify({ id: 1, path })); return message.result },
    }
  }
  return { app, s: app.s, radio, connect }
}

test('o socket recebe só o próprio pulso e a rotação já propagada entre duas imagens', () => {
  const { app, radio, s, connect } = laboratory()
  const guest = app.join('verde')
  guest.pilot.auto = false
  const socket = connect(s), other = connect(guest)
  app.action(s.id, 'pulse', { left: 100, right: -100 })
  app.action(s.id, 'pulse', { left: -100, right: 100 }, guest)
  const expected = []
  for (let i = 0; i < 4; i++) {
    app.tick(0.05)
    const p = s.body
    expected.push([s.t, round(p.x), round(p.y), round(p.z),
      ...[p.angle, p.spinL, p.spinR, p.pitch, p.roll].map((n) => Math.round(n * 10000) / 10000)])
  }
  assert.ok(expected.some((p) => p[4] && p[5] * p[6] < 0))
  assert.equal(socket.frame().motion, undefined)
  app.tick(0.8)
  assert.equal(socket.frame().motion, undefined)
  assert.equal(other.frame().motion, undefined)
  app.tick(0.2)
  assert.equal(socket.frame().motion, undefined)
  app.tick(0.05)
  const frame = socket.frame()
  assert.deepEqual(frame.motion, expected)
  assert.ok(frame.motion.every(([t]) => t > 0 && t < radio.view(s).t && t <= s.t - 1))
  assert.ok(!JSON.stringify([frame.state, frame.scene]).includes('"motion"'))
  assert.equal(socket.frame().motion, undefined)
  assert.equal(connect(s).frame().motion, undefined)
  app.tick(0.1)
  const opposite = other.frame().motion
  const steps = Math.round(radio.view(guest).t * 20)
  assert.deepEqual(opposite.map(([t]) => t), Array.from({ length: steps - 1 }, (_, i) => (i + 1) / 20))
  assert.ok(opposite.every((point) => point[1] !== expected[0][1] && point[5] < 0 && point[6] > 0))
  for (const { packets } of radio.checkpoint()) for (const packet of packets)
    assert.deepEqual(Object.keys(packet).sort(), ['arrival', 'budget', 'data', 'memory'])
})

test('a pausa conserva os extremos, sem duplicar poses nem inventar movimento por arredondamento', () => {
  const { radio, s, connect } = laboratory()
  const socket = connect(s)
  const x = s.body.x + 0.003
  const advance = (step) => {
    s.t = step / 20
    s.body.x = x + (step < 4 ? 1 : 2)
    radio.capture(s)
  }
  for (let i = 1; i <= 20; i++) advance(i)
  assert.equal(socket.frame().motion, undefined)
  for (let i = 21; i <= 25; i++) advance(i)
  assert.deepEqual(socket.frame().motion.map(([t]) => t), [0.05, 0.15, 0.2])
  for (let i = 26; i <= 29; i++) advance(i)
  assert.equal(socket.frame().motion, undefined)
})

test('um apagão entre capturas só interrompe a interpolação quando chega o pacote seguinte', () => {
  const { app, s, connect, radio } = laboratory()
  const socket = connect(s)
  app.tick(1.05)
  socket.frame()
  s.weather = 'Tempestade de areia'
  app.tick(0.05)
  s.weather = 'Céu aberto'
  app.tick(1.1)
  assert.notEqual(socket.frame().motion, null)
  assert.equal(radio.view(s).t, 1.05)
  app.tick(0.1)
  assert.equal(radio.view(s).t, 1.25)
  assert.equal(socket.frame().motion, null)
  assert.equal(socket.frame().motion, undefined)
  assert.equal(connect(s).frame().motion, undefined)
  app.tick(0.25)
  assert.notEqual(socket.frame().motion, null)
})

test('atlas e telemetria respeitam a apresentação, a última imagem do socket e os limites da fila', () => {
  const { app, radio, s, connect } = laboratory()
  const socket = connect(s)
  const { x, y } = s.body, area = { x, y, radius: 0 }
  const key = cell(x, y)
  const query = 'atlas?x=' + x + '&y=' + y + '&radius=0&at='
  app.tick(1)
  socket.frame()
  const first = radio.atlas(s, area)
  assert.ok(Object.keys(first.known).length)
  s.known[key] = { at: s.t, soil: 'nova leitura' }
  s.seen[9001] = { id: 9001, x, y, observedAt: s.t }
  app.tick(2.8)
  assert.deepEqual(socket.request('records?at=1e999').map((r) => r.at), [0])
  socket.frame()
  assert.deepEqual(socket.request(query + '0.00'), first)
  const recent = socket.request(query + '1e999')
  assert.equal(recent.known[key].soil, 'nova leitura')
  assert.equal(recent.seen[9001].id, 9001)
  assert.deepEqual(socket.request('records?at=1.99').map((r) => r.at), [0])
  assert.deepEqual(socket.request('records?at=2.00&since=0').map((r) => r.at), [2])
  assert.deepEqual(socket.request('records?at=inválido'), [])
  assert.deepEqual(socket.request('records?at=1e999'), socket.request('records'))
  assert.deepEqual(radio.atlas(s, area, -1), { known: {}, seen: {}, more: false })
  app.tick(6)
  const f = radio.frames.get(s)
  assert.ok(f.poses.length <= 80 && f.history.length <= 5)
  assert.equal(radio.motion(s, 0), undefined)
})
