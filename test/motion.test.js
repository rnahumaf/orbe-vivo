import { compact } from '../src/piles.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Tracking } from '../public/camera.js'
import { blocked, dist } from '../public/land.js'
import { resistance } from '../src/contact.js'
import { create, object } from '../src/world.js'
import { act, advance } from '../src/body.js'

test('A câmera cede espaço ao corpo e depois desliza entre posições observadas', () => {
  const track = new Tracking()
  const sample = (x, t) => ({ sceneId: 1, t, body: { x, y: 100 }, plan: { kind: 'deslocamento' } })
  const start = sample(0, 0)
  track.receive(start, 0)
  track.frame(0, start)
  const a = sample(8, 0.33)
  track.receive(a, 330)
  const early = track.frame(500, a)
  assert.equal(early.center.x, 0)
  assert.ok(early.body.x > 0 && early.body.x < 8)
  const b = sample(16, 0.66)
  track.receive(b, 660)
  let previous = -1
  for (let t = 660; t < 1000; t += 16) {
    const frame = track.frame(t, b)
    assert.ok(frame.body.x > previous && frame.body.x <= 16)
    previous = frame.body.x
  }
  assert.ok(track.center.x > 0 && track.center.x < 6)
  assert.equal(track.frame(1200, b).body.x, 16)
  const paused = { ...b, paused: true }
  track.receive(paused, 1200)
  const still = track.frame(1200, paused)
  assert.deepEqual(track.frame(1500, paused), still)
  const carry = { ...sample(230, 2), body: { x: 230, y: 99 } }
  track.receive(carry, 1600)
  assert.equal(track.frame(1600, carry).body.x, 230)
  const other = { ...sample(13, 0), sceneId: 2 }
  track.receive(other, 1640)
  assert.equal(track.frame(1640, other).center.x, 13)
})

test('um recibo novo não reduz a janela entre duas capturas do rádio', () => {
  const track = new Tracking()
  const sample = (t, x) => ({ sceneId: 1, t, body: { x, y: 70 } })
  track.receive(sample(0, 0), 0)
  track.receive(sample(0, 0), 142)
  track.receive(sample(0.2, 5), 200)
  assert.ok(track.sample(350).x < 5)
  assert.equal(track.sample(440).x, 5)
})

test('Uma aproximação menor que a precisão das coordenadas termina sem criar um percurso vazio', () => {
  const s = create(52)
  s.items = []
  s.body.y = 171.2
  const alvo = object(s, 'carcaca', 183, 171)
  assert.ok(dist(alvo, s.body) > 23 && dist(alvo, s.body) < 23.005)
  const events = []
  const emit = (type) => events.push(type)
  act(s, { ato: 'aproximar', alvo: 'v' + alvo.id, marcha: 'normal' }, emit)
  assert.equal(s.plan.kind, 'observação')
  assert.equal(events.includes('percurso_planejado'), false)
  for (let i = 0; i < 81 && s.plan; i++) advance(s, 0.1, emit)
  assert.equal(s.distance, 0)
  assert.equal(s.wake, 'Fim de observação')
})

test('Pontos repetidos no início de uma volta não cancelam o percurso até a origem', () => {
  const s = create(52)
  s.items = []
  const emit = () => {}
  act(s, { ato: 'andar', direcao: 'L', marcha: 'normal', metros: 'curta', forma: 'volta' }, emit)
  const start = s.plan.points[0]
  s.plan.points.splice(1, 0, start, start)
  advance(s, 0.1, emit)
  assert.ok(s.body.spinL * s.body.spinR < 0)
  advance(s, 0.2, emit)
  assert.ok(s.distance > 0)
  for (let i = 0; i < 120 && s.plan; i++) advance(s, 0.1, emit)
  assert.ok(s.distance > 0.9)
  assert.equal(dist(start, s.body), 0)
  assert.equal(s.wake, 'Destino alcançado')
})

test('Um obstáculo em cada lado deixa uma única passagem para o reflexo', () => {
  const s = create(31),
    events = []
  const emit = (type, data) => events.push({ type, data })
  s.items = []
  object(s, 'carcaca', 172, 171)
  object(s, 'carcaca', 148, 171)
  object(s, 'carcaca', 160, 159)
  s.pause = false
  act(s, { ato: 'andar', direcao: 'L', marcha: 'normal', metros: 'media', forma: 'reta' }, emit)
  for (let i = 0; i < 150 && s.plan; i++) {
    const start = { ...s.body }
    advance(s, 0.1, emit)
    assert.ok(dist(s.body, start) <= 1.801)
    assert.equal(blocked(s, s.body), null)
  }
  assert.equal(s.plan, null)
  assert.equal(s.pause, false)
  assert.equal(s.body.x, 160)
  assert.equal(s.body.y, 187)
  assert.equal(s.feedback.desvio.baixoM, 1)
  assert.equal(events.filter((e) => e.type === 'decisao').length, 1)
  assert.ok(events.filter((e) => e.type === 'posicao').length >= 6)
})

test('A resistência permite sair de uma sobreposição, subir detritos e respeita os limites de exploração', () => {
  const s = create(52)
  const p = { x: 160, y: 171 }
  s.items = []
  object(s, 'carcaca', 164, 171)
  assert.equal(resistance(s, p, { x: 159.5, y: 171 }), null)
  assert.ok(resistance(s, p, { x: 160.5, y: 171 }))
  s.items = []
  for (const x of [162, 168]) for (const y of [168, 174]) object(s, 'fio', x, y)
  const [topo] = compact(s)
  assert.equal(resistance(s, p, topo), null)
  assert.equal(resistance(s, p, { x: 16000, y: 171 }), 'limite')
})
