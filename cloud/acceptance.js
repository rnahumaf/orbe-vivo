import { Miniflare } from 'miniflare'
import { createHash, createHmac } from 'node:crypto'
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

test('o Lago Espelhado isola contas e confirma só uma ação por revisão', async () => {
  const mf = new Miniflare({ ...options('.', []), d1Persist: false, durableObjectsPersist: false })
  const path = origin + '/api/nival3d'
  const send = (cookie, body, source = origin) => mf.dispatchFetch(path, {
    method: 'POST', headers: { origin: source, 'Content-Type': 'application/json', cookie },
    body: JSON.stringify(body),
  })
  async function register(name) {
    const res = await mf.dispatchFetch(origin + '/api/register', {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, password: 'Teste local de basalto 43' }),
    })
    assert.equal(res.status, 200)
    const cookie = res.headers.get('Set-Cookie').split(';')[0]
    const { binding } = await res.json()
    return { cookie, binding }
  }
  const read = async cookie => (await mf.dispatchFetch(path, { headers: { cookie } })).json()
  try {
    await migrate(mf)
    assert.equal((await mf.dispatchFetch(path)).status, 401)
    const a = await register('basalto'), b = await register('areia')
    const event = { action: 'measure', id: 'a2', binding: a.binding, revision: 0 }
    assert.equal((await send(a.cookie, event, 'https://outra.test')).status, 403)
    assert.equal((await send(b.cookie, event)).status, 409)
    assert.equal((await send(a.cookie, { ...event, id: 'c7' })).status, 400)
    assert.equal((await send(a.cookie, { ...event, action: 'pick' })).status, 400)
    assert.equal((await send(a.cookie, event)).status, 400)
    const landing = [3.8, 0.22, -6.4, 1, 0, 0]
    const route = { op: 'trail', binding: a.binding, generation: '', revision: 0, version: 0, landing,
      points: [[2, 0.29, -2], [3.8, 0.22, -6.4]] }
    const both = await Promise.all([send(a.cookie, route), send(a.cookie, route)])
    assert.deepEqual(both.map(r => r.status).sort(), [200, 409])
    const seen = (await read(a.cookie)).lab
    assert.equal(seen.areas.length, 2)
    const order = { modo: 'fabricar', objeto: 'mosaico' }
    const craft = { ...route, op: 'craft', order, version: 1 }
    delete craft.points
    assert.equal((await send(a.cookie, { ...craft, order: { ...order, objeto: 'mureta' } })).status, 400)
    const built = await Promise.all([send(a.cookie, craft), send(a.cookie, craft)])
    assert.deepEqual(built.map(r => r.status).sort(), [200, 409])
    const world = await read(a.cookie)
    assert.deepEqual(world.lab.made, { mosaico: 1 })
    assert.equal(world.lab.version, 2)
    assert.equal((await send(a.cookie, { ...route, version: 2 })).status, 200)
    assert.deepEqual((await read(a.cookie)).lab.stock, seen.stock)
    const move = async (action, id, revision) =>
      (await send(a.cookie, { action, id, binding: a.binding, revision })).status
    assert.equal(await move('shelve', 'a3', 0), 400)
    assert.equal(await move('cut', 1, 0), 400)
    assert.equal(await move('cut', 0, 0), 200)
    assert.deepEqual((await read(a.cookie)).actions, [{ action: 'cut', id: 0 }])
    const other = await read(b.cookie)
    assert.deepEqual(other.actions, [])
    assert.deepEqual(other.lab, { version: 0, samples: [] })
  } finally {
    await mf.dispose()
  }
})

test('checkpoints de Nival separam mundos e contas sem restaurar gastos ou ordens', async () => {
  const settings = { ...options('.', []), d1Persist: false, durableObjectsPersist: false }
  const mf = new Miniflare(settings)
  const url = origin + '/api/nival3d'
  const hash = s => createHash('sha256').update(s).digest('hex')
  const cookie = p => 'orbe=' + p.repeat(43)
  const read = async (p = 'a') => (await mf.dispatchFetch(url, { headers: { cookie: cookie(p) } })).json()
  const send = (body, p = 'a') => mf.dispatchFetch(url, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', cookie: cookie(p) },
    body: JSON.stringify({ binding: hash('radio/' + p), ...body }),
  })
  const write = async body => {
    const response = await send(body)
    assert.equal(response.status, 200)
    return response.json()
  }
  try {
    const db = await migrate(mf)
    for (const player of ['a', 'b']) {
      await db.prepare("INSERT INTO players(id,name,code_hash,joined,room) VALUES(?,?,'-',0,'nival-v1')")
        .bind(player, player).run()
      await db.prepare('INSERT INTO sessions VALUES(?,?,?)')
        .bind(hash(player.repeat(43)), player, Date.now() + 60000).run()
    }
    const memory = { wish: 'Ver a margem', memories: ['Basalto'], voices: ['Cheguei.'] }
    const mind = { ...memory, last: { name: 'pinca' }, authorizedTurn: 8, revision: 0 }
    const account = () => db.prepare('SELECT * FROM nival3d_orbe').first()
    await db.prepare("INSERT INTO nival3d_orbe(player,day,spent,turn,ready,mind) VALUES('a',7,96000,8,342,?)")
      .bind(JSON.stringify(mind)).run()
    const first = { generation: '', revision: 0 }
    const landing = [1, 0.3, -4, 2.6, 0, -0.23]
    const save = { ...first, op: 'save', name: '  Margem  ', landing }
    const next = { ...first, op: 'new', confirm: true }
    assert.equal((await send({ ...save, mind })).status, 400)
    assert.equal((await send({ ...save, name: '  ' })).status, 400)
    assert.equal((await send({ ...save, landing: [19, 3] })).status, 400)
    assert.equal((await send({ ...next, confirm: false })).status, 400)
    assert.equal((await read()).world, 1)
    const { checkpoint: a } = await write(save)
    assert.equal(a.name, 'Margem')
    assert.deepEqual(Object.keys(a).sort(), ['id', 'name', 'savedAt', 'world'])
    const history = JSON.stringify(Array.from({ length: 400 }, (_, i) => ({
      posicao: [i / 100, 0.2, -4], rumo: 60, memoria: 'Paredão junto à margem.', fala: 'Achei uma trilha.',
    })))
    await db.prepare("UPDATE nival3d_orbe SET history=? WHERE player='a'").bind(history).run()
    assert.equal((await send({ ...save, history: '[]' })).status, 400)
    await write({ ...first, action: 'cut', id: 0 })
    const { checkpoint: b } = await write({ ...save, name: 'Túnel', revision: 1 })
    assert.deepEqual((await read('b')).checkpoints, [])
    const load = { ...first, op: 'load', id: a.id, confirm: true }
    assert.equal((await send(load, 'b')).status, 409)
    assert.equal((await send({ ...load, op: 'delete' }, 'b')).status, 409)
    assert.equal((await send(next)).status, 409)
    const both = await Promise.all([send({ ...next, revision: 1 }), send({ ...next, revision: 1 })])
    assert.deepEqual(both.map(r => r.status).sort(), [200, 409])
    const second = await read()
    assert.equal(second.world, 2)
    assert.deepEqual(second.actions, [])
    assert.equal(second.landing, null)
    assert.equal((await account()).mind, '{}')
    assert.equal((await account()).history, '[]')
    assert.equal((await send({ ...first, action: 'cut', id: 0 })).status, 409)
    const { checkpoint: c } = await write({ ...save, generation: second.generation, name: 'Outra margem' })
    assert.equal(c.world, 2)
    await write({ ...load, id: b.id, generation: second.generation })
    const restored = await read()
    assert.equal(restored.world, 1)
    assert.deepEqual(restored.landing, landing)
    assert.deepEqual(restored.actions, [{ action: 'cut', id: 0 }])
    assert.equal(restored.checkpoints.length, 3)
    assert.ok(!JSON.stringify(restored).includes(memory.wish))
    assert.ok(!JSON.stringify(restored).includes('Paredão'))
    const row = await account()
    assert.deepEqual(JSON.parse(row.mind), memory)
    assert.equal(row.history, history)
    assert.deepEqual([row.day, row.spent, row.ready, row.turn], [7, 96000, 342, 10])
    const drop = { ...load, op: 'delete', id: b.id, generation: restored.generation, revision: 1 }
    assert.equal((await send({ ...drop, confirm: false })).status, 400)
    await write(drop)
    assert.equal((await send({ ...drop, op: 'load' })).status, 409)
    assert.deepEqual((await read()).actions, restored.actions)
    assert.deepEqual(await account(), row)
    await write({ ...load, generation: restored.generation, revision: 1 })
    const earlier = await read()
    assert.equal((await account()).history, '[]')
    assert.deepEqual(earlier.actions, [])
    assert.deepEqual(earlier.checkpoints.map(c => c.world), [2, 1])
    await write({ ...next, generation: earlier.generation })
    assert.equal((await read()).world, 3)
  } finally {
    await mf.dispose()
  }
})

test('a carteira só credita pagamentos verificados e desconta estornos sem duplicar notificações', async () => {
  const settings = { ...options('.', []), d1Persist: false, durableObjectsPersist: false }
  settings.bindings.OPENROUTER_API_KEY_bichinho_virtual = 'ficticia'
  settings.bindings.MP_ACCESS_TOKEN = 'teste'
  settings.bindings.MP_WEBHOOK_SECRET = 'outro-teste'
  let ref, calls = 0
  const paid = { status: 'approved', id: 687, transaction_amount: 10, currency_id: 'BRL', live_mode: false,
    date_last_updated: '2026-12-30T15:01:00Z' }
  settings.outboundService = async req => {
    calls++
    if (req.headers.get('authorization') !== 'Bearer teste') return new Response(null, { status: 403 })
    if (req.url === 'https://api.mercadopago.com/checkout/preferences') {
      const body = await req.json()
      if (body.items[0].unit_price !== 10 || body.items[0].currency_id !== 'BRL') return new Response(null, { status: 400 })
      ref = body.external_reference
      return Response.json({ init_point: 'https://www.mercadopago.com.br/checkout/teste' })
    }
    if (req.url === 'https://api.mercadopago.com/v1/payments/687') return Response.json({ ...paid, external_reference: ref })
    return new Response(null, { status: 400 })
  }
  const mf = new Miniflare(settings)
  const digest = s => createHash('sha256').update(s).digest('hex')
  const token = 'z'.repeat(43)
  const headers = { origin, cookie: 'orbe=' + token, 'content-type': 'application/json' }
  const account = async () => (await mf.dispatchFetch(origin + '/api/nival3d', { headers })).json()
  const buy = amount => mf.dispatchFetch(origin + '/api/credit', {
    method: 'POST', headers, body: JSON.stringify({ amount, binding: digest('radio/recarga') }),
  })
  const ts = Math.floor(Date.now() / 1000)
  const signature = createHmac('sha256', 'outro-teste').update('id:687;request-id:teste;ts:' + ts + ';').digest('hex')
  const notify = (v1 = signature) => mf.dispatchFetch(origin + '/api/payment?data.id=687', {
    method: 'POST', headers: { 'x-signature': 'ts=' + ts + ',v1=' + v1, 'x-request-id': 'teste' },
  })
  try {
    const db = await migrate(mf)
    await db.prepare("INSERT INTO players(id,name,code_hash,joined,room) VALUES('recarga','conta','-',0,'nival-v1')").run()
    await db.prepare("INSERT INTO sessions VALUES(?,'recarga',?)").bind(digest(token), Date.now() + 60000).run()
    assert.equal((await account()).autonomous, false)
    assert.equal((await buy(-1)).status, 400)
    assert.equal((await buy(10)).status, 200)
    assert.equal((await notify('0'.repeat(64))).status, 403)
    assert.equal(calls, 1)
    assert.equal((await notify()).status, 200)
    assert.equal((await account()).credit.available, 0)
    paid.live_mode = true
    paid.transaction_amount = 20
    await notify()
    assert.equal((await account()).credit.available, 0)
    paid.transaction_amount = 10
    await Promise.all([notify(), notify()])
    const funded = await account()
    assert.equal(funded.autonomous, true)
    assert.equal(funded.credit.available, 10000000)
    assert.equal(funded.credit.rate, 7)
    paid.date_last_updated = '2026-12-30T15:02:00Z'
    paid.transaction_amount_refunded = 4
    await notify()
    assert.equal((await account()).credit.available, 6000000)
    paid.date_last_updated = '2026-12-30T15:03:00Z'
    paid.status = 'charged_back'
    await notify()
    assert.equal((await account()).autonomous, false)
  } finally { await mf.dispose() }
})

test('a IA de Nival só transmite a fala e a ordem validadas para a conta com saldo', async () => {
  const settings = { ...options('.', []), d1Persist: false, durableObjectsPersist: false }
  const digest = (s) => createHash('sha256').update(s).digest('hex')
  const binding = digest('radio/observador')
  settings.bindings.OPENROUTER_API_KEY_bichinho_virtual = 'ficticia'
  let turns = 0
  const cut = { modo: 'canal', x1: 1, z1: -8.6, x2: 6.4, z2: -8.6, fundo1: -0.23, fundo2: -0.42, largura: 1.25 }
  settings.outboundService = async (req) => {
    if (req.url !== 'https://openrouter.ai/api/v1/responses' ||
        req.headers.get('Authorization') !== 'Bearer ficticia') return new Response(null, { status: 403 })
    const request = await req.json()
    const readInventory = turns === 4
    if (request.model !== 'deepseek/deepseek-v4.1-flash-1214' || request.reasoning?.effort !== 'none' ||
        request.parallel_tool_calls !== false || request.tool_choice !== 'required' ||
        request.tools.length !== 10 || request.tools.some(t => t.name === 'pinca') !== readInventory ||
        request.tools.some(t => t.name === 'inventario') === readInventory ||
        !request.tools.some(t => t.name === 'conectar') ||
        !request.tools.some(t => t.name === 'cavar') ||
        request.store || JSON.stringify(request).includes(binding) ||
        request.tools.some(t => t.name === 'sonda') || !request.tools.some(t => t.name === 'percorrer'))
      return new Response(null, { status: 400 })
    turns++
    if (turns === 4) {
      const silent = request.tools.every(t => !['fala', 'pensamento', 'voz', 'frase', 'desejo']
        .some(key => key in t.parameters.properties))
      if (!silent) return new Response(null, { status: 400 })
      return Response.json({ status: 'completed', model: request.model,
        usage: { cost: 0.00025, total_tokens: 1080, output_tokens: 100 },
        output: [{ type: 'function_call', name: 'inventario', arguments: JSON.stringify({ memoria: '' }) }] })
    }
    if (turns === 5) return Response.json({ status: 'completed', model: request.model,
      usage: { cost: 0.00025, total_tokens: 1100, output_tokens: 105 },
      output: [{ type: 'function_call', name: 'pinca',
        arguments: JSON.stringify({ modo: 'fabricar', objeto: 'mosaico', fala: '', memoria: '', desejo: '' }) }] })
    if (turns === 2) return Response.json({ status: 'completed', model: request.model,
      usage: { cost: 0.00025, total_tokens: 1120, output_tokens: 140 },
      output: [{ type: 'function_call', name: 'cavar',
        arguments: JSON.stringify({ ...cut, fala: '', memoria: '', desejo: '' }) }] })
    return Response.json({ status: 'completed', model: request.model,
      usage: { cost: 0.00025, total_tokens: 950, output_tokens: 140 },
      output: [{ type: 'reasoning', summary: [{ text: privateMarker }] }, {
        type: 'function_call', name: 'percorrer',
        arguments: JSON.stringify({ pontos: [{ x: 3.8, z: -6.4 }, { x: 0, z: 0 }],
          fala: '', memoria: 'Margem seca.', desejo: 'Rever a margem.' }),
      }] })
  }
  const mf = new Miniflare(settings)
  const path = origin + '/api/nival3d'
  const token = 'x'.repeat(43)
  const post = (url, data, session = token) => mf.dispatchFetch(url, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', cookie: 'orbe=' + session },
    body: JSON.stringify(data),
  })
  try {
    const db = await migrate(mf)
    for (const [player, cookie] of [['observador', token], ['outra', 'y'.repeat(43)]]) {
      await db.prepare("INSERT INTO players(id,name,code_hash,joined,room) VALUES(?,?,'-',0,'nival-v1')")
        .bind(player, player).run()
      await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(digest(cookie), player, Date.now() + 60000).run()
    }
    await db.prepare("INSERT INTO ai_credit(ref,player,source,amount,confirmed,updated) VALUES('a','observador','grant',10000000,10000000,0)").run()
    const jpeg = [255,216,255,192,0,17,8,0,120,0,192,3,1,34,0,2,17,1,3,17,1,255,217]
    const frame = { binding, revision: 0, previous: null, result: null, radio: ['O que você viu?'],
      sensors: { posicao: [3.8,0.19,-6.4], rumo: 109, marcosXZ: {}, pinca: {}, soloC: 18, relevo: {},
        visao: { alvos: [{ id: 'a2' }] }, caderno: { desejoInicial: "Quero ver a margem." } },
      image: 'data:image/jpeg;base64,' + Buffer.from(jpeg).toString('base64') }
    const endpoint = path + '/agent'
    assert.equal((await post(endpoint, frame, 'y'.repeat(43))).status, 403)
    assert.equal((await post(endpoint, { ...frame, revision: 10 })).status, 409)
    assert.equal((await post(endpoint, { ...frame, image: 'https://outra.test/imagem' })).status, 400)
    const both = await Promise.all([post(endpoint, frame), post(endpoint, frame)])
    assert.deepEqual(both.map(r => r.status).sort(), [200, 429])
    const answer = await both.find(r => r.status === 200).json()
    const wallet = () => db.prepare('SELECT used_brl, (SELECT count(*) FROM ai_usage) AS calls FROM nival3d_orbe').first()
    assert.deepEqual(await wallet(), { used_brl: 1750, calls: 1 })
    assert.equal((await db.prepare('SELECT spent FROM nival3d_orbe').first()).spent, 250)
    await db.prepare("UPDATE nival3d_orbe SET spent=100000 WHERE player='observador'").run()
    assert.deepEqual(answer, { turn: 1, call: { name: 'percorrer',
      args: { pontos: [{ x: 3.8, z: -6.4 }, { x: 0, z: 0 }] } }, speech: '' })
    const move = { action: 'measure', revision: 0, binding, turn: 1 }
    assert.equal((await post(path, { ...move, id: 'a3' })).status, 409)
    assert.equal((await post(path, { ...move, id: 'a2' })).status, 409)
    const landing = [3.8, 0.2, -6.4, 1, 0, -0.06]
    const trail = { op: 'trail', generation: '', binding, turn: 1, version: 0, revision: 0, landing,
      points: [[2, 0.3, -2], [3.8, 0.2, -6.4]] }
    assert.equal((await post(path, { ...trail, turn: 3 })).status, 409)
    assert.equal((await post(path, { ...trail, ready: 1 })).status, 400)
    assert.equal((await post(path, { ...trail, points: [[3, 1, -4, 'c7']] })).status, 400)
    assert.equal((await post(path, { ...trail, binding: digest('radio/outra') }, 'y'.repeat(43))).status, 403)
    const arrivals = await Promise.all([post(path, trail), post(path, trail)])
    assert.deepEqual(arrivals.map(r => r.status).sort(), [200, 409])
    const received = await arrivals.find(r => r.status === 200).json()
    assert.equal(received.lab.areas.length, 2)
    assert.equal(received.lab.stock.quartzo, 1)
    assert.equal((await post(endpoint, frame)).status, 409)
    const home = [0, 0.29, 0, 1, 0, -0.06]
    const returned = await post(path, { ...trail, version: 1, landing: home, points: [[0, 0.29, 0]] })
    assert.equal(returned.status, 200)
    const { lab } = await returned.json()
    assert.deepEqual(lab.stock, received.lab.stock)
    assert.deepEqual(lab.areas, received.lab.areas)
    const common = { binding, generation: '', revision: 0, version: 2 }
    assert.equal((await post(path, { ...common, op: 'new', version: 0, confirm: true })).status, 409)
    const saved = await post(path, { ...common, op: 'save', landing: home, name: 'Trilha da margem' })
    assert.equal(saved.status, 200)
    const { checkpoint } = await saved.json()
    const row = await db.prepare('SELECT spent,mind,history FROM nival3d_orbe').first()
    assert.equal(row.spent, 100000)
    assert.ok(!row.mind.includes(privateMarker) && !row.mind.includes(frame.radio[0]))
    assert.deepEqual(JSON.parse(row.history), [{ posicao: frame.sensors.posicao, rumo: 109, memoria: 'Margem seca.' }])
    assert.equal(turns, 1)
    const reset = await post(path, { ...common, op: 'new', confirm: true })
    assert.equal(reset.status, 200)
    const { generation } = await reset.json()
    assert.equal((await post(endpoint, frame)).status, 409)
    assert.equal((await post(path, { ...move, id: 'a2', generation })).status, 409)
    assert.deepEqual(JSON.parse((await db.prepare('SELECT lab FROM nival3d').first()).lab).samples, [])
    assert.equal((await post(path, { ...trail, version: 2 })).status, 409)
    const restored = await post(path, { ...common, generation, version: 0, op: 'load', confirm: true, id: checkpoint.id })
    assert.equal(restored.status, 200)
    assert.deepEqual(JSON.parse((await db.prepare('SELECT lab FROM nival3d').first()).lab), lab)
    assert.equal((await db.prepare('SELECT history FROM nival3d_orbe').first()).history, row.history)
    assert.equal((await db.prepare('SELECT spent FROM nival3d_orbe').first()).spent, 100000)
    assert.deepEqual(await wallet(), { used_brl: 1750, calls: 1 })
    assert.equal(turns, 1)
    const resumed = { ...common, generation: (await restored.json()).generation }
    await db.prepare('UPDATE nival3d_orbe SET ready=0').run()
    const decision = await post(endpoint, { ...frame, ...resumed, radio: ['Abra um canal.'] })
    assert.equal(decision.status, 200)
    const { turn, call } = await decision.json()
    assert.deepEqual(call, { name: 'cavar', args: cut })
    const walk = await post(path, { ...trail, ...resumed, turn, points: [[3.7, 0.22, -7.02]] })
    assert.equal(walk.status, 200)
    const order = { ...resumed, turn, version: 3, op: 'excavate', cut, landing: [3.7, 0.22, -7.02, 3.14, 0, -0.41] }
    assert.equal((await post(path, { ...order, cut: { ...cut, fundo2: -1.21 } })).status, 409)
    assert.equal((await post(path, { ...order, cut: { ...cut, extra: true } })).status, 409)
    const races = await Promise.all([post(path, order), post(path, order)])
    assert.deepEqual(races.map(r => r.status).sort(), [200, 409])
    const savedWork = await races.find(r => r.status === 200).json()
    assert.deepEqual(savedWork.lab.works, [[0, 100, -860, 640, -860, -23, -42, 125, savedWork.now]])
    assert.equal(savedWork.lab.version, 4)
    assert.equal((await post(path, { ...order, version: 4 })).status, 400)
    const book = { ...resumed, version: 4 }
    const second = await post(path, { ...book, op: 'save', name: 'Canal aberto', landing: order.landing })
    assert.equal(second.status, 200)
    const id = (await second.json()).checkpoint.id
    const blank = await post(path, { ...book, op: 'new', confirm: true })
    assert.equal(blank.status, 200)
    const load = await post(path, { ...common, generation: (await blank.json()).generation,
      version: 0, op: 'load', confirm: true, id })
    assert.equal(load.status, 200)
    const after = await db.prepare('SELECT actions,lab,landing FROM nival3d').first()
    assert.deepEqual(JSON.parse(after.lab), savedWork.lab)
    assert.deepEqual(JSON.parse(after.actions), [])
    assert.deepEqual(JSON.parse(after.landing), order.landing)
    assert.equal((await db.prepare('SELECT spent FROM nival3d_orbe').first()).spent, 100250)
    assert.deepEqual(await wallet(), { used_brl: 3500, calls: 2 })
    assert.equal(turns, 2)
    const other = { ...frame, binding: digest('radio/outra') }
    const ask = () => post(endpoint, other, 'y'.repeat(43))
    await db.prepare("INSERT INTO ai_credit(ref,player,source,amount,confirmed,updated) VALUES('b','outra','grant',35000,35000,0)").run()
    assert.equal((await ask()).status, 200)
    await db.prepare("UPDATE nival3d_orbe SET ready=0 WHERE player='outra'").run()
    const declined = await ask()
    assert.equal(declined.status, 403)
    assert.equal((await declined.json()).stop, 'saldo')
    assert.equal(turns, 3)
    const usage = await db.prepare('SELECT held,cost_usd,rate FROM ai_usage WHERE player=?').bind('outra').first()
    assert.deepEqual(usage, { held: 35000, cost_usd: 250, rate: 7 })
    const active = { ...book, generation: (await load.json()).generation }
    await db.prepare("UPDATE nival3d_orbe SET ready=0 WHERE player='observador'").run()
    const opened = await post(endpoint, { ...frame, ...active, radio: [], ids: [], company: {} })
    assert.equal(opened.status, 200)
    const inspected = await opened.json()
    assert.deepEqual(inspected.call, { name: 'inventario', args: {} })
    assert.equal(inspected.speech, '')
    assert.deepEqual(inspected.personal, { plan: 'Rever a margem.' })
    assert.equal(inspected.credit.available, 10000000 - 3 * 1750)
    await db.prepare("UPDATE nival3d_orbe SET ready=0 WHERE player='observador'").run()
    const build = await post(endpoint, { ...frame, ...active, previous: inspected.turn,
      result: { ok: true, inventario: { materiais: savedWork.lab.stock, objetos: {} } } })
    assert.equal(build.status, 200)
    const buildDecision = await build.json()
    const craft = { ...active, op: 'craft', turn: buildDecision.turn, landing, order: buildDecision.call.args }
    assert.equal((await post(path, { ...craft, order: { ...craft.order, objeto: 'marco' } })).status, 409)
    const issued = await post(path, craft)
    assert.equal(issued.status, 200)
    assert.deepEqual((await issued.json()).lab.made, { mosaico: 1 })
    assert.equal((await post(path, { ...craft, version: 5 })).status, 409)
  } finally {
    await mf.dispose()
  }
})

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
