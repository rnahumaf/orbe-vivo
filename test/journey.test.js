import test from 'node:test'
import assert from 'node:assert/strict'
import { progress, reconnaissance } from '../public/journey.js'
import { projectChart } from '../public/map.js'
import { collectSamples, layerScale } from '../public/layers.js'
import { connectAtlas, overview } from '../src/atlas.js'
import { Life } from '../src/life.js'
import { C, Station } from '../src/station.js'
import { create } from '../src/world.js'

function launch() {
  const app = new Life({ current() {}, save() {}, start(s) { s.id = 1 }, continuous: true })
  app.create = () => create(103, 0, 0, true, true)
  app.start()
  return app
}

test('a câmera não mede o solo distante e o mapa conserva mais que as 32 leituras do firmware', () => {
  const app = launch(), s = app.s
  const radio = app.station = new Station(app)
  assert.equal(radio.view(s).waiting, false)
  assert.equal(radio.view(s).link.seconds, 0)
  assert.equal(radio.chart(s, 0).samples, undefined)
  app.tick(80)
  const state = radio.view(s)
  const { samples, spans } = radio.chart(s, 0)
  assert.equal(state.expedition.science.transect.length, 32)
  assert.ok(samples.length > 32 && samples.length < spans.reduce((sum, a) => sum + a[2], 0))
  for (const [x, y, at, fault, temp, water, grade] of samples) {
    assert.ok(spans.some(([a, b, n]) => b === y && x >= a && x < a + n))
    assert.ok(at <= state.t && Number.isFinite(temp))
    assert.ok([fault, water, grade].every((v) => v >= 0 && v <= 100))
  }
})

test('uma missão antiga recupera apenas perfis observados e nunca converte o fluxo térmico em graus', () => {
  const row = { x: -0.25, y: 0.25, at: 5, depth: 0, fracture: 0, heat: 81, hydration: 37, grade: 100 }
  const science = { transect: [row, { ...row, x: 1.25, depth: 1.5 }, { ...row, x: 1.75, at: 6 },
    { ...row, x: 42 }], signals: [{ survey: { ...row, x: 0.25 } }] }
  const table = new Map(), state = { t: 5, expedition: { science } }
  const spans = [[-1, 0, 5]]
  collectSamples(table, {}, state, spans)
  assert.deepEqual([...table.keys()], ['-1,0', '0,0'])
  assert.equal(layerScale(table, 2).count, 0)
  assert.equal(layerScale(table, 2).color(table.get('-1,0')), undefined)
  assert.equal(layerScale(table, 1).count, 2)
  assert.notEqual(layerScale(table, 1).color(table.get('0,0')), layerScale(table, 4).color(table.get('0,0')))
  collectSamples(table, { samples: [[0, 0, 5, 0, -3.2, 37, 100], [1, 0, 6, 0, 4, 3, 0]] }, state, spans)
  const scale = layerScale(table, 2)
  assert.deepEqual([scale.count, scale.low, scale.high], [1, -3.2, -3.2])
  assert.ok(scale.color(table.get('0,0')))
})

test('o enlace direto preserva o relógio de recuperação e a fila durante uma interrupção', () => {
  const app = launch(), s = app.s
  const radio = app.station = new Station(app)
  const program = { source: 'orbe 1\nelse -> wait' }
  assert.throws(() => radio.send(s, 'firmware', { source: 'inválido' }, 1))
  radio.send(s, 'firmware', program, 1, 'um', 0.6)
  app.tick(0.5)
  assert.equal(radio.view(s).link.receipts[0].status, 'aguardando confirmação')
  assert.equal(s.transmission.queue.length, 1)
  s.body.desligado = true
  s.t = 4
  radio.receive(s)
  radio.capture(s)
  assert.equal(radio.view(s).link.signal, 'Sinal interrompido')
  assert.equal(s.transmission.queue.length, 1)
  s.body.desligado = false
  s.t = 5
  radio.receive(s)
  radio.capture(s)
  const live = radio.view(s)
  assert.equal(live.link.age, 0)
  assert.equal(live.link.receipts[0].status, 'recebido')
  assert.equal(live.link.receipts[0].at, 5)
  assert.equal(live.expedition.firmware.source, program.source)
  radio.send(s, 'firmware', program, 1, 'um')
  assert.equal(s.transmission.queue.length, 0)
})

test('armário vazio durante a montagem não antecipa a próxima saída, que depende do rádio', () => {
  const app = launch(), s = app.s
  app.tick(9)
  assert.equal(app.view().expedition.locker.length, 0)
  assert.equal(progress(app.view()).title, 'Preparando a saída')
  app.tick(196)
  const radio = app.station = new Station(app, C)
  app.tick(2)
  const received = () => progress(radio.view(s))
  assert.ok(s.body.inside)
  assert.equal(received().page, 'sortie')
  radio.send(s, 'firmware', { source: reconnaissance }, 1)
  assert.equal(received().page, 'uplink')
  app.tick(0.5)
  assert.ok(app.view().expedition.firmware.factory)
  app.tick(1)
  assert.equal(s.firmware.version, 1)
  assert.equal(received().page, 'uplink')
  app.tick(6)
  assert.equal(received().title, 'Reconhecimento')
  assert.ok(!s.body.inside)
  app.tick(36)
  assert.equal(received().title, 'Voltando à base')
  app.tick(43)
  assert.ok(s.body.inside && !s.firmware.errors)
  assert.equal(received().title, 'Reconhecimento concluído')
  assert.ok(radio.view(s).expedition.firmware.distance >= 20)
  radio.send(s, 'firmware', { version: 1 }, 2)
  app.tick(9)
  assert.equal(s.firmware.versions.length, 1)
  assert.ok(!s.body.inside)
  assert.ok(radio.view(s).expedition.firmware.distance < 20)
})

test('mapa e leituras param na imagem recebida, inclusive com data de consulta futura', () => {
  const app = launch(), s = app.s
  const radio = app.station = new Station(app, C)
  assert.equal(radio.chart(s, 0), null)
  app.tick(33)
  const received = radio.view(s)
  const chart = radio.chart(s, 0)
  assert.ok(chart.route.length && chart.spans.length)
  assert.ok(received.expedition.science.survey.at <= received.t)
  s.known['1200,1200'] = { at: s.t, soil: 'terra' }
  s.route.push({ x: 9600, y: 9600, at: s.t })
  assert.deepEqual(radio.chart(s, 0, 9999), chart)
  const projection = projectChart(received, chart.route, chart.spans, 320, 510)
  assert.equal(projection.points.length, chart.route.length)
  assert.equal(projection.signals.length, received.expedition.science.signals.length)
  for (const marker of [projection.home, projection.origin, ...projection.signals]) {
    const [x, y] = projection.xy(marker)
    assert.ok(x >= 0 && x < 320 && y >= 0 && y < 510)
  }
})

test('mapa cobre só o solo observado pelo titular e lê no máximo oito regiões por página', () => {
  const keys = Array.from({ length: 10 }, (_, i) => i + ',0')
  const s = { t: 23, player: 1, inactiveTiles: new Set(keys),
    mappedRegions: Object.fromEntries(keys.map((key, i) => [key, i + 1])) }
  let reads = 0
  connectAtlas(s, (key) => {
    reads++
    const x = Number(key.split(',')[0]) * 12
    return { players: {
      1: { known: { [x + ',0']: { at: 1 }, [x + ',1']: { at: 14 } }, seen: {} },
      2: { known: { [x + ',2']: { at: 2 } }, seen: {} },
    } }
  })
  const memory = { route: [], known: { '3,4': { at: 1 }, '4,4': { at: 5 }, '5,4': { at: 10 } } }
  const page = overview(s, memory, 9)
  assert.equal(reads, 8)
  assert.deepEqual(page.spans[0], [3, 4, 2])
  assert.equal(page.spans.length, 9)
  assert.ok(page.spans.slice(1).every(([, y, count]) => y === 0 && count === 1))
  assert.equal(page.next, 8)
  assert.deepEqual(overview(s, memory, 9, page.next), { spans: [[96, 0, 1]] })
  assert.equal(reads, 9)
  assert.deepEqual(overview(s, { known: {}, route: [{ x: 4, y: 8, cut: true, at: 2 },
    { x: 16, y: 8, at: 10 }] }, 9).route, [[4, 8, 1]])
  assert.throws(() => overview(s, memory, 9, -1), /inválida/)
})
