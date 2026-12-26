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
const measureOffline = process.env.ORBE_OFFLINE_MINUTE === '1'
const privateMarker = 'controle-exclusivo-zenite'
const options = (dir, metrics, restricted = false) => ({
  modules: true, scriptPath: '.wrangler/bundle/worker.js', compatibilityDate: '2026-06-15',
  compatibilityFlags: ['nodejs_compat'], d1Databases: ['ACCOUNTS'], d1Persist: join(dir, 'accounts'),
  durableObjects: { PLANET: { className: 'Planet', useSQLite: true } }, durableObjectsPersist: join(dir, 'planet'),
  r2Buckets: ['MEDIA'], ratelimits: { ENTRIES: { namespace_id: '1001', simple: { limit: 12, period: 60 } } },
  bindings: { LOCAL_METRICS: '1', ...(restricted && {
    REGISTRATION_SHA256: createHash('sha256').update(invitation).digest('hex'),
  }) },
  handleRuntimeStdio(stdout, stderr) {
    let alarmAt
    for (const input of [stdout, stderr]) createInterface({ input }).on('line', (line) => {
      if (line === 'alarme sem clientes') alarmAt = performance.now()
      if (line.startsWith('{"steps":')) {
        const reading = JSON.parse(line)
        if (alarmAt != null) {
          reading.alarmMs = Math.round(performance.now() - alarmAt)
          alarmAt = null
        }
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
async function connect(mf, cookie, binding, endpoint = radio) {
  const r = await mf.dispatchFetch(endpoint, { headers: { cookie, origin, Upgrade: 'websocket', player: 'forjado',
    ...(binding && { 'Sec-WebSocket-Protocol': 'orbe.' + binding }) } })
  assert.equal(r.status, 101)
  if (binding) assert.equal(r.headers.get('Sec-WebSocket-Protocol'), 'orbe.' + binding)
  const socket = r.webSocket
  const client = { socket, replies: new Map(), bytes: 0, frames: 0 }
  socket.addEventListener('message', ({ data }) => {
    client.bytes += Buffer.byteLength(data)
    const value = JSON.parse(data)
    if (data.includes('meta-privada-leste')) client.receivedGoal = true
    if (data.includes('chave-ficticia-nival')) client.leak = true
    if (data.includes(privateMarker)) client.receivedSource = true
    if (/"(worldKey|legacyGeology|mappedRegions|extractions|code_hash|password_hash|password|seed|registers|hasKey|usageRevision)"/.test(data)) client.leak = true
    if (value.state) {
      if (value.state.snapshot) client.binding = value.binding
      client.frames++
      client.state = applyDelta(client.state, value.state)
      if (value.scene) client.map = applyDelta(client.map, value.scene)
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

async function migrate(mf) {
  const db = await mf.getD1Database('ACCOUNTS')
  for (const file of (await readdir('migrations')).filter((name) => name.endsWith('.sql')).sort())
    for (const statement of (await readFile('migrations/' + file, 'utf8')).split(';'))
      if (statement.trim()) await db.prepare(statement).run()
  return db
}

test('Nival público reúne contas antigas e novas no mesmo planeta e retoma cada orbe depois do reinício',
  { timeout: 50000 }, async () => {
    const folder = await mkdtemp(join(tmpdir(), 'orbe-poc-'))
    const settings = options(folder, [], true)
    settings.bindings.OPENROUTER_API_KEY_bichinho_virtual = 'chave-ficticia-nival'
    let accepted = 0
    settings.outboundService = async (req) => {
      if (req.url !== 'https://openrouter.ai/api/v1/decisions' ||
          req.headers.get('Authorization') !== 'Bearer chave-ficticia-nival') return new Response(null, { status: 401 })
      const { model, state, questions } = await req.json()
      if (model === 'typesafe/jev-1.16' && state[1].image_url.url.startsWith('data:image/png;base64,') &&
          JSON.parse(state[0]).objetivo === 'meta-privada-leste') accepted++
      const answers = Object.fromEntries(Object.entries(questions).map(([key, q]) =>
        [key, { type: 'choice', choice: Object.keys(q.criteria)[0] }]))
      return Response.json({ model, answers, usage: { cost: 0.00004 } })
    }
    let mf = new Miniflare(settings)
    const send = (path, data, cookie = '') => mf.dispatchFetch(origin + '/api/' + path, {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(data),
    })
    const cookie = (r) => r.headers.get('Set-Cookie').split(';')[0]
    const password = 'Nave de teste lunar 370'
    const nival = radio + '?mundo=nival'
    try {
      await migrate(mf)
      const previous = await send('register', { name: 'estrela', code: invitation })
      const { binding } = await previous.json()
      assert.equal((await send('password', { name: 'estrela', binding, password })).status, 401)
      assert.equal((await send('password', { name: 'estrela', binding, password }, cookie(previous))).status, 200)
      const old = await connect(mf, cookie(previous), binding, nival)
      const group = [old]
      for (const name of ['alfa', 'beta', 'gama']) {
        const result = await send('register', { name, password, room: 'forjada' })
        assert.equal(result.status, 200)
        const data = await result.json()
        assert.equal(data.original, false)
        assert.equal(data.code, undefined)
        assert.equal((await mf.dispatchFetch(radio + '?mundo=original',
          { headers: { origin, cookie: cookie(result), Upgrade: 'websocket' } })).status, 400)
        group.push(await connect(mf, cookie(result), data.binding, name === 'beta' ? radio : nival))
      }
      assert.equal((await send('register', { name: 'ALFA', password })).status, 409)
      assert.equal((await send('login', { name: 'alfa', password: password + '1' })).status, 401)
      assert.deepEqual(group.map((c) => c.state.player), [1, 2, 3, 4])
      const order = { run: 1, op: 'firmware', args: { source: 'orbe 1\nelse -> wait' }, serial: 1, nonce: crypto.randomUUID() }
      assert.equal((await group[2].call('command', order)).result.link.cursor, 1)
      await waitFor(() => group[2].state.link.receipts[0]?.status === 'recebido' &&
        group.every((c) => c.state.team?.length === group.length), 6000)
      assert.equal(new Set(group.map((c) => c.state.texture)).size, 1)
      for (const [i, c] of group.entries()) {
        assert.equal(c.leak, undefined)
        assert.equal(c.state.link.cursor, Number(i === 2))
        assert.deepEqual(c.state.team.map((o) => o.player), [1, 2, 3, 4])
      }
      const goal = { run: 1, op: 'objective', args: { text: 'meta-privada-leste' }, serial: 1, nonce: crypto.randomUUID() }
      assert.equal((await group[1].call('command', goal)).result.link.cursor, 1)
      assert.ok((await group[1].call('command', { ...goal, nonce: crypto.randomUUID(), serial: 2 })).error)
      await waitFor(() => group[1].state.expedition?.jev?.goal === goal.args.text)
      await waitFor(() => accepted && group[1].state.expedition?.jev?.status === 'planned', 26000)
      for (const [i, client] of group.entries()) {
        assert.equal(!!client.receivedGoal, i === 1)
        assert.equal(client.leak, undefined)
      }
      await mf.dispose()
      mf = new Miniflare(settings)
      for (const [i, name] of ['estrela', 'alfa', 'beta', 'gama'].entries()) {
        const login = await send('login', { name, password })
        assert.equal(login.status, 200)
        const again = await connect(mf, cookie(login), group[i].binding, nival)
        assert.equal(again.state.player, i + 1)
        assert.equal(again.state.link.cursor, Number(i === 1 || i === 2))
        await waitFor(() => again.state.expedition?.jev)
        assert.equal(again.state.expedition.jev.goal, i === 1 ? goal.args.text : '')
        assert.equal(again.leak, undefined)
        if (i === 2) {
          const fw = again.state.expedition.firmware
          assert.equal(fw.version, 1)
          const active = { ...goal, args: { text: 'Explore o terreno.', activateFrom: fw.version },
            serial: 2, nonce: crypto.randomUUID() }
          const reply = await again.call('command', active)
          assert.equal(reply.result.link.cursor, 2)
          await waitFor(() => again.state.expedition.firmware.factory &&
            again.state.link.receipts.at(-1)?.status === 'recebido')
          assert.equal(again.state.expedition.jev.goal, active.args.text)
          assert.equal(again.state.expedition.firmware.versions[0].version, 1)
          const initial = again.state.expedition.metrics.distance
          await waitFor(() => !again.state.inside && again.state.expedition.metrics.distance > initial + 0.5, 24000)
        }
      }
    } finally {
      await mf.dispose()
      if (folder.startsWith(join(tmpdir(), 'orbe-poc-'))) await rm(folder, { recursive: true, force: true })
    }
  })

test('a conta original acessa Nival sem transferir comandos, vagas ou a missão anterior', { timeout: 50000 }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'orbe-poc-'))
  const mf = new Miniflare(options(folder, [], true))
  try {
    const db = await migrate(mf)
    const entry = await mf.dispatchFetch(origin + '/api/register', {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'norte', code: invitation }),
    })
    const cookie = entry.headers.get('set-cookie').split(';')[0]
    const { binding } = await entry.json()
    const destination = radio + '?mundo=nival'
    const headers = { origin, Upgrade: 'websocket' }
    assert.equal((await mf.dispatchFetch(destination, { headers })).status, 401)
    assert.equal((await mf.dispatchFetch(radio + '?mundo=outra', { headers: { ...headers, cookie } })).status, 400)
    const home = await connect(mf, cookie, binding, radio + '?mundo=original')
    const hold = { run: 1, op: 'firmware', args: { source: 'orbe 1\nelse -> wait' }, serial: 1, nonce: crypto.randomUUID() }
    assert.ok((await home.call('command', { ...hold, op: 'objective', args: { text: 'meta-privada-leste' } })).error)
    assert.equal((await home.call('command', hold)).result.link.cursor, 1)
    const nival = await connect(mf, cookie, binding, destination)
    assert.equal(nival.state.player, 1)
    assert.equal(nival.state.link.cursor, 0)
    assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM players').first()).total, 1)
    await waitFor(() => nival.state.expedition?.science && home.state.link.cursor === 1, 6000)
    assert.equal(nival.state.team.length, 1)
    assert.equal(nival.state.pilot.auto, true)
    assert.equal(home.state.link.cursor, 1)
    assert.equal(home.socket.readyState, 1)
    await waitFor(() => home.state.link.receipts[0]?.status === 'recebido', 20000)
    assert.equal(home.state.pilot.auto, true)
    assert.equal(home.state.expedition.firmware.version, 1)
    assert.ok(nival.state.expedition.firmware.factory)
    assert.equal(nival.state.link.cursor, 0)
    assert.equal(nival.state.pilot.auto, true)
    await mf.dispatchFetch(origin + '/api/logout', { method: 'POST', headers: { origin, cookie } })
    await waitFor(() => home.closed === 4001 && nival.closed === 4001)
  } finally {
    await mf.dispose()
    if (folder.startsWith(join(tmpdir(), 'orbe-poc-'))) await rm(folder, { recursive: true, force: true })
  }
})

test('duas sessões reais no workerd, queda, reinício, rádio e isolamento', { timeout: measureOffline ? 160000 : 75000 }, async () => {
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
    const db = await migrate(mf)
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
    assert.equal(first.state.waiting, false)
    assert.ok(first.state.body && first.map)
    assert.equal(first.state.link.seconds, 0)
    assert.ok(first.state.link.age < 1.5)
    assert.ok((await first.call('records')).result.every((p) => p.at <= first.state.t + 0.25))
    const factory = { run: 1, op: 'firmware', args: { factory: true }, serial: 1, nonce: crypto.randomUUID() }
    assert.ok((await first.call('command', { ...factory, serial: 2 })).error)
    assert.ok((await first.call('command', { ...factory, nonce: '' })).error)
    for (const [op, args] of [['brake', {}], ['auto', {}], ['pulse', { left: 60, right: 60 }], ['tool', { code: 'limpar' }]]) {
      assert.ok((await first.call('command', { ...factory, op, args })).error)
    }
    assert.ok((await first.call('command', { ...factory, op: 'tool', args: { code: 'lancar/v1', program: [] } })).error)
    assert.ok((await second.call('command', { ...factory, op: 'voice', args: { text: 'Consulta' } })).error)
    const source = ('orbe 1\nelse -> wait\n# ' + privateMarker).padEnd(4096, '\t')
    const program = { ...factory, op: 'firmware', args: { source }, nonce: crypto.randomUUID() }
    for (const args of [{ source: 'orbe 1\nelse -> process.exit()' }, { source, factory: true },
      { source: source.slice(1) + 'ã' }, { factory: false }, { version: 0 }, { source, player: 1 }])
      assert.ok((await second.call('command', { ...program, args })).error)
    const ack = await Promise.all([first.call('command', factory), second.call('command', program)])
    for (const msg of ack) assert.equal(msg.result.link.receipts[0].status, 'aguardando confirmação')
    const invalid = await second.call('command', { ...factory, serial: 2, op: 'tool', args: { code: 'guardar/v0' } })
    assert.ok(invalid.error)
    await waitFor(() => second.receivedSource && first.state.link.receipts[0]?.status === 'recebido', 2000)
    assert.ok(!first.receivedSource && second.receivedSource)
    assert.ok((await second.call('command', { ...factory, op: 'reset' })).error)
    const log = (await first.call('diary?channel=conversa')).result.rows
    assert.ok(log.length > 0 && !JSON.stringify(log).includes(privateMarker))
    assert.ok(log.every((row) => row.player == null || row.player === first.state.player))
    await delay(1300)
    await mf.dispose()
    mf = new Miniflare(options(folder, metrics, true))
    assert.equal((await auth('register', { name: 'terceiro', code: invitation })).status, 409)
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
    const replay = await back.call('command', factory)
    assert.equal(replay.result.link.cursor, 1)
    assert.ok((await back.call('command', { ...factory, nonce: crypto.randomUUID() })).error)
    await waitFor(() => back.state.team?.length === 2 && other.state.team?.length === 2, 24000)
    assert.ok(Number.isSafeInteger(back.state.texture))
    assert.equal(back.state.texture, other.state.texture)
    assert.notDeepEqual(back.state.body, other.state.body)
    assert.deepEqual(other.state.options, [])
    assert.equal(other.state.expedition.firmware.version, 1)
    assert.ok(!back.receivedSource && other.receivedSource)
    assert.ok(back.state.inside && other.state.inside)
    const own = back.state.expedition.locker.map((o) => o.id)
    assert.ok(own.length > 0)
    assert.ok(other.state.expedition.locker.every((o) => !own.includes(o.id)))
    // A primeira imagem chega do abrigo. O solo só pode entrar no atlas
    // depois que a saída pela porta também chega à estação.
    await waitFor(() => !back.state.inside && !back.state.body.crossing, 23000)
    assert.ok(back.state.body.items.some((o) => o.type === 'explorador'))
    await waitFor(() => back.state.expedition.science.survey)
    const measured = back.state.expedition.science
    assert.ok(measured.survey.at <= back.state.t)
    assert.ok(measured.transect.length > 0 && measured.transect.length <= 32)
    const area = 'atlas?x=' + Math.round(back.state.body.x) + '&y=' + Math.round(back.state.body.y) + '&radius=1&since='
    const base = (await back.call(area + 0)).result
    assert.ok(Object.keys(base.snapshot.known).length)
    const changes = (await back.call(area + base.version)).result
    assert.ok(Array.isArray(changes.edits))
    const updated = applyDelta(base.snapshot, changes)
    assert.ok(Object.values(updated.known).every((o) => o.at <= back.state.t + 0.25))
    assert.ok(back.map && other.map)
    assert.equal(back.state.link.seconds, 0)
    assert.ok(back.state.link.age < 1.5)
    await waitFor(() => other.state.link.receipts[0].status === 'recebido' && back.state.link.receipts[0].status === 'recebido', 24000)
    const firmware = other.state.expedition.firmware, receipt = other.state.link.receipts[0]
    assert.equal(receipt.status, 'recebido')
    assert.ok(receipt.at >= receipt.sent && receipt.at - receipt.sent < 0.3)
    assert.ok(firmware.activatedAt === receipt.at && firmware.activatedAt <= other.state.t)
    assert.equal(firmware.version, 1)
    assert.ok(firmware.source.includes(privateMarker))
    assert.ok(back.state.expedition.firmware.factory)
    assert.ok(!back.receivedSource && other.receivedSource)
    const chart = (await other.call('chart?cursor=0&at=' + other.state.t)).result
    assert.ok(Array.isArray(chart.route) && Array.isArray(chart.spans))
    assert.ok(chart.spans.every((band) => band.length === 3 && band.every(Number.isInteger)))
    assert.ok(!JSON.stringify(chart).includes(privateMarker))
    assert.equal(chart.samples, undefined)
    await delay(1100)
    await waitFor(() => back.state.t >= measured.survey.at + 1.5)
    const soil = (await back.call('chart?cursor=0&at=' + back.state.t)).result
    assert.ok(soil.samples.length > 0)
    assert.ok(soil.samples.every(([x, y, at, ...values]) => at <= back.state.t && values.length === 4 &&
      values.every(Number.isFinite) && soil.spans.some(([a, b, n]) => b === y && x >= a && x < a + n)))
    assert.equal(back.state.pilot.auto, true)
    assert.equal(other.state.link.cursor, 1)
    assert.equal(other.state.link.receipts.length, 1)
    assert.equal(other.state.pilot.auto, true)
    const rows = async (client) => (await client.call('diary?channel=conversa')).result.rows.filter((o) =>
      o.tipo === 'piloto' && o.texto.includes('Firmware v1 ativo'))
    assert.equal((await rows(back)).length, 0)
    assert.equal((await rows(other)).length, 1)
    assert.ok((await back.call('records')).result.every((p) => p.at <= back.state.t + 0.25))
    assert.ok(!back.leak && !other.leak && !first.leak && !second.leak && !back.receivedSource)
    for (const client of [back, other]) console.log({ player: client.state.player, bytes: client.bytes,
      frames: client.frames, age: client.state.link.age, at: client.state.link.receipts[0].at })
    if (measureOffline) {
      // A primeira passagem mede o navegador conectado. Para a segunda
      // restaure a fábrica e deixe os pacotes viajarem sem clientes.
      const resume = await Promise.all([
        back.call('command', { ...factory, serial: 2, nonce: crypto.randomUUID() }),
        other.call('command', { ...program, serial: 2, args: { factory: true }, nonce: crypto.randomUUID() }),
      ])
      for (const msg of resume) assert.equal(msg.result.link.receipts.at(-1).status, 'aguardando confirmação')
    }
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
    if (measureOffline) {
      // O primeiro alarme ainda pode ser o programado com a sala online.
      // O seguinte mede um intervalo inteiro sem navegador nem comandos.
      const from = metrics.at(-1)
      await waitFor(() => metrics.at(-1).simulated > from.simulated, 78000)
      const to = metrics.at(-1), seconds = to.simulated - from.simulated
      assert.equal(to.clients, 0)
      assert.ok(seconds >= 59 && seconds <= 61)
      assert.ok(to.checkpointRows > 0)
      assert.ok(to.alarmMs >= 0)
      console.log({ offlineSeconds: seconds, steps: Math.round(seconds * 20),
        writesWithAlarm: to.checkpointRows + 1, bytes: to.bytes, storageBytes: to.storageBytes, alarmMs: to.alarmMs })
    }
  } finally {
    await mf.dispose()
    if (folder.startsWith(join(tmpdir(), 'orbe-poc-'))) await rm(folder, { recursive: true, force: true })
  }
})
