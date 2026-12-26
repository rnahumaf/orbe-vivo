import { Miniflare } from 'miniflare'
import { createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyDelta } from '../public/delta.js'

const origin = 'https://estacao.test'
const radio = origin + '/api/radio'
const invitation = 'convite-local'
const options = (dir, metrics, restricted = false) => ({
  modules: true, scriptPath: '.wrangler/bundle/worker.js', compatibilityDate: '2026-06-15',
  compatibilityFlags: ['nodejs_compat'], d1Databases: ['ACCOUNTS'], d1Persist: join(dir, 'accounts'),
  durableObjects: { PLANET: { className: 'Planet', useSQLite: true } }, durableObjectsPersist: join(dir, 'planet'),
  r2Buckets: ['MEDIA'], ratelimits: { ENTRIES: { namespace_id: '1001', simple: { limit: 12, period: 60 } } },
  bindings: { LOCAL_METRICS: '1', ...(restricted && {
    REGISTRATION_SHA256: createHash('sha256').update(invitation).digest('hex'),
  }) },
  handleRuntimeStdio(stdout, stderr) {
    for (const input of [stdout, stderr]) createInterface({ input }).on('line', (line) => {
      if (line.startsWith('{"steps":')) {
        const reading = JSON.parse(line)
        metrics.push(reading)
        console.log(reading)
      }
    })
  },
})
async function waitFor(fn, ms = 6000) {
  const start = Date.now()
  while (!fn()) {
    if (Date.now() - start > ms) throw new Error('Tempo esgotado em ' + fn.toString())
    await delay(40)
  }
}
async function connect(mf, cookie, binding) {
  const r = await mf.dispatchFetch(radio, { headers: { cookie, origin, Upgrade: 'websocket', player: 'forjado',
    ...(binding && { 'Sec-WebSocket-Protocol': 'orbe.' + binding }) } })
  assert.equal(r.status, 101)
  if (binding) assert.equal(r.headers.get('Sec-WebSocket-Protocol'), 'orbe.' + binding)
  const socket = r.webSocket
  const client = { socket, replies: new Map(), bytes: 0, frames: 0 }
  socket.addEventListener('message', ({ data }) => {
    client.bytes += Buffer.byteLength(data)
    const value = JSON.parse(data)
    if (value.state) {
      if (value.state.snapshot) client.binding = value.binding
      client.frames++
      client.state = applyDelta(client.state, value.state)
      if (value.scene) client.map = applyDelta(client.map, value.scene)
      if (data.includes('worldKey') || data.includes('code_hash')) client.leak = true
    } else client.replies.set(value.id, value)
  })
  socket.addEventListener('close', (event) => {
    client.closed = event.code
    if (socket.readyState === 2) { try { socket.close() } catch {} }
  })
  socket.accept()
  let id = 0
  client.call = async (path, body) => {
    const seq = ++id
    socket.send(JSON.stringify({ path, body, id: seq }))
    await waitFor(() => client.replies.has(seq))
    return client.replies.get(seq)
  }
  await waitFor(() => client.state)
  return client
}

test('duas sessões reais no workerd, queda, reinício, rádio e isolamento', { timeout: 75000 }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'orbe-poc-'))
  const metrics = []
  let mf = new Miniflare(options(folder, metrics, true))
  const auth = (path, data, cookie = '') => mf.dispatchFetch(origin + '/api/' + path, {
    method: 'POST', headers: { cookie, origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  const session = (response) => response.headers.get('set-cookie').split(';')[0]
  try {
    const bucket = await mf.getR2Bucket('MEDIA')
    await bucket.put('expedicao.mp3', '0123456789')
    const media = origin + '/expedicao.mp3'
    const meta = await mf.dispatchFetch(media, { method: 'HEAD' })
    assert.equal(meta.status, 200)
    assert.equal(meta.headers.get('content-length'), '10')
    assert.equal(await meta.text(), '')
    const part = await mf.dispatchFetch(media, { headers: { Range: 'bytes=3-6' } })
    assert.equal(part.status, 206)
    assert.equal(part.headers.get('content-range'), 'bytes 3-6/10')
    assert.equal(await part.text(), '3456')
    const cached = await mf.dispatchFetch(media, { headers: { 'If-None-Match': meta.headers.get('etag') } })
    assert.equal(cached.status, 304)
    const db = await mf.getD1Database('ACCOUNTS')
    for (const file of (await readdir('migrations')).filter((name) => name.endsWith('.sql')).sort())
      for (const statement of (await readFile('migrations/' + file, 'utf8')).split(';'))
        if (statement.trim()) await db.prepare(statement).run()
    for (const code of [undefined, 'errado', 'a'.repeat(129)])
      assert.equal((await auth('register', { name: 'intruso', code })).status, 403)
    await db.prepare("CREATE TRIGGER falha BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT,'falha local'); END").run()
    const failed = await auth('register', { name: 'aurora', code: invitation })
    assert.equal(failed.status, 503)
    assert.deepEqual(await failed.json(), { error: 'Estação indisponível. Tente novamente.' })
    assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM players').first()).total, 0)
    await db.prepare('DROP TRIGGER falha').run()
    const [a, b] = await Promise.all(['aurora', 'zenite'].map((name) => auth('register', { name, code: invitation })))
    assert.equal(a.status, 200)
    assert.equal(b.status, 200)
    const cookieA = session(a), cookieB = session(b), { code, binding } = await a.json()
    assert.equal((await auth('register', { name: 'terceiro', code: invitation })).status, 409)
    assert.equal((await auth('login', { name: 'aurora', code: 'x'.repeat(24) })).status, 401)
    assert.equal((await mf.dispatchFetch(radio, { headers: { origin, Upgrade: 'websocket' } })).status, 401)
    assert.equal((await mf.dispatchFetch(radio, { headers: { cookie: cookieB, origin: 'https://outra.test', Upgrade: 'websocket' } })).status, 403)
    const first = await connect(mf, cookieA, binding)
    const second = await connect(mf, cookieB)
    const mixed = await mf.dispatchFetch(radio, { headers: { cookie: cookieB, origin, Upgrade: 'websocket',
      'Sec-WebSocket-Protocol': 'orbe.' + binding } })
    assert.equal(mixed.status, 409)
    assert.equal(second.socket.readyState, 1)
    assert.equal(first.state.player, 1)
    assert.equal(second.state.player, 2)
    assert.match(first.binding, /^[a-f0-9]{64}$/)
    assert.notEqual(first.binding, second.binding)
    assert.ok((await first.call('metrics')).error)
    assert.equal(first.state.waiting, true)
    assert.equal(first.state.body, undefined)
    assert.equal(first.map, undefined)
    assert.deepEqual((await first.call('records')).result, [])
    const stop = { run: 1, op: 'brake', args: {}, serial: 1, nonce: crypto.randomUUID() }
    assert.ok((await first.call('command', { ...stop, serial: 2 })).error)
    assert.ok((await first.call('command', { ...stop, nonce: '' })).error)
    assert.ok((await first.call('command', { ...stop, op: 'tool', args: { code: 'lancar/v1', program: [] } })).error)
    const voice = { ...stop, op: 'voice', args: { text: 'Leitura de teste do segundo orbe' }, nonce: crypto.randomUUID() }
    const ack = await Promise.all([first.call('command', stop), second.call('command', voice)])
    for (const msg of ack) assert.equal(msg.result.link.receipts[0].status, 'em trânsito')
    assert.ok((await second.call('command', { ...stop, op: 'reset' })).error)
    assert.equal((await first.call('diary?channel=conversa')).result.rows.length, 0)
    await delay(1300)
    await mf.dispose()
    mf = new Miniflare(options(folder, metrics))
    assert.equal((await auth('register', { name: 'terceiro' })).status, 409)
    const old = await connect(mf, cookieA)
    const cookieBack = session(await auth('login', { name: 'aurora', code }))
    const back = await connect(mf, cookieBack)
    assert.equal(back.binding, first.binding)
    await waitFor(() => old.socket.readyState === 3)
    assert.equal(old.closed, 4002)
    assert.equal((await auth('logout', {}, cookieA)).status, 200)
    const other = await connect(mf, cookieB)
    assert.equal(other.state.player, 2)
    assert.equal(back.state.player, 1)
    const replay = await back.call('command', stop)
    assert.equal(replay.result.link.cursor, 1)
    assert.ok((await back.call('command', { ...stop, nonce: crypto.randomUUID() })).error)
    await waitFor(() => back.state.team?.length === 2 && other.state.team?.length === 2, 24000)
    assert.equal(back.state.seed, other.state.seed)
    assert.notDeepEqual(back.state.body, other.state.body)
    const area = 'atlas?x=' + Math.round(back.state.body.x) + '&y=' + Math.round(back.state.body.y) + '&radius=1&since='
    const base = (await back.call(area + 0)).result
    assert.ok(Object.keys(base.snapshot.known).length)
    const changes = (await back.call(area + base.version)).result
    assert.ok(Array.isArray(changes.edits))
    const updated = applyDelta(base.snapshot, changes)
    assert.ok(Object.values(updated.known).every((o) => o.at <= back.state.t + 0.25))
    assert.ok(back.map && other.map)
    assert.ok(back.state.link.age >= 15)
    await waitFor(() => other.state.link.receipts[0].status === 'recusado' && back.state.link.receipts[0].status === 'recebido', 24000)
    assert.equal(back.state.pilot.auto, false)
    assert.equal(other.state.pilot.auto, true)
    const rows = async (client) => (await client.call('diary?channel=conversa')).result.rows.filter((o) => o.tipo === 'voz')
    assert.equal((await rows(back)).length, 0)
    assert.equal((await rows(other)).length, 1)
    assert.ok((await back.call('records')).result.every((p) => p.at <= back.state.t + 0.25))
    assert.ok(!back.leak && !other.leak)
    for (const client of [back, other]) console.log({ player: client.state.player, bytes: client.bytes,
      frames: client.frames, age: client.state.link.age, at: client.state.link.receipts[0].at })
    assert.equal((await auth('logout', {}, cookieB)).status, 200)
    await waitFor(() => other.socket.readyState === 3)
    assert.equal(other.closed, 4001)
    assert.equal((await mf.dispatchFetch(radio, { headers: { cookie: cookieB, origin, Upgrade: 'websocket' } })).status, 401)
    const accounts = await mf.getD1Database('ACCOUNTS')
    await accounts.prepare('UPDATE sessions SET expires=?').bind(Date.now() + 2500).run()
    const expiring = await connect(mf, cookieBack)
    await waitFor(() => back.closed === 4002 && expiring.closed === 4001)
    assert.equal((await mf.dispatchFetch(radio, { headers: { cookie: cookieBack, origin, Upgrade: 'websocket' } })).status, 401)
    // A instância pode sair da memória. Compare o relógio salvo, pois o
    // contador local de passos volta a zero quando o alarme recria a sala.
    await waitFor(() => metrics.at(-1)?.clients === 0)
    const idle = metrics.at(-1).simulated
    await waitFor(() => metrics.some((m) => !m.clients && m.simulated > idle), 22000)
  } finally {
    await mf.dispose()
    if (folder.startsWith(join(tmpdir(), 'orbe-poc-'))) await rm(folder, { recursive: true, force: true })
  }
})
