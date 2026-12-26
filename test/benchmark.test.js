import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { measure } from '../cloud/benchmark.js'
import { measureFrames } from '../public/benchmark.js'

const payload = {
  browser: 'safari-iphone', mode: 'visor', orientation: 'portrait',
  viewport_w: 390, viewport_h: 800, canvas_w: 449, canvas_h: 460, factor: 1.15,
  active_ms: 8000, raf_count: 480, draw_count: 120, raf_fps: 60, draw_fps: 15,
  raf_p95_ms: 16.71, draw_p95_ms: 72, raf_pauses: 0, draw_pauses: 1,
}

function request(data) {
  return new Request('https://example.invalid/api/measure', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
}
const session = { player: 'jogador-ficticio' }
const rate = { limit: async ({ key }) => ({ success: key === 'measurements' }) }

test('a migração persiste somente os agregados e remove amostras com seis horas na próxima gravação', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(readFileSync(new URL('../migrations/0003_measurements.sql', import.meta.url), 'utf8'))
  const env = { ENTRIES: rate, ACCOUNTS: {
    prepare: (sql) => ({ bind: (...args) => () => db.prepare(sql).run(...args) }),
    batch: (queries) => queries.map((query) => query()),
  } }
  assert.equal((await measure(request(payload), env, session)).status, 200)
  db.exec('UPDATE measurements SET bucket = bucket - 360')
  const next = { ...payload, mode: 'known', draw_count: 0, draw_fps: 0, draw_p95_ms: null, draw_pauses: 0 }
  assert.equal((await measure(request(next), env, session)).status, 200)
  const rows = db.prepare('SELECT * FROM measurements').all()
  assert.equal(rows.length, 1)
  const { bucket, ...saved } = rows[0]
  assert.ok(Number.isInteger(bucket))
  assert.deepEqual(saved, next)
})

test('a rota bloqueia amostras identificadas, incoerentes, grandes ou fora da cota', async () => {
  const env = { ENTRIES: rate }
  assert.equal((await measure(request(payload), env, null)).status, 401)
  assert.equal((await measure(request(payload), { ENTRIES: { limit: () => ({ success: false }) } }, session)).status, 429)
  assert.equal((await measure(request('x'.repeat(900)), env, session)).status, 413)
  for (const changes of [{ name: 'pessoa' }, { browser: 'agente completo' }, { mode: 'path' },
    { orientation: 'landscape' }, { canvas_w: -1 }, { viewport_h: 50000 }, { factor: '1.15' },
    { active_ms: 7999 }, { raf_fps: 70 }, { draw_count: 1.5 }, { draw_p95_ms: null }, { raf_pauses: 481 },
    { draw_pauses: undefined }]) {
    assert.equal((await measure(request({ ...payload, ...changes }), env, session)).status, 400)
  }
})

test('o link explícito mede RAF e desenhos separados, ignora entrada, rotação e tempo oculto e para no sexto envio', (t) => {
  const doc = new EventTarget()
  const mode = { value: 'global' }, entry = { open: true }, waiting = { hidden: false }
  doc.getElementById = (id) => ({ entry, mode, waiting })[id]
  let now = 0, tick
  const posts = []
  const page = Object.assign(new EventTarget(), {
    innerWidth: 390, innerHeight: 800, document: doc, location: { search: '' },
    navigator: { userAgent: 'iPhone AppleWebKit Version/17.0 Mobile Safari/604.1' },
    performance: { now: () => now },
    requestAnimationFrame(fn) { tick = fn; return 1 },
    cancelAnimationFrame() { tick = undefined },
    async fetch(path, options) {
      posts.push({ path, data: JSON.parse(options.body), policy: options.referrerPolicy, scope: options.mode })
    },
  })
  globalThis.window = page
  t.after(() => { delete globalThis.window })
  measureFrames()
  assert.equal(page.orbeFrame, undefined)
  page.location.search = '?medir=1'
  measureFrames()
  const draw = () => page.orbeFrame({ width: 449, height: 460 }, mode.value, 1.15)
  function step(ms) {
    now += ms
    const run = tick
    tick = undefined
    run?.()
  }
  draw()
  step(9000)
  entry.open = false
  draw()
  step(9000)
  waiting.hidden = true
  draw()
  step(2000)
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  step(30000)
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  draw()
  for (let i = 1; i <= 400; i++) {
    if (i % 5 === 0) draw()
    step(20)
  }
  assert.equal(posts.length, 1)
  const first = posts[0]
  assert.equal(first.path, '/api/measure')
  assert.equal(first.policy, 'origin')
  assert.equal(first.scope, 'same-origin')
  assert.deepEqual(first.data, { ...payload, mode: 'global', raf_count: 400, draw_count: 81,
    raf_fps: 50, draw_fps: 10.13, raf_p95_ms: 20, draw_p95_ms: 100, draw_pauses: 79 })
  page.innerWidth = 800
  page.innerHeight = 390
  page.dispatchEvent(new Event('orientationchange'))
  draw()
  step(600)
  assert.equal(tick, undefined)
  mode.value = 'visor'
  draw()
  step(300)
  draw()
  step(7700)
  assert.equal(posts[1].data.orientation, 'landscape')
  assert.equal(posts[1].data.raf_pauses, 1)
  assert.equal(posts[1].data.draw_pauses, 1)
  for (let n = 0; n < 7; n++) step(8000)
  assert.equal(posts.length, 6)
  assert.equal(page.orbeFrame, undefined)
  assert.equal(tick, undefined)
  measureFrames()
  assert.equal(page.orbeFrame, undefined)
})
