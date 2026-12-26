import test from 'node:test'
import assert from 'node:assert/strict'
import { act, advance } from '../src/body.js'
import { create, restoreEnvironment } from '../src/world.js'
import { addOrb } from '../src/crew.js'
import { transferir } from '../src/interior.js'
import { Life } from '../src/life.js'
import { measureSignal, observeScience, scienceView, takeSample } from '../src/science.js'
import { bagLoad } from '../public/land.js'
import { engineeringView, fabricate, rechargeTools, storeSample, useProbe } from '../src/engineering.js'

const emit = () => {}
const sample = () => ({ id: 'veio-1', kg: 0.48, hardness: 3, conductivity: 1 })

test('o piloto só repara com peças reais da base e aguarda sob cobertura quando o estoque acaba', () => {
  const app = new Life({ current: emit, start(s) { s.id = 1 }, save: emit })
  app.create = () => create(52, 0, 0, true)
  app.start()
  const { body, items } = app.s
  const base = items.find((o) => o.type === 'conteiner')
  const parts = () => base.estoque.filter((it) => it.type === 'peca').length
  assert.equal(parts(), 2)
  for (let left = 1; left >= 0; left--) {
    body.integridade = 42
    body.oxidacao = 28
    app.tick(2)
    assert.equal(parts(), left)
    assert.ok(body.integridade > 73 && body.integridade <= 74)
    assert.ok(body.oxidacao < 1)
    assert.ok(!body.items.some((it) => it.type === 'peca'))
    // Volte a danificar no intervalo entre terminar o reparo e receber a próxima rota.
    for (let i = 0; i < 10 && app.s.plan?.kind === 'observação'; i++) app.tick(0.05)
    assert.equal(app.s.plan, null)
  }
  body.integridade = 42
  app.tick(10)
  assert.equal(body.inside?.id, base.id)
  assert.equal(app.view().expedition.phase, 'standby')
  assert.equal(parts(), 0)
  assert.ok(body.integridade <= 42)
})

test('a campanha concluída preserva as pontas e um novo programa pode sair do abrigo', () => {
  const app = new Life({ current: emit, start(s) { s.id = 1 }, save: emit })
  app.create = () => create(52, 0, 0, true)
  app.start()
  app.tick(27)
  const s = app.s
  const item = s.body.items.find((o) => o.type === 'microssonda')
  const left = item.durability
  const evidence = s.competition.records.find((r) => r.kind === 'probe')
  for (const composition of ['A', 'B']) s.competition.records.push({ ...evidence, composition })
  app.tick(25)
  assert.ok(s.body.inside)
  assert.equal(item.durability, left)
  assert.equal(s.plan.kind, 'espera')
  app.action(1, 'firmware', { source: 'orbe 1\nwhen available sair -> tool sair\nelse -> explore 0' })
  app.tick(8)
  assert.ok(!s.body.inside)
  assert.equal(s.firmware.errors, 0)
  assert.ok(!s.pilot.recovery)
  assert.ok(!engineeringView(s).atBase)
})
function expedition() {
  const s = create(42, 0, 0, true)
  s.pause = false
  return s
}

function travel(s, direcao) {
  act(s, { ato: 'andar', direcao, marcha: 'rapida', metros: 'longa' }, emit)
  for (let i = 0; i < 500 && s.plan; i++) advance(s, 0.05, emit)
  assert.equal(s.wake, 'Destino alcançado')
}

test('A carga altera a tração no retorno. A bancada consome a amostra sem criar massa', () => {
  const s = expedition()
  const empty = bagLoad(s.body.items)
  travel(s, 'L')
  assert.ok(s.distance > 5.99)
  observeScience(s, emit)
  const [{ id }] = scienceView(s).signals
  measureSignal(s, id, false, emit)
  advance(s, 1, emit)
  const reading = measureSignal(s, id, false, emit)
  const ore = storeSample(s, () => takeSample(s, id, emit), emit)
  assert.equal(ore.hardness, reading.hardness)
  assert.equal(ore.conductivity, reading.conductivity)
  assert.throws(() => storeSample(s, () => takeSample(s, id, emit), emit), /já foi coletada/)
  const loaded = bagLoad(s.body.items)
  assert.equal(loaded.weightKg, 0.48)
  assert.ok(loaded.speedMult < empty.speedMult)
  assert.ok(loaded.energyMult > empty.energyMult)
  assert.throws(() => fabricate(s, emit), /base/)
  assert.equal(engineeringView(s).samples, 1)
  travel(s, 'O')
  assert.ok(s.distance > 11.99)
  const before = engineeringView(s)
  const tool = fabricate(s, emit)
  assert.notEqual(tool.id, ore.id)
  assert.deepEqual(s.body.items, [tool])
  assert.deepEqual(bagLoad(s.body.items), loaded)
  assert.equal(engineeringView(s).chargeJ, before.chargeJ - before.craftJ)
  assert.equal(engineeringView(s).samples, 0)
  assert.deepEqual(s.engineering.firstBuild, { id: tool.id, signal: ore.signal, at: s.t, collector: 1 })
  assert.throws(() => fabricate(s, emit), /ponta útil/)
  const restored = JSON.parse(JSON.stringify(s))
  restoreEnvironment(restored)
  assert.deepEqual(engineeringView(restored), engineeringView(s))
  assert.deepEqual(restored.engineering.firstBuild, s.engineering.firstBuild)
  const analyze = () => useProbe(restored, () => measureSignal(restored, id, true, emit), emit)
  assert.throws(analyze, /Aproxime-se/)
  assert.deepEqual(engineeringView(restored), engineeringView(s))
  travel(restored, 'L')
  const result = analyze()
  assert.ok(result.thermal > 0 && result.strength > 0)
  assert.equal(engineeringView(restored).tool.durability, tool.maxDurability - 1)
})

test('Mala, pinças, rodas e energia impedem extração antes de tocar na jazida', () => {
  const s = expedition()
  const collect = () => storeSample(s, () => assert.fail('Retirou matéria sem condições de coleta'), emit)
  s.body.bagWorn = false
  assert.throws(collect, /mala/)
  s.body.bagWorn = true
  s.body.items = [{ type: 'chapa', pinca: 1 }, { type: 'fio', pinca: 2 }]
  assert.throws(collect, /pinças/)
  s.body.items = Array.from({ length: 16 }, () => ({ type: 'chapa', kg: 0.74 }))
  assert.throws(collect, /Peso/)
  s.body.items = Array.from({ length: 8 }, () => ({ type: 'sucata', kg: 0.01 }))
  assert.throws(collect, /Volume/)
  s.body.items = []
  s.body.left = 0.1
  assert.throws(collect, /Pare/)
  s.body.left = 0
  s.engineering = { chargeJ: 5 }
  assert.throws(collect, /recarga/)
  s.engineering.chargeJ = 6
  assert.throws(() => storeSample(s, () => { throw new Error('Esgotada') }, emit), /Esgotada/)
  assert.equal(engineeringView(s).chargeJ, 6)
  assert.equal(s.body.items.length, 0)
  storeSample(s, sample, emit)
  assert.throws(() => fabricate(s, emit), /recarga/)
  assert.equal(engineeringView(s).samples, 1)
})

test('O painel carrega só com excedente, até 5 W e 40 J. O capacitor não alimenta as rodas', () => {
  const s = expedition()
  storeSample(s, sample, emit)
  fabricate(s, emit)
  assert.equal(s.body.energiaUsadaJ, 24)
  assert.equal(engineeringView(s).chargeJ, 0)
  assert.throws(() => useProbe(s, () => assert.fail(), emit), /recarga/)
  Object.assign(s.body, { solar: 3, demanda: 4 })
  rechargeTools(s, 10)
  assert.equal(engineeringView(s).chargeJ, 0)
  s.body.demanda = 1.5
  rechargeTools(s, 2)
  assert.equal(engineeringView(s).chargeJ, 3)
  advance(s, 1, emit)
  assert.equal(engineeringView(s).chargeJ, 8)
  advance(s, 10, emit)
  assert.equal(engineeringView(s).chargeJ, 40)
  s.t = 11 * 3600
  advance(s, 0.05, emit)
  assert.equal(s.body.desligado, true)
  assert.throws(() => useProbe(s, () => assert.fail(), emit), /indisponíveis/)
  assert.equal(engineeringView(s).chargeJ, 40)
})

test('Dureza e condutividade alteram a ponta. Só leituras válidas gastam energia e material', () => {
  const s = expedition()
  storeSample(s, sample, emit)
  const probe = fabricate(s, emit)
  assert.equal(probe.durability, 3)
  assert.equal(probe.energyJ, 6)
  advance(s, 8, emit)
  const energy = s.body.energiaUsadaJ
  assert.throws(() => useProbe(s, () => { throw new Error('Fora de alcance') }, emit), /alcance/)
  assert.equal(s.body.energiaUsadaJ, energy)
  assert.equal(s.engineering.lastProbe, undefined)
  for (let i = 0; i < 3; i++) assert.equal(useProbe(s, () => i, emit), i)
  assert.equal(s.body.energiaUsadaJ, energy + 18)
  assert.deepEqual(s.engineering.lastProbe, { id: probe.id, at: s.t })
  assert.equal(engineeringView(s).tool, null)
  assert.equal(engineeringView(s).spent, 1)
  assert.throws(() => useProbe(s, () => assert.fail(), emit), /ponta útil/)
  advance(s, 5, emit)
  storeSample(s, () => ({ ...sample(), id: 'veio-2', hardness: 7, conductivity: 100000 }), emit)
  const next = fabricate(s, emit)
  assert.equal(next.durability, 7)
  assert.equal(next.energyJ, 3)
  assert.equal(s.engineering.firstBuild.id, probe.id)
  assert.equal(bagLoad(s.body.items).weightKg, 0.96)
})

test('O depósito permite cooperação sem transferir energia ou autoria da coleta', () => {
  const s = expedition()
  const orb = addOrb(s, 'visitante')
  const base = s.items.find((o) => o.type === 'conteiner')
  const item = storeSample(s, sample, emit)
  transferir(s, base, { ato: 'depositar', peca: 'v' + item.id }, emit)
  assert.equal(engineeringView(s).samples, 0)
  Object.assign(orb.body, { x: 157, y: 160, solar: 18 })
  transferir(orb, base, { ato: 'retirar', peca: 'v' + item.id }, emit)
  assert.equal(engineeringView(orb).samples, 1)
  fabricate(orb, emit)
  assert.equal(orb.engineering.firstBuild.collector, s.player)
  assert.equal(engineeringView(orb).chargeJ, 6)
  assert.equal(engineeringView(s).chargeJ, 18)
  assert.equal(engineeringView(s).tool, null)
  assert.equal(s.engineering.firstBuild, undefined)
})
