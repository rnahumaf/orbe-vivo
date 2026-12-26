import test from 'node:test'
import assert from 'node:assert/strict'
import { serve } from '../server.js'
import { blueprint, compile } from '../src/blueprint.js'
import { oficina } from '../src/demonstracao.js'
import { C } from '../src/station.js'

test('a estação local rejeita pilotagem antes de ocupar a fila e entrega o firmware pelo rádio', async (t) => {
  const server = await serve({ port: 0, directory: ':memory:', distanceKm: C })
  t.after(() => server.close())
  const { app, origin } = server
  app.start()
  const html = await (await fetch(origin)).text()
  const token = html.match(/<meta name="orbe" content="([^"]+)"/)[1]
  const send = (op, args) => fetch(origin + '/command', {
    method: 'POST', headers: { origin, 'X-Orbe': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, args, serial: 1, run: app.s.id }),
  })
  for (const [op, args] of [['brake', {}], ['auto', {}], ['pulse', { left: 75, right: 75 }], ['tool', { code: 'sair' }]]) {
    const res = await send(op, args)
    assert.equal(res.status, 400)
    assert.match((await res.json()).error, /firmware/)
  }
  assert.equal(app.s.transmission.cursor, 0)
  assert.equal(app.s.transmission.queue.length, 0)
  assert.equal((await send('firmware', { source: 'orbe 1\nelse -> wait' })).status, 200)
  const { sent, due } = app.s.transmission.queue[0]
  assert.equal(due, sent + 1)
  assert.ok(app.view().expedition.firmware.factory)
  app.tick(1.5)
  assert.equal(app.s.firmware.version, 1)
  assert.equal(app.s.pilot.auto, true)
})

test('a instalação converte o esforço nas três juntas e expõe só observações', async (t) => {
  const server = await serve({ port: 0, key: '', demonstration: 'oficina', distanceKm: C })
  t.after(() => server.close())
  const { app } = server
  app.start()
  const { s, station } = app
  const design = blueprint(s, 4, 1)
  assert.deepEqual(design, blueprint(oficina(), 4, 1))
  for (const change of [{ ratio: -1 }, { parent: 1 }, { thickness: 40 }, { sail: 1 }, { code: 'x' }]) {
    const bad = structuredClone(design)
    Object.assign(bad.nodes[1], change)
    assert.throws(() => compile(bad))
  }
  assert.equal(station.view(s).waiting, true)
  assert.equal(station.view(s).link.earliest, 1)
  app.tick(0.75)
  assert.equal(station.view(s).link.earliest, 0.25)
  assert.equal(station.view(s).body, undefined)
  app.tick(0.4)
  assert.equal(station.view(s).link.earliest, undefined)
  const joints = station.view(s).percepcoes.objetos.filter((o) => o.junta)
  assert.deepEqual(joints.map((o) => o.junta.cursoAparente).sort(), ['giro', 'horizontal', 'vertical'])
  const first = joints.find((o) => o.junta.cursoAparente === 'giro')
  const exposed = JSON.stringify([station.scene(s), station.view(s)])
  for (const key of [design.history, 'mechanical', 'spring', 'worldKey']) assert.ok(!exposed.includes(key))
  station.send(s, 'tool', { code: 'acionar/' + first.sinal + '/1' }, 1)
  app.tick(2)
  const parts = s.items.filter((o) => o.mechanical)
  const drive = parts[0].mechanical
  assert.ok(drive.work > 0 && drive.heat >= 0 && drive.q > 0)
  for (const part of parts) assert.equal(part.geometry.offset, drive.q * part.mechanical.drive)
  assert.ok(parts[1].geometry.offset > 0 && parts[2].x > parts[2].mechanical.origin.x)
  app.tick(2.5)
  assert.equal(s.episodes.filter((e) => e.type === 'ensaio').length, 1)
  assert.equal(station.view(s).link.receipts[0].status, 'recebido')
})

test('o rádio congela na tempestade, o piloto se abriga e as mensagens chegam uma vez em ordem', async (t) => {
  const server = await serve({ port: 0, demonstration: 'oficina', distanceKm: C })
  t.after(() => server.close())
  const { app } = server
  app.start()
  const { station, s } = app
  app.tick(1.1)
  const profile = structuredClone(s.pilot.profile)
  s.weather = 'Tempestade de areia'
  s.climateAt = 200
  app.tick(6)
  const frozen = station.view(s)
  const before = structuredClone(station.scene(s))
  assert.equal(frozen.link.signal, 'Sinal interrompido')
  assert.equal(s.pilot.evacuating, true)
  for (const id of [1, 1, 2]) station.send(s, 'voice', { text: 'Entrada ' + id, mode: 'chat' }, id)
  app.tick(14)
  assert.ok(s.body.inside && s.distance > 1)
  assert.equal(station.view(s).t, frozen.t)
  assert.deepEqual(station.scene(s), before)
  assert.deepEqual(station.scene(s, 'visor', s.t), { id: 0, waiting: true })
  assert.equal(station.records(s, frozen.t).length, 0)
  assert.ok(station.journal(s, 0, 'conversa').rows.every((e) => e.tipo !== 'voz'))
  assert.equal(s.transmission.queue.length, 2)
  s.weather = 'Céu aberto'
  app.tick(10)
  assert.equal(s.transmission.queue.length, 0)
  assert.ok(s.episodes.some((e) => e.type === 'alerta'))
  assert.deepEqual(s.pilot.profile, profile)
  assert.equal(s.pilot.auto, false)
  const receipts = station.view(s).link.receipts
  assert.deepEqual(receipts.map((r) => r.status), ['recebido', 'recebido'])
  assert.ok(receipts[1].at > receipts[0].at && receipts[0].at > 21)
  const entries = station.journal(s, 0, 'conversa').rows
  assert.deepEqual(entries.filter((e) => e.tipo === 'voz').map((e) => e.texto), ['Entrada 1', 'Entrada 2'])
})
