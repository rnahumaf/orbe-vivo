import assert from 'node:assert/strict'
import test from 'node:test'
import { LIVE_MS, Playback, RESERVE_MS } from '../public/playback.js'
import { Tracking } from '../public/camera.js'

const snapshot = (t, x = t * 10) => ({
  t, sceneId: 1, player: 1, body: { x, y: 0 }, acoustic: { speed: t },
  link: { age: 15.05, cursor: 0, signal: 'Conectado', receipts: [] },
})
function player(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 })
  t.mock.method(performance, 'now', () => Date.now())
  const track = new Tracking(), frames = []
  const queue = new Playback((s, map) => {
    track.receive(s, Date.now())
    frames.push({ s, map, time: Date.now() })
  })
  const at = (time) => t.mock.timers.tick(time - Date.now())
  return { frames, queue, at, track }
}

test('o enlace direto mostra a primeira imagem de imediato e interpola com a reserva curta', (t) => {
  const { frames, queue, at, track } = player(t)
  const live = (time) => ({ ...snapshot(time), link: { age: 0, seconds: 0, signal: 'Conectado', receipts: [] } })
  queue.push(live(0), 'base')
  assert.equal(frames[0].time, 0)
  at(300)
  queue.push(live(0.3), 'saída')
  assert.equal(LIVE_MS, 550)
  at(LIVE_MS)
  assert.equal(track.sample(LIVE_MS + 150).x, 1.5)
  at(LIVE_MS + 300)
  assert.equal(frames.at(-1).map, 'saída')
  assert.ok(frames.at(-1).s.link.age < 1)
})

test('a reserva absorve uma rajada atrasada sem adiantar cenário, som ou recibo', (t) => {
  const { frames, queue, at, track } = player(t)
  queue.push(snapshot(0), 'saída')
  at(1500)
  const b = snapshot(1)
  const ack = { id: 1, op: 'tool', sent: -15, at: 1, status: 'recusado', error: 'Sem apoio' }
  b.link = { ...b.link, cursor: 1, receipts: [ack] }
  queue.push(b, 'curva', [[0.5, 4, 2, 0, 0, 0, 0, 0, 0]])
  assert.deepEqual(queue.command(b.link).receipts, [{ id: 1, op: 'tool', sent: -15, status: 'aguardando confirmação' }])
  at(RESERVE_MS)
  assert.equal(frames.at(-1).map, 'saída')
  assert.equal(frames.at(-1).s.acoustic.speed, 0)
  assert.equal(track.sample(RESERVE_MS + 500).y, 2)
  assert.equal(frames.at(-1).s.link.receipts[0].error, undefined)
  at(RESERVE_MS + 910)
  const c = { ...snapshot(2), link: b.link }
  queue.push(c, 'chegada')
  assert.equal(frames.at(-1).s.t, 0)
  at(RESERVE_MS + 1000)
  assert.equal(frames.at(-1).map, 'curva')
  assert.equal(frames.at(-1).s.acoustic.speed, 1)
  assert.deepEqual(frames.at(-1).s.link.receipts, [ack])
  assert.equal(track.sample(RESERVE_MS + 1500).x, 15)
  at(RESERVE_MS + 2000)
  assert.equal(frames.at(-1).map, 'chegada')
  assert.equal(track.sample(RESERVE_MS + 6000).x, 20)
  assert.equal(queue.queue.length, 1)
})

test('capturas esparsas, batimentos e pacotes de 200 ms seguem o mesmo relógio', (t) => {
  const { frames, queue, at } = player(t)
  let state
  for (let ms = 0; ms <= 18000; ms += 50) {
    at(ms)
    if (ms < 5000 ? ms % 1250 === 0 : ms % 200 === 0) {
      state = snapshot(ms / 1000)
      queue.push(state, state.t)
    } else if (ms % 200 === 0) {
      queue.push({ ...state, link: { ...state.link, age: 15 + ms / 1000 - state.t } }, state.t)
    }
    assert.ok(queue.queue.length <= 12)
  }
  const segments = frames.filter(({ s, map }) => map !== undefined && s.playback.next)
  assert.equal(segments.length, 60)
  for (const { s, time } of segments) {
    assert.equal(time, Math.round(s.t * 1000) + RESERVE_MS)
    assert.equal(Math.round(s.playback.end), Math.round(s.playback.next.t * 1000) + RESERVE_MS)
  }
})

test('interrupção, suspensão e troca de sessão não repetem trechos pendentes', (t) => {
  const { frames, queue, at } = player(t)
  queue.push(snapshot(0), 'A')
  at(200)
  queue.push(snapshot(0.2), 'B')
  queue.reset()
  at(8000)
  assert.equal(frames.length, 1)
  queue.push(snapshot(8), 'C')
  at(8200)
  queue.push(snapshot(8.2), 'D')
  at(8300)
  queue.push({ ...snapshot(8.2), link: { signal: 'Sinal interrompido' } }, 'D')
  at(12000)
  queue.push(snapshot(12), 'E', null)
  assert.equal(frames.at(-1).s.playback.next, null)
  assert.equal(frames.at(-1).s.playback.start, 12000 + RESERVE_MS)
  queue.push({ ...snapshot(12.2), player: 2 }, 'F')
  at(16000)
  assert.deepEqual(frames.map((f) => f.map), ['A', 'C', 'D', 'E', 'F'])
})
