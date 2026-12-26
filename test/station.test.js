import test from 'node:test'
import assert from 'node:assert/strict'
import { serve } from '../server.js'
import { blueprint, compile } from '../src/blueprint.js'
import { oficina } from '../src/demonstracao.js'
import { C } from '../src/station.js'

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
  app.tick(1.15)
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
  const calls = []
  const provider = async ({ body }) => {
    const input = JSON.parse(body.input)
    calls.push(input)
    return { usage: { cost: 0 }, output: [{ type: 'message', content: [{ type: 'output_text',
      text: JSON.stringify({ texto: 'Resposta de teste', acao: 'ajustar', ajustes: { velocidade: 40 }, passos: ['mover'] }),
    }] }] }
  }
  const server = await serve({ port: 0, key: 'teste-local', provider, demonstration: 'oficina', distanceKm: C })
  t.after(() => server.close())
  const { app } = server
  await app.connect()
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
  assert.equal(calls.length, 0)
  s.weather = 'Céu aberto'
  for (let i = 0; i < 40; i++) {
    app.tick(0.25)
    if (app.flight) await app.flight.promise
  }
  assert.deepEqual(calls.map((req) => req.observacoes.voz[0]), ['Entrada 1', 'Entrada 2'])
  assert.ok(calls[0].episodios.some((e) => e.type === 'alerta'))
  assert.equal(calls[1].dialogo[0].pergunta, 'Entrada 1')
  assert.deepEqual(s.pilot.profile, profile)
  assert.equal(s.pilot.auto, false)
  const receipts = station.view(s).link.receipts
  assert.deepEqual(receipts.map((r) => r.status), ['recebido', 'recebido'])
  assert.ok(receipts[1].at > receipts[0].at && receipts[0].at > 21)
  const entries = station.journal(s, 0, 'conversa').rows
  assert.deepEqual(entries.filter((e) => e.tipo === 'voz').map((e) => e.texto), ['Entrada 1', 'Entrada 2'])
})
