import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { createSoundscape } from '../public/audio.js'
import { Playback, RESERVE_MS } from '../public/playback.js'
import { observeHistory } from '../public/observatory.js'

function globals(t, mocks) {
  for (const [name, value] of Object.entries(mocks)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else delete globalThis[name]
    })
  }
}

function channel(t) {
  let player
  const starts = []
  globals(t, {
    AudioContext: undefined, webkitAudioContext: undefined,
    Audio: class {
      constructor() { player = this }
      play() { starts.push(this.currentTime); return Promise.resolve() }
      pause() {}
    },
  })
  const sound = createSoundscape()
  const stream = new Playback((s) => sound.update(s, s.body))
  t.after(() => { stream.reset(); sound.silence() })
  sound.toggle()
  player.currentTime = 33.6
  player.ontimeupdate()
  const moving = (at, impactAt) => ({
    sceneId: 1, player: 1, t: at, weather: 'Céu aberto',
    body: { x: 30, y: 10, left: 12, right: 12, items: [], impactAt },
    acoustic: { speed: 1 }, link: { age: 15, signal: 'Conectado', receipts: [] },
  })
  return { stream, moving, starts }
}

test('a retomada após uma lacuna de quadros não toca a colisão do trecho descartado', (t) => {
  const { stream, moving, starts } = channel(t)
  stream.push(moving(25), {})
  stream.push(moving(41, 25.1), {})
  assert.ok(starts.includes(0))
  assert.ok(!starts.includes(37.9))
})

test('o primeiro trecho confirmado preserva a batida que ocorre após a apresentação inicial', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 })
  t.mock.method(performance, 'now', () => Date.now())
  const { stream, moving, starts } = channel(t)
  stream.push(moving(25), {})
  t.mock.timers.tick(200)
  stream.push(moving(25.2, 25.1), {})
  t.mock.timers.tick(RESERVE_MS - 200)
  assert.ok(!starts.includes(37.9))
  t.mock.timers.tick(201)
  assert.equal(starts.filter((value) => value === 37.9).length, 1)
})

test('fechar e reabrir o observatório ignora a consulta antiga e mantém só um temporizador', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const elements = new Map()
  const ctx = { clearRect() {}, beginPath() {}, lineTo() {}, stroke() {}, fillRect() {} }
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, {
      value: id === 'period' ? '300' : 'solar', valueAsNumber: 0, max: 0,
      add() {}, showModal() { this.open = true }, querySelector: get, getContext: () => ctx,
    })
    return elements.get(id)
  }
  globals(t, { document: { getElementById: get }, Option: class {} })
  const calls = []
  observeHistory((path) => new Promise((resolve) => calls.push({ path, resolve })))
  get('observatory').onclick()
  get('observations').open = false
  get('observations').onclose()
  get('observatory').onclick()
  const reading = (at) => [{ at, solar: 10, temperature: 20, weather: 'Céu aberto' }]
  calls[1].resolve(reading(20))
  await setImmediate()
  calls[0].resolve(reading(10))
  await setImmediate()
  t.mock.timers.tick(4000)
  assert.deepEqual(calls.slice(2).map((r) => r.path), ['records?since=20'])
})
