import { compact } from '../src/piles.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Tracking } from '../public/camera.js'
import { blocked, dist } from '../public/land.js'
import { chassis } from '../public/relief.js'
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

const capture = (ms, x, y = 0, extra = {}) => ({
  t: ms / 1000, sceneId: 1, plan: { kind: 'pulso' }, body: { x, y, ...extra },
})

const hold = (start) => ({ start, end: start, motion: [], next: null })
test('a fila reproduz a arrancada, o freio e o giro entre duas fotos iguais de um segundo', () => {
  const track = new Tracking()
  const s = capture(12000, 0)
  const motion = []
  // Passos de 50 ms. Avance, freie, gire no eixo e desfaça o percurso.
  const positions = [0, 0.2, 0.6, 1.2, 1.6, 1.8, 1.8, 1.8, 1.8, 1.8, 1.8]
  for (let i = 1; i <= 20; i++) {
    const k = Math.min(i, 20 - i)
    const x = positions[k], angle = Math.max(0, k - 6) * 0.25
    const pivot = angle * chassis.track / 2
    motion.push([s.t + i / 20, x, 0, x / 8, angle, (x + pivot) / chassis.radius,
      (x - pivot) / chassis.radius, x / 16, angle ? -angle / 12 : 0])
  }
  const buffered = { ...s, playback: { start: 4200, end: 5200, next: capture(13000, 0), motion } }
  track.receive(s, 3800)
  track.receive({ ...s, playback: hold(3900) }, 3900)
  assert.equal(track.frame(4100, s).active, false)
  track.receive(buffered, 4200)
  assert.equal(track.sample(4150).x, 0)
  assert.equal(track.sample(4225).x, 0.1)
  assert.equal(track.sample(4475).x, 1.8)
  assert.ok(track.frame(4500, buffered).active)
  for (const [t, x, y, z, angle, spinL, spinR, pitch, roll] of motion) {
    const now = 4200 + Math.round((t - s.t) * 1000)
    const p = track.sample(now)
    assert.deepEqual(p, { x, y, z, angle, spinL, spinR, pitch, roll })
  }
  const halfway = track.frame(4700, buffered)
  assert.equal(halfway.body.angle, 1)
  assert.ok(halfway.body.spinL > 0 && halfway.body.spinR < 0)
  const done = track.frame(5200, buffered)
  assert.deepEqual(done.body, track.sample(4200))
  assert.deepEqual(done.body, track.sample(5700))
  assert.equal(done.active, false)
})

test('a apresentação tardia usa a janela da fila sem segunda reserva nem extrapolação', () => {
  const track = new Tracking()
  const from = capture(8000, 4), next = capture(8200, 10)
  const playback = { start: 1000, end: 1160, next,
    motion: [[8.05, 6, 0], [8.1, 7, 0], [8.2, 10, 0]] }
  const s = { ...from, playback }
  track.receive(from, 900)
  track.receive(s, 1100)
  assert.equal(track.frame(1100, s).body.x, 7.75)
  track.receive({ ...s }, 1120)
  assert.equal(track.sample(1120).x, 8.5)
  assert.equal(track.sample(1160).x, 10)
  assert.equal(track.sample(1200).x, 10)
  const waiting = { ...next, playback: hold(1160) }
  track.receive(waiting, 1160)
  const still = track.frame(1200, waiting)
  assert.equal(still.active, false)
  assert.equal(still.body.x, 10)
  const resumed = { ...next, playback: { start: 2100, end: 2300, next: capture(8400, 16), motion: [] } }
  track.receive(resumed, 2100)
  assert.equal(track.frame(2200, resumed).body.x, 13)
  assert.equal(track.frame(2300, resumed).body.x, 16)
})

test('o rádio omite passos em repouso e delimita a pausa dentro de uma manobra', () => {
  const track = new Tracking()
  const pose = { x: 1.2345, y: -8.0557, z: 0.237, angle: 0.18734,
    spinL: 23.501125, spinR: 1.497835, pitch: -0.01378, roll: 0.00593 }
  const s = { t: 0, body: pose, playback: { start: 1500, end: 1700, next: { t: 0.2, body: pose } } }
  track.receive(s, 1500)
  for (let t = 1500; t <= 1700; t += 10) {
    const frame = track.frame(t, s)
    assert.deepEqual(frame.body, pose)
    assert.equal(frame.active, false)
  }
  const motion = [0.25, 0.35].map((t) => [t, 2.14, -8.06, 0.24, 0.1873, 24.0185, 2.0152, -0.0138, 0.0059])
  track.receive({ t: 0.2, body: pose, playback: { start: 1700, end: 1900, next: { t: 0.4, body: pose }, motion } }, 1700)
  const brake = track.sample(1750)
  assert.equal(brake.x, 2.14)
  for (let t = 1750; t <= 1850; t += 10) assert.deepEqual(track.sample(t), brake)
  assert.ok(track.sample(1875).x < brake.x)
  assert.deepEqual(track.sample(1900), pose)
})

test('uma foto parada dispensa animação e uma troca de face só ocorre no instante registrado', () => {
  const track = new Tracking(), from = capture(0, 4)
  const still = { ...from, playback: { start: 0, end: 1000, next: capture(1000, 4), motion: [[0.5, 4, 0]] } }
  track.receive(still, 0)
  assert.equal(track.frame(100, still).active, false)
  const x = 201326590
  const crossing = { ...capture(1000, 4), playback: {
    start: 1000, end: 1200, next: capture(1200, x + 1), motion: [[1.1, x, 0]],
  } }
  track.receive(crossing, 1000)
  assert.equal(track.frame(1099, crossing).body.x, 4)
  const after = track.frame(1100, crossing)
  assert.equal(after.body.x, x)
  assert.equal(after.center.x, x)
  assert.equal(track.sample(1150).x, x + 0.5)
  const paused = { ...capture(1200, x + 1), paused: true,
    playback: { start: 1200, end: 1400, next: capture(1400, x + 5), motion: [] } }
  track.receive(paused, 1200)
  assert.equal(track.frame(1300, paused).active, false)
  assert.equal(track.sample(1400).x, x + 1)
})

test('a câmera interpola capturas de 1 s e 1,25 s sem saltar nem avançar além da imagem recebida', () => {
  for (const gap of [1000, 1250]) {
    const track = new Tracking()
    let previous = 0
    track.receive(capture(0, 0), 0)
    for (let i = 1; i <= 15; i++) {
      const time = gap * i
      const state = capture(time, time * 0.032)
      track.receive(state, time)
      for (let frame = 1; frame <= gap * 0.06; frame++) {
        const now = time + frame * 1000 / 60
        const { body, active } = track.frame(now, state)
        assert.ok(active)
        assert.ok(body.x > previous && body.x - previous < 0.6)
        assert.ok(body.x <= state.body.x)
        previous = body.x
      }
    }
    assert.equal(track.sample(16 * gap + 150).x, 15 * gap * 0.032)
  }
})

test('a volta dos pacotes de 200 ms absorve a fila sob variação de chegada e sem atraso crescente', () => {
  const track = new Tracking()
  const jitter = [0, 33, -18, 24, -12, -7]
  const packets = Array.from({ length: 51 }, (_, i) => {
    const ms = i <= 15 ? i * 1000 : 15000 + (i - 15) * 200
    return { at: ms + jitter[i % jitter.length], state: capture(ms, ms * 0.032) }
  })
  let i = 0, previous = 0
  for (let f = 0; f <= 1320; f++) {
    const now = f * 1000 / 60
    while (packets[i]?.at <= now) {
      track.receive(packets[i].state, packets[i].at)
      i++
    }
    const state = packets[i - 1].state
    const { body } = track.frame(now, state)
    assert.ok(body.x <= state.body.x)
    if (now > packets[1].at) assert.ok(body.x > previous && body.x - previous <= 0.73)
    if (now > 18500) assert.ok(state.body.x - body.x < 0.032 * 320)
    previous = body.x
  }
  assert.equal(track.sample(packets.at(-1).at + 310).x, packets.at(-1).state.body.x)
})

test('a apresentação de uma curva passa pelo vértice medido, sem cortar a esquina', () => {
  const track = new Tracking()
  track.receive(capture(0, 0), 0)
  track.receive(capture(1000, 32), 1000)
  track.receive(capture(1200, 32, 6), 1200)
  assert.equal(track.sample(1300).y, 0)
  for (let now = 1200; now < 2300; now += 10) {
    const { x, y } = track.sample(now)
    assert.ok(x === 32 || y === 0)
  }
  assert.equal(track.sample(2300).y, 6)
})

test('as rodas registram um giro maior que meia volta e também se movem sem translação', () => {
  const track = new Tracking()
  const turn = 1.5 * Math.PI
  const spin = turn * chassis.track / (2 * chassis.radius)
  track.receive(capture(0, 0), 0)
  track.receive(capture(1000, 0, 0, { angle: -Math.PI / 2, spinL: spin, spinR: -spin }), 1000)
  const midway = track.sample(1500)
  assert.ok(midway.angle > Math.PI / 2 && midway.angle < Math.PI)
  assert.ok(Math.abs(midway.angle - (midway.spinL - midway.spinR) * chassis.radius / chassis.track) < 1e-9)
  const wheels = new Tracking()
  wheels.receive(capture(0, 0), 0)
  wheels.receive(capture(200, 0, 0, { spinL: 1, spinR: 1, pitch: 0.1, roll: 0.2 }), 200)
  const p = wheels.sample(300)
  assert.ok(p.spinL > 0 && p.spinL < 1 && p.spinL === p.spinR)
  assert.ok(p.pitch > 0 && p.pitch < 0.1 && p.roll === 2 * p.pitch)
})

test('trocar a vista não reinicia as rodas e a parada conclui a pose confirmada sem patinar', () => {
  const track = new Tracking()
  track.receive(capture(0, 0), 0)
  const forward = (t, x) => capture(t, x, 0, { spinL: x / chassis.radius, spinR: x / chassis.radius })
  const a = forward(200, 5)
  track.receive(a, 200)
  const stop = { ...forward(400, 8), plan: null }
  Object.assign(stop.body, { left: 0, right: 0 })
  for (let t = 200; t < 600; t += 20) {
    const s = t < 400 ? a : stop
    track.receive({ ...s }, t)
    const { body } = track.frame(t, s, t % 40 ? 11 : 3)
    assert.ok(Math.abs(body.spinL * chassis.radius - body.x) < 1e-9)
    assert.equal(body.spinL, body.spinR)
  }
  const final = track.frame(600, stop)
  assert.equal(final.body.x, 8)
  let still = stop, idle = false
  for (let frame = 1; frame <= 144; frame++) {
    const t = 600 + frame * 1000 / 60
    if (frame % 12 === 0) {
      still = { ...stop, t: t / 1000 }
      track.receive(still, t)
    }
    const current = track.frame(t, still)
    assert.deepEqual(current.body, final.body)
    if (idle) assert.equal(current.active, false)
    idle = !current.active
  }
  assert.equal(idle, true)
  assert.equal(track.frame(3100, still).active, false)
})

test('rever um instante anterior ou outro jogador descarta a trajetória em curso', () => {
  const track = new Tracking()
  track.receive(capture(0, 0), 0)
  track.receive(capture(1000, 32), 1000)
  assert.ok(track.sample(1200).x > 0)
  const past = capture(150, 4)
  track.receive(past, 1200)
  assert.equal(track.frame(1200, past).body.x, 4)
  const peer = { ...capture(150, 12), player: 2 }
  track.receive(peer, 1210)
  assert.equal(track.frame(1210, peer).center.x, 12)
  assert.equal(track.frame(1500, peer).active, false)
})

test('pausa, apagão, troca de face e perda de sinal interrompem o histórico sem animar poses imóveis', () => {
  for (const cause of [{ paused: true }, { ended: true }, { link: { signal: 'Sinal interrompido' } },
    { body: { x: 32, y: 0, desligado: true } }]) {
    const track = new Tracking()
    track.receive(capture(0, 0), 0)
    track.receive(capture(1000, 32), 1000)
    const stop = { ...capture(1000, 32), ...cause }
    track.receive(stop, 1100)
    assert.equal(track.frame(1200, stop).active, false)
    assert.equal(track.frame(1400, stop).body.x, 32)
    const resumed = capture(1400, 50)
    track.receive(resumed, 1500)
    assert.equal(track.frame(1500, resumed).body.x, 50)
    for (const t of [1600, 1800, 2000]) {
      const same = capture(t, 50)
      track.receive(same, t + 100)
      assert.equal(track.frame(t + 100, same).active, false)
    }
    const face = capture(2200, 201326591)
    track.receive(face, 2300)
    assert.equal(track.frame(2300, face).center.x, face.body.x)
  }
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
