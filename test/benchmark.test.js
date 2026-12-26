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
const diagnostic = { pose_count: 10, pose_p95_ms: 102.56, pose_pauses: 1, captures: 40, render_p95_ms: 8.71 }
const legacy = { pose_count: null, pose_p95_ms: null, pose_pauses: null, captures: null, render_p95_ms: null }
const tails = { raf_p99_ms: 22, draw_p99_ms: 80, pose_p99_ms: 105, render_p99_ms: 10 }
const noTails = { raf_p99_ms: null, draw_p99_ms: null, pose_p99_ms: null, render_p99_ms: null }

function request(data) {
  return new Request('https://example.invalid/api/measure', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
}
const session = { player: 'jogador-ficticio' }
const rate = { limit: async ({ key }) => ({ success: key === 'measurements' }) }
function environment(db) {
  return { ENTRIES: rate, ACCOUNTS: {
    prepare: (sql) => ({ bind: (...args) => () => db.prepare(sql).run(...args) }),
    batch: (queries) => queries.map((query) => query()),
  } }
}

test('a migração persiste somente os agregados e remove amostras com seis horas na próxima gravação', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(readFileSync(new URL('../migrations/0003_measurements.sql', import.meta.url), 'utf8'))
  const env = environment(db)
  const old = Object.keys(payload)
  db.prepare('INSERT INTO measurements(bucket,' + old.join(',') + ') VALUES(?' + ',?'.repeat(old.length) + ')')
    .run(Math.floor(Date.now() / 60000), ...Object.values(payload))
  db.exec(readFileSync(new URL('../migrations/0004_motion.sql', import.meta.url), 'utf8'))
  const { bucket: previousMinute, ...prior } = db.prepare('SELECT * FROM measurements').get()
  assert.ok(Number.isInteger(previousMinute))
  assert.deepEqual(prior, { ...payload, ...legacy })
  db.exec(readFileSync(new URL('../migrations/0005_percentiles.sql', import.meta.url), 'utf8'))
  assert.deepEqual({ ...db.prepare('SELECT * FROM measurements').get() }, { bucket: previousMinute, ...prior, ...noTails })
  db.exec('UPDATE measurements SET bucket = bucket - 360')
  const next = { ...payload, mode: 'known', draw_count: 0, draw_fps: 0, draw_p95_ms: null, draw_pauses: 0 }
  assert.equal((await measure(request(next), env, session)).status, 200)
  const rows = db.prepare('SELECT * FROM measurements').all()
  assert.equal(rows.length, 1)
  const { bucket, ...saved } = rows[0]
  assert.ok(Number.isInteger(bucket))
  assert.deepEqual(saved, { ...next, ...legacy, ...noTails })
  const extended = { ...payload, ...diagnostic }
  assert.equal((await measure(request(extended), env, session)).status, 200)
  const { bucket: minute, ...stats } = db.prepare('SELECT * FROM measurements WHERE pose_count IS NOT NULL').get()
  assert.ok(Number.isInteger(minute))
  assert.deepEqual(stats, { ...extended, ...noTails })
  assert.equal((await measure(request(payload), env, session)).status, 200)
  assert.equal((await measure(request({ ...extended, ...tails }), env, session)).status, 200)
  const { bucket: latest, ...sample } = db.prepare('SELECT * FROM measurements WHERE pose_p99_ms IS NOT NULL').get()
  assert.ok(Number.isInteger(latest))
  assert.deepEqual(sample, { ...extended, ...tails })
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
  for (const changes of [{ raf_p99_ms: null }, { draw_p99_ms: 71 }, { pose_p99_ms: 8001 }, { render_p99_ms: -1 },
    { render_p99_ms: undefined }, { pose_p99_ms: 103.001 }, { raf_p95_ms: null, raf_count: 1, raf_fps: 0.13 }])
    assert.equal((await measure(request({ ...payload, ...diagnostic, ...tails, ...changes }), env, session)).status, 400)
  }
  for (const changes of [{ pose_count: 1 }, { render_p95_ms: 2 }, { ...diagnostic, captures: undefined },
    { ...diagnostic, x: 2 }, { ...diagnostic, t: 0 }, { ...diagnostic, captures: 120 }, { ...diagnostic, captures: -1 },
    { ...diagnostic, pose_count: 120 }, { ...diagnostic, pose_count: 1 }, { ...diagnostic, pose_count: 1.5 },
    { ...diagnostic, pose_pauses: 10 }, { ...diagnostic, pose_p95_ms: null }, { ...diagnostic, pose_p95_ms: 8001 },
    { ...diagnostic, render_p95_ms: -1 }, { ...diagnostic, render_p95_ms: null }, { ...diagnostic, render_p95_ms: 1.001 }])
    assert.equal((await measure(request({ ...payload, ...changes }), env, session)).status, 400)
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
    raf_fps: 50, draw_fps: 10.13, raf_p95_ms: 20, draw_p95_ms: 100, raf_p99_ms: 20, draw_p99_ms: 100, draw_pauses: 79 })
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

test('O ensaio distingue movimento, desenhos repetidos e capturas sem enviar pose ou relógio do mundo', async (t) => {
  const { measureFrames: start } = await import('../public/benchmark.js?motion')
  const doc = new EventTarget(), posts = []
  doc.getElementById = () => null
  let now = 0, tick
  const page = Object.assign(new EventTarget(), {
    innerWidth: 390, innerHeight: 800, document: doc, location: { search: '?medir=1' },
    navigator: { userAgent: 'iPhone AppleWebKit Version/17.0 Mobile Safari/604.1' },
    performance: { now: () => now },
    requestAnimationFrame(fn) { tick = fn; return 1 },
    cancelAnimationFrame() { tick = undefined },
    async fetch(path, options) { posts.push(options.body) },
  })
  globalThis.window = page
  t.after(() => { delete globalThis.window })
  start()
  const pose = { x: 7754.23, y: -3888.96, z: 3, angle: 1, spinL: 0, spinR: 0, pitch: 0, roll: 0 }
  let capture = 19834.97
  function draw(at, ms) {
    now = at
    page.orbeFrame({ width: 449, height: 460 }, 'visor', 1.15, pose, capture, ms)
  }
  function finish(at) {
    now = at
    tick()
    const raw = posts.at(-1)
    assert.ok(Buffer.byteLength(raw) < 768)
    assert.doesNotMatch(raw, /7754\.23|3888\.96|19834\.97/)
    return JSON.parse(raw)
  }
  draw(0, 5)
  for (const [i, key] of Object.keys(pose).entries()) {
    pose[key]++
    draw(i === 7 ? 320 : 20 * (i + 1), 5)
  }
  capture++
  draw(340, 8.712)
  capture++
  draw(360, 50)
  for (let i = 0; i < 9; i++) draw(380 + i * 20, 5)
  const moving = finish(8000)
  assert.deepEqual(moving, { ...payload, raf_count: 1, raf_fps: 0.13, raf_p95_ms: null,
    draw_count: 20, draw_fps: 2.5, draw_p95_ms: 180, pose_count: 8, pose_p95_ms: 180, pose_pauses: 1,
    captures: 2, render_p95_ms: 8.71, raf_p99_ms: null, draw_p99_ms: 180, pose_p99_ms: 180, render_p99_ms: 50 })
  pose.x++
  capture++
  draw(8020, 1)
  draw(8100, 2)
  const still = finish(16000)
  assert.deepEqual([still.draw_count, still.pose_count, still.pose_p95_ms, still.pose_pauses, still.captures, still.render_p95_ms],
    [2, 0, null, 0, 0, 2])
  draw(16020, 5)
  pose.z++
  draw(18020, 4)
  const one = finish(24000)
  assert.deepEqual([one.pose_count, one.pose_p95_ms, one.pose_pauses], [1, null, 0])
  const empty = finish(32000)
  assert.deepEqual([empty.draw_count, empty.pose_count, empty.pose_p95_ms, empty.captures, empty.render_p95_ms],
    [0, 0, null, 0, null])
  finish(40000)
  finish(48000)
  assert.equal(posts.length, 6)
  assert.equal(page.orbeFrame, undefined)
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  for (const migration of ['0003_measurements', '0004_motion', '0005_percentiles'])
    db.exec(readFileSync(new URL('../migrations/' + migration + '.sql', import.meta.url), 'utf8'))
  const env = environment(db)
  for (const raw of posts)
    assert.equal((await measure(request(JSON.parse(raw)), env, session)).status, 200)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM measurements').get().n, 6)
})
