import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { codec, PlanetStore } from '../cloud/storage.js'
import { create } from '../src/world.js'
import { EXAMPLES } from '../public/firmware.js'

const hook = registerHooks({
  resolve(name, context, next) {
    if (name !== 'cloudflare:workers') return next(name, context)
    return { shortCircuit: true, url: 'data:text/javascript,export class DurableObject {constructor(ctx){this.ctx=ctx}}' }
  },
})
const { Planet, ACTIVE_ORBS } = await import('../cloud/planet.js').finally(() => hook.deregister())

function laboratory(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const storage = {
    sql: { exec(query, ...args) {
      const statement = db.prepare(query)
      if (!statement.columns().length) return { rowsWritten: statement.run(...args).changes }
      return statement.iterate(...args)
    } },
    transactionSync(write) {
      db.exec('BEGIN')
      try { write(); db.exec('COMMIT') }
      catch (error) { db.exec('ROLLBACK'); throw error }
    },
    async setAlarm(time) { this.due = time },
  }
  const open = () => new Planet({ storage, abort() { throw new Error('Falha no checkpoint') } }, {})
  return { open, storage }
}

test('Nival retoma o firmware de cada orbe sem executar manobras de uma sessão anterior', (t) => {
  const { open } = laboratory(t)
  const room = open()
  room.app.create = () => create(52, 0, 0, true)
  room.app.start()
  const first = room.app.s
  first.identity = 'um'
  const guest = room.app.join('dois')
  const source = 'orbe 1\nelse -> wait'
  room.app.action(first.id, 'firmware', { source })
  room.app.action(first.id, 'pulse', { left: 75, right: 75 })
  room.app.action(first.id, 'brake', {}, guest)
  const inventory = structuredClone(first.body.items)
  assert.equal(first.plan.kind, 'pulso')
  assert.equal(guest.pilot.auto, false)
  // Reproduza a fila persistida por uma aba da versão antiga.
  const pending = { id: 1, sent: first.t, op: 'brake' }
  first.transmission = { cursor: 1, receipts: [{ ...pending }], queue: [{ ...pending, due: first.t + 1, args: {} }] }
  room.radio.send(first, 'firmware', { source: source + '\n# revisão' }, 2, 'atualização')
  first.distanceKm = 4500000
  first.transmission.queue[1].due = first.t + 15
  room.save()

  const restored = open()
  const s = restored.app.s
  assert.equal(s.plan, null)
  assert.equal(s.firmware.version, 1)
  assert.equal(s.pilot.auto, true)
  assert.equal(s.team[0].pilot.auto, true)
  assert.deepEqual(s.body.items, inventory)
  assert.throws(() => restored.radio.send(s, 'brake', {}, 3), /firmware/)
  assert.equal(s.distanceKm, 0)
  restored.app.tick(0.05)
  assert.match(s.transmission.receipts[0].error, /firmware/)
  assert.equal(s.transmission.cursor, 2)
  assert.equal(s.transmission.queue.length, 1)
  assert.equal(s.firmware.version, 1)
  restored.app.tick(0.25)
  assert.equal(s.firmware.version, 2)
  assert.equal(s.transmission.queue.length, 0)
  assert.ok(s.transmission.receipts[1].at <= 0.3)
  restored.app.tick(2)
  assert.ok(s.firmware.decisions > 0)
  assert.equal(s.firmware.versions[0].source, source)
  assert.equal(s.transmission.receipts[1].error, undefined)
  assert.equal(s.team[0].transmission.cursor, 0)
})

test('Nival mantém mais expedições do que pilotos ativos no mesmo mundo sem reutilizar identidades', (t) => {
  const { open, storage } = laboratory(t)
  let room = open()
  room.app.create = () => create(52, 0, 0, true)
  room.app.start()
  const first = room.app.s
  first.identity = 'conta-1'
  room.radio.send(first, 'firmware', { source: 'orbe 1\nelse -> wait' }, 1, 'espera')
  for (let i = 2; i <= ACTIVE_ORBS; i++) assert.equal(room.admit('conta-' + i, true), true)
  const group = [first, ...first.team]
  assert.ok(group.length > 8)
  for (const o of group) {
    assert.equal(o.root, first)
    assert.equal(o.items, first.items)
    assert.notEqual(o.memory, group[o.player % group.length].memory)
    room.clients.set(o.identity, { player: o.identity, orb: o })
  }
  assert.equal(room.admit('extra', true), false)
  assert.equal(first.team.length, ACTIVE_ORBS - 1)
  room.clients.delete(first.identity)
  const cursor = first.transmission.cursor
  const before = [first.body.x, first.body.y]
  assert.equal(room.admit('extra', true), true)
  assert.equal(first.standby, true)
  room.app.tick(0.5)
  room.save()
  room = open()
  room.app.s.pause = false
  const root = room.app.s
  assert.equal(root.worldKey, first.worldKey)
  assert.equal(root.team.at(-1).identity, 'extra')
  assert.equal(root.team.at(-1).player, ACTIVE_ORBS + 1)
  assert.equal(root.standby, true)
  room.app.tick(0.2)
  assert.deepEqual([root.body.x, root.body.y], before)
  assert.equal(room.admit(first.identity, true), true)
  assert.equal(root.transmission.cursor, cursor)
  assert.equal(root.transmission.queue[0].op, 'firmware')
  assert.equal(root.transmission.queue[0].args.source, 'orbe 1\nelse -> wait')
  assert.equal(root.standby, undefined)
  assert.equal(root.team[0].standby, true)
  assert.equal(root.team.at(-1).transmission.cursor, 0)
  room.app.tick(0.2)
  room.save()
  const again = open()
  assert.equal(again.admit('conta-2', true), true)
  assert.equal(again.app.s.team[0].player, 2)
  assert.equal(again.app.s.team[0].transmission.cursor, 0)
  assert.equal(storage.sql.exec('SELECT DISTINCT player FROM standby').toArray().length, 1)
})

if (process.env.ORBE_OFFLINE_HOURS === '1') test('duas horas sem clientes, com quatro retomadas da sala', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 100000 })
  const { open } = laboratory(t)
  let room = open()
  room.app.create = () => create(52, 0, 0, true)
  room.app.start()
  room.app.s.identity = 'um'
  const guest = room.app.join('dois')
  const { source } = EXAMPLES.find((o) => o.name === 'Reserva solar')
  room.radio.send(guest, 'firmware', { source }, 1, 'ensaio')
  const start = performance.now(), cpu = process.cpuUsage()
  let rows = 0, bytes = 0, steps = 0
  for (let i = 1; i <= 120; i++) {
    t.mock.timers.tick(60000)
    await room.alarm()
    assert.equal(room.clients.size, 0)
    assert.ok(!room.timer)
    if (i % 30 === 0) {
      rows += room.store.writes + room.store.regionWrites
      bytes = room.store.bytes
      steps += room.steps
      room = open()
      assert.equal(room.app.s.t, i * 60)
    }
  }
  assert.equal(steps, 144000)
  const result = [room.app.s, ...room.app.s.team].map((orb) => {
    const { metrics, competition, phase, firmware } = room.app.view(false, orb).expedition
    assert.equal(competition.advanced, 3)
    assert.equal(metrics.discoveries, 6)
    assert.equal(phase, 'standby')
    assert.ok(orb.body.inside && !orb.end && orb.body.integridade > 0)
    assert.equal(firmware.version, orb.player - 1)
    assert.equal(firmware.errors, 0)
    return { meters: metrics.distance, integrity: Math.round(orb.body.integridade), idle: metrics.idle }
  })
  const { user, system } = process.cpuUsage(cpu)
  t.diagnostic(JSON.stringify({ steps, rows, bytes, result, ms: Math.round(performance.now() - start),
    cpuMs: Math.round((user + system) / 1000) }))
})

test('uma imagem legada mantém instante e conteúdo observado sem projetar as opções antigas de modelo', (t) => {
  const { storage } = laboratory(t)
  new PlanetStore(storage)
  const encode = (o) => codec.encode(o).toString('base64')
  const view = { t: 14, seed: 252, player: 1, ready: true, hasKey: true, inFlight: true, usageRevision: 8 }
  const memory = { known: { '1,1': { at: 11, soil: 'areia' } } }
  const packet = { arrival: 30, data: encode({ view, strength: 1 }), memory: encode(memory) }
  const snapshot = codec.encode({ radio: [{ id: 4, player: 1, packets: [packet] }] })
  storage.sql.exec('INSERT INTO snapshot VALUES(?,?)', 0, snapshot)
  const store = new PlanetStore(storage)
  const restored = store.takeRadio()[0].packets[0]
  assert.equal(restored.arrival, 30)
  assert.deepEqual(codec.decode(restored.data), { view: { t: 14, texture: 252, player: 1 }, strength: 1 })
  assert.deepEqual(codec.decode(restored.memory), memory)
  assert.equal(store.takeRadio(), undefined)
})

test('um minuto sem clientes respeita os mesmos passos físicos e comandos após reinício', async (t) => {
  const start = 100000
  t.mock.timers.enable({ apis: ['Date'], now: start })
  const { open, storage } = laboratory(t)
  const live = open()
  live.app.create = () => create(52, 0, 0, true)
  live.app.start()
  const host = live.app.s
  host.identity = 'um'
  const guest = live.app.join('dois')
  const source = 'orbe 1 memory 3\nelse -> add r0 1 ; wait'
  live.radio.send(guest, 'firmware', { source }, 1, 'em-transito')
  live.save()
  const idle = open()
  assert.equal(idle.app.s.team[0].firmware?.version ?? 0, 0)
  assert.equal(idle.app.s.team[0].transmission.queue.length, 1)
  t.mock.timers.tick(60000)
  const cpu = process.cpuUsage(), at = performance.now()
  await idle.alarm()
  if (process.env.ORBE_OFFLINE_MINUTE === '1') {
    const { user, system } = process.cpuUsage(cpu)
    t.diagnostic(JSON.stringify({ elapsedMs: Math.round(performance.now() - at),
      cpuMs: Math.round((user + system) / 1000), steps: idle.steps, snapshotBytes: idle.store.bytes }))
  }
  assert.equal(idle.through, start + 60000)
  assert.equal(storage.due, start + 120000)
  assert.equal(idle.steps, 1200)
  assert.equal(idle.clients.size, 0)
  assert.ok(!idle.timer)
  assert.equal(idle.store.writes, 1)
  const resumed = open(), [owner] = resumed.app.s.team
  const receipt = owner.transmission.receipts[0]
  assert.ok(receipt.at >= resumed.radio.view(owner).link.seconds)
  assert.equal(owner.firmware.activatedAt, receipt.at)
  assert.equal(owner.transmission.queue.length, 0)
  assert.equal(owner.firmware.version, 1)
  assert.ok(owner.firmware.memory.registers[0] > 0)
  assert.ok(!JSON.stringify(resumed.radio.view(resumed.app.s)).includes('add r0'))
  assert.equal(resumed.radio.view(owner).expedition.firmware.source, source)
  assert.ok(resumed.radio.view(owner).t <= resumed.app.s.t - resumed.radio.view(owner).link.seconds)
  const last = resumed.view(owner)
  t.mock.timers.tick(36000)
  const delayed = resumed.view(owner)
  assert.equal(delayed.t, last.t)
  assert.equal(delayed.link.signal, 'Recuperando simulação')
  assert.ok(Math.abs(delayed.link.age - last.link.age - 36) < 0.01)
  // O controle avança um passo de cada vez a cada 50 ms, sem agregar
  // passos. Não grave a referência sobre o checkpoint recuperado.
  for (let i = 0; i < 1200; i++) live.app.tick(0.05)
  const projection = (s) => ({
    position: [s.body.x, s.body.y, s.body.z], t: s.t, distance: s.distance,
    integrity: s.body.integridade, energy: s.body.energiaUsadaJ,
    science: s.science, engineering: s.engineering, items: s.body.items,
    firmware: s.firmware, receipts: s.transmission.receipts,
  })
  for (const [a, b] of [[resumed.app.s, host], [owner, guest]])
    assert.deepEqual(JSON.parse(JSON.stringify(projection(a))), JSON.parse(JSON.stringify(projection(b))))
})
