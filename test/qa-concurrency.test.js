import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { codec, PlanetStore } from '../cloud/storage.js'
import { Life } from '../src/life.js'
import { C, Station } from '../src/station.js'
import { identify } from '../src/parts.js'
import { dist } from '../public/land.js'
import { expand, look, object } from '../src/world.js'

function planet(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const storage = {
    sql: { exec(query, ...args) {
      const statement = db.prepare(query)
      if (!statement.columns().length) return { rowsWritten: statement.run(...args).changes }
      const rows = statement.all(...args)
      return { toArray: () => rows, [Symbol.iterator]: () => rows.values() }
    } },
    transactionSync(write) {
      db.exec('BEGIN')
      try { write(); db.exec('COMMIT') }
      catch (error) { db.exec('ROLLBACK'); throw error }
    },
  }
  function open() {
    const app = new Life(new PlanetStore(storage), undefined, '', true)
    if (app.s) {
      app.s.pause = false
      app.s.reason = ''
    }
    app.station = new Station(app, C, codec)
    if (!app.s) {
      app.start()
      app.s.identity = 'operador-azul'
      app.join('operador-verde').pilot.auto = false
    }
    return { app, radio: app.station, crew: [app.s, ...app.s.team], open }
  }
  return open()
}

function dispute(t, verb) {
  const { app, radio, crew } = planet(t)
  const item = app.s.items.find((o) => o.type === 'circuito')
  app.tick(1.5)
  const code = verb + '/v' + item.id
  for (const orb of crew) {
    const option = radio.view(orb).options.find((o) => o.code === code)
    assert.ok(option)
    if (verb === 'fixar') assert.match(option.title, /^Fixar no solo/)
    radio.send(orb, 'tool', { code }, 1, 'acao-' + orb.player)
  }
  app.tick(1.1)
  for (const orb of crew) {
    assert.equal(radio.view(orb).link.receipts[0].status, 'aguardando confirmação')
    assert.ok(radio.scene(orb, 'global').items.some((o) => o.id === item.id && !o.anchored))
  }
  app.tick(1.5)
  return { app, crew, item, radio }
}

test('duas pinças disputam um circuito sem duplicar a peça', (t) => {
  const { crew, item, radio } = dispute(t, 'segurar')
  assert.equal(crew[0].items.some((o) => o.id === item.id), false)
  assert.equal(crew.flatMap((o) => o.body.items).filter((o) => o.id === item.id).length, 1)
  const receipts = crew.map((o) => radio.view(o).link.receipts[0].status)
  assert.deepEqual(receipts.sort(), ['recebido', 'recusado'])
  for (const orb of crew) assert.ok(!radio.scene(orb, 'global').items.some((o) => o.id === item.id))
})

test('dois pedidos de fixar o mesmo circuito não podem soltar a âncora', (t) => {
  const { app, crew, item, radio } = dispute(t, 'fixar')
  assert.equal(item.anchored, true)
  assert.deepEqual(crew.map((o) => radio.view(o).link.receipts[0].status).sort(), ['recebido', 'recusado'])
  for (const orb of crew) {
    const observed = radio.scene(orb, 'global').items.find((o) => o.id === item.id)
    assert.equal(observed.anchored, true)
    assert.ok(radio.view(orb).options.some((o) => o.code === 'desafixar/v' + item.id))
    radio.send(orb, 'tool', { code: 'desafixar/v' + item.id }, 2, 'retirar-' + orb.player)
  }
  app.tick(2.5)
  assert.ok(!item.anchored)
  assert.deepEqual(crew.map((o) => radio.view(o).link.receipts[1].status).sort(), ['recebido', 'recusado'])
})

const voice = (orb, id) => 'Relato ' + orb.player + ' trecho ' + id
const sendVoice = (radio, orb, id) =>
  radio.send(orb, 'voice', { text: voice(orb, id) }, id, 'envio-' + orb.player + '-' + id)

test('apagão e reinício preservam as duas filas, a autoria e o atraso das observações', (t) => {
  const first = planet(t)
  first.app.tick(1.5)
  first.app.s.weather = 'Tempestade de areia'
  first.app.s.climateAt = 200
  first.app.tick(5)
  for (const orb of first.crew) {
    assert.equal(first.radio.view(orb).link.signal, 'Sinal interrompido')
    sendVoice(first.radio, orb, 1)
    sendVoice(first.radio, orb, 2)
  }
  first.radio.idle = true
  first.app.tick(1.5)
  const before = first.crew.map((orb) => ({
    view: first.radio.view(orb), scene: first.radio.scene(orb, 'known'),
    records: first.radio.records(orb), journal: first.radio.journal(orb, 0, 'conversa'),
  }))
  first.app.archive.checkpoint(first.app, 8000)
  const { app, crew, radio } = first.open()
  assert.equal(app.archive.through, 8000)
  assert.deepEqual(crew.map((o) => o.identity), first.crew.map((o) => o.identity))
  for (const orb of crew) {
    sendVoice(radio, orb, 1)
    assert.throws(() => radio.send(orb, 'voice', { text: 'Conflito' }, 2, 'outra-aba'), /outra aba/)
    assert.deepEqual(orb.transmission.queue.map((o) => o.args.text), [voice(orb, 1), voice(orb, 2)])
    const delivered = before[orb.player - 1]
    assert.equal(radio.view(orb).waiting, false)
    assert.deepEqual(radio.view(orb), delivered.view)
    assert.deepEqual(radio.records(orb), delivered.records)
    assert.deepEqual(radio.journal(orb, 0, 'conversa'), delivered.journal)
    assert.deepEqual(radio.scene(orb, 'known'), delivered.scene)
    const visible = JSON.stringify(delivered)
    for (const other of crew) {
      assert.ok(!visible.includes(other.identity))
      for (const id of [1, 2]) assert.ok(!visible.includes(voice(other, id)))
    }
    assert.ok(!visible.includes(app.s.worldKey))
  }
  app.s.weather = 'Céu aberto'
  app.tick(0.75)
  for (const orb of crew) {
    assert.ok(orb.transmission.receipts.some((r) => r.at != null))
    assert.ok(radio.view(orb).link.receipts.every((r) => r.status === 'aguardando confirmação'))
    assert.deepEqual(radio.journal(orb, Infinity, 'conversa'), before[orb.player - 1].journal)
    assert.deepEqual(radio.records(orb), before[orb.player - 1].records)
  }
  app.tick(6)
  for (const orb of crew) {
    const view = radio.view(orb)
    assert.equal(view.player, orb.player)
    assert.ok(view.t <= app.s.t - 1)
    assert.equal(view.acoustic.at, view.t)
    assert.deepEqual(view.link.receipts.map((r) => r.status), ['recusado', 'recusado'])
    assert.ok(view.link.receipts.every((r) => r.at <= view.t && /sem modelo/.test(r.error)))
    const rows = radio.journal(orb, Infinity, 'conversa').rows
    assert.ok(rows.every((r) => r.n <= view.sequence))
    assert.deepEqual(rows.filter((r) => r.tipo === 'voz').map((r) => r.texto), [voice(orb, 1), voice(orb, 2)])
    const records = radio.records(orb)
    assert.ok(records.length >= 2)
    assert.deepEqual(records, orb.records.filter((r) => r.at <= view.t))
    assert.deepEqual(radio.records(orb, view.t), [])
    assert.deepEqual(radio.scene(orb, 'global', app.s.t), { id: 0, waiting: true })
    const own = JSON.stringify([view, radio.scene(orb, 'known'), rows, records])
    for (const other of crew) assert.ok(!own.includes(other.identity))
    assert.ok(!own.includes(app.s.worldKey))
  }
})

test('exploradores de pilotos diferentes respeitam a mesma distância de lançamento', (t) => {
  const { app, radio, crew } = planet(t)
  for (const orb of crew) {
    orb.body.y = 150
    orb.body.items = ['fio', 'chapa', 'pilha', 'peca', 'circuito'].map((type) =>
      identify(orb, { type, id: ++orb.serial }, 2))
    for (const code of ['construir/controlador/L', 'construir/explorador/L'])
      app.action(orb.id, 'tool', { code }, orb)
    const code = 'lancar/v' + orb.body.items[0].id
    const program = { degrees: orb.player === 1 ? 90 : 270, meters: 6, interval: 3, pattern: 'linha' }
    radio.send(orb, 'tool', { code, program }, 1, 'lancar-' + orb.player)
  }
  assert.equal(dist(...crew.map((o) => o.body)), 20)
  app.tick(1)
  const active = crew.flatMap((o) => o.scouts)
  assert.equal(active.length, 1)
  assert.equal(crew.flatMap((o) => o.body.items).filter((o) => o.type === 'explorador').length, 1)
})

test('reiniciar entre dois pulsos sob sinal fraco mantém o intervalo de recepção', (t) => {
  const { app, radio, open } = planet(t)
  app.s.weather = 'Poeira em suspensão'
  for (const power of [40, -40]) {
    radio.send(app.s, 'pulse', { left: power, right: -power }, power > 0 ? 1 : 2, 'giro-' + power)
  }
  app.tick(1.05)
  assert.equal(app.s.transmission.queue.length, 1)
  app.archive.checkpoint(app, 1050)
  const recovered = open().app
  for (const simulation of [app, recovered]) simulation.tick(1.2)
  const timeline = (simulation) => simulation.s.transmission.receipts.map((r) => r.at)
  assert.deepEqual(timeline(app), [1, 2])
  assert.deepEqual(timeline(recovered), timeline(app))
})

test('a retomada mostra o explorador à equipe sem compartilhar seu relatório particular', (t) => {
  const { app, radio, crew: [, guest], open } = planet(t)
  guest.body.y = 150
  guest.body.items = ['fio', 'chapa', 'pilha', 'peca', 'circuito'].map((type) =>
    identify(guest, { type, id: ++guest.serial }, 2))
  for (const code of ['construir/controlador/L', 'construir/explorador/L'])
    app.action(guest.id, 'tool', { code }, guest)
  const id = guest.body.items[0].id
  const program = { degrees: 180, meters: 24, interval: 3, pattern: 'linha' }
  radio.send(guest, 'tool', { code: 'lancar/v' + id, program }, 1, 'partida')
  app.tick(4)
  assert.ok(guest.scouts.some((o) => o.active && o.report))
  app.archive.checkpoint(app, 4000)
  const restored = open()
  restored.app.tick(1.5)
  const [host, owner] = restored.crew
  const photos = (o) => restored.radio.journal(o, 0, 'conversa').rows.filter((row) => row.foto)
  assert.equal(photos(owner).length, 1)
  assert.equal(photos(host).length, 0)
  const visible = restored.radio.view(host).scouts.find((o) => o.id === id)
  assert.ok(visible && Number.isFinite(visible.x) && Number.isFinite(visible.y))
  for (const field of ['report', 'interval', 'meters', 'pattern', 'wh']) assert.ok(!(field in visible))
  const own = restored.radio.view(owner).scouts.find((o) => o.id === id)
  const report = guest.scouts.find((o) => o.id === id).report
  assert.deepEqual(own.report, codec.decode(codec.encode(report)))
  assert.equal(own.pattern, program.pattern)
})

test('unir outra peça fora da vista do colega não reescreve a lembrança dele', (t) => {
  const { app, radio, crew: [host, guest], open } = planet(t)
  const center = host.items.find((o) => o.type === 'circuito')
  const first = object(host, 'fio', 409, 125)
  const second = object(host, 'fio', 409, 107)
  const join = (part) => {
    const codes = ['unir/v' + center.id + '/v' + part.id, 'unir/v' + part.id + '/v' + center.id]
    const { code } = app.view(true, host).options.find((o) => codes.includes(o.code))
    app.action(host.id, 'tool', { code }, host)
  }
  join(first)
  guest.lastLook = null
  look(guest)
  assert.deepEqual(guest.seen[center.id].links, [first.id])
  guest.body.x += 120
  expand(guest)
  look(guest)
  assert.ok(!app.scene(guest, 'global').targets.includes(center.id))
  join(second)
  app.tick(2.5)
  assert.deepEqual(center.links, [first.id, second.id])
  const remembered = radio.scene(guest, 'known')
  assert.deepEqual(remembered.seen[center.id].links, [first.id])
  assert.deepEqual(remembered.items.find((o) => o.id === center.id).links, [first.id])
  assert.deepEqual(radio.scene(host, 'global').items.find((o) => o.id === center.id).links, [first.id, second.id])
  app.archive.checkpoint(app, 2500)
  const reader = open().crew[1]
  assert.deepEqual(reader.seen[center.id].links, [first.id])
  reader.body.x -= 120
  look(reader)
  assert.deepEqual(reader.seen[center.id].links, [first.id, second.id])
})
