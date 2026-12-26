import test from 'node:test'
import assert from 'node:assert/strict'
import {
  compileFirmware, EXAMPLES, firmwareContext, LIMITS, newMemory, runFirmware, trainFirmware,
} from '../public/firmware.js'
import {
  decideFirmware, firmwareFault, firmwareSuccess, firmwareView, installFirmware, validateFirmware,
} from '../src/firmware.js'
import { Life } from '../src/life.js'
import { create } from '../src/world.js'

const emit = () => {}
const custom = (rule) => ({ source: 'orbe 1\nelse -> ' + rule })
const orb = () => ({ t: 0 })
const step = (s, input = {}) => decideFirmware(s, input, emit)

test('o rádio aceita exatamente uma solicitação tipada e nunca recebe código compilado', () => {
  const request = custom('explore 72')
  for (const valid of [request, { factory: true }, { version: 1 }])
    assert.deepEqual(validateFirmware(valid), valid)
  for (const invalid of [
    [], null, {}, { factory: 1 }, { version: 0 }, { version: 1.4 }, { version: '1' },
    { ...request, factory: true }, { ...request, memory: {} }, { source: compileFirmware(request.source) },
    { source: [request.source] }, Object.create(request), JSON.parse('{"__proto__":{"factory":true}}'),
  ]) assert.throws(() => validateFirmware(invalid))
})

test('o compilador bloqueia programas fora da linguagem e dá diagnóstico na linha', () => {
  for (const line of [
    'process.exit()', 'fetch("x")', 'import fs', 'loop', 'while 1', 'return true', 'explore Infinity',
    'launch -1 20 5 linha', 'launch 360 20 5 linha', 'launch 45 61 5 linha', 'launch 45 2 3 linha',
    'launch 30 3 21 zigue', 'launch 30 3 2 zigue', 'launch 30 3 3 outro', 'launch 30 3 3 linha extra',
    'tool ../../foo', 'tool x.y', 'explore 1e10', 'set r8 3 ; wait', 'add r0 constructor ; wait',
    'set __proto__ 1 ; wait', 'set r2 worldKey ; wait', 'report seed ; wait', 'wait ; return',
  ]) assert.throws(() => validateFirmware(custom(line)), /Linha 2/)
  for (const value of [
    'when seed == 0', 'when constructor', 'when __proto__', 'when options', 'when time constructor 0',
    'when signal or danger', 'when danger == true', 'when stage != futuro', 'when event == team',
  ]) assert.throws(() => compileFirmware('orbe 1\n' + value + ' -> wait\nelse -> factory'), /Linha 2/)
  for (const src of [
    '', 'orbe 2\nelse -> wait', 'orbe 1 memory 256\nelse -> wait', 'else -> wait',
    'orbe 1\nwhen danger -> wait', 'orbe 1\nelse -> wait\nelse -> clean',
  ]) assert.throws(() => compileFirmware(src))
})

test('limites de UTF-8, linhas, regras e instruções antes de executar', () => {
  const base = custom('wait').source + ' #'
  const full = base + 'a'.repeat(LIMITS.bytes - base.length)
  assert.doesNotThrow(() => compileFirmware(full))
  assert.throws(() => compileFirmware(full.slice(0, -1) + 'á'), /4096/)
  assert.throws(() => compileFirmware(base + '\n'.repeat(LIMITS.lines)), /96/)
  const many = (n) => 'orbe 1\n' + 'when danger -> wait\n'.repeat(n) + 'else -> factory'
  assert.doesNotThrow(() => compileFirmware(many(LIMITS.rules - 1)))
  assert.throws(() => compileFirmware(many(LIMITS.rules)), /48/)
  const effects = (n) => custom('add r0 1 ; '.repeat(n) + 'explore r0').source
  const complete = compileFirmware(effects(LIMITS.instructions - 1))
  assert.equal(complete.instructions, LIMITS.instructions)
  assert.equal(runFirmware(complete, newMemory(), {}).action.degrees, LIMITS.instructions - 1)
  assert.throws(() => compileFirmware(effects(LIMITS.instructions)), /192/)
})

test('duas expedições não compartilham registradores nem acesso ao restante do mundo', () => {
  const a = orb(), b = orb()
  const source = custom('add r0 25 ; explore r0')
  installFirmware(a, source, emit)
  installFirmware(b, source, emit)
  const privateField = { get worldKey() { throw new Error('Não deveria ser lido.') } }
  assert.deepEqual(step(a, privateField), { op: 'explore', degrees: 25 })
  assert.equal(step(a).degrees, 50)
  assert.equal(step(b).degrees, 25)
  assert.equal(step(JSON.parse(JSON.stringify(a))).degrees, 75)
  assert.equal(step(b).degrees, 50)
  assert.deepEqual(firmwareView(orb()).versions, [])
  assert.throws(() => installFirmware(orb(), { version: 1 }, emit), /indisponível/)
  const report = firmwareView(a)
  assert.ok(!('memory' in report))
  report.history[0].op = 'mudou'
  assert.equal(firmwareView(a).history[0].op, 'install')
})

test('bancos compatíveis mantêm o estado e a fábrica permite voltar a uma versão anterior', () => {
  const s = orb()
  installFirmware(s, custom('set r7 123 ; wait'), emit)
  step(s)
  installFirmware(s, custom('explore r7'), emit)
  assert.equal(step(s).degrees, 123)
  installFirmware(s, { factory: true }, emit)
  assert.equal(step(s), null)
  assert.equal(firmwareView(s).source, '')
  installFirmware(s, { version: 2 }, emit)
  assert.equal(step(s).degrees, 123)
  installFirmware(s, { source: 'orbe 1 memory 1\nelse -> explore r7' }, emit)
  assert.equal(step(s).degrees, 0)
  for (let i = 0; i < LIMITS.versions; i++) installFirmware(s, custom('factory'), emit)
  assert.equal(firmwareView(s).versions.length, LIMITS.versions)
  const snapshot = structuredClone(s)
  assert.throws(() => installFirmware(s, { version: 1 }, emit))
  assert.throws(() => installFirmware(s, custom('inválido'), emit))
  assert.deepEqual(s, snapshot)
})

test('eventos e ferramentas usam só as leituras do momento', () => {
  const s = orb()
  installFirmware(s, { source: `orbe 1
when event == start -> explore -15
when event == signal -> approach
when event == stage and stage == hipótese -> measure
when danger and not atBase -> return
when available construir/estufa/L -> tool construir/estufa/L
when signal and signalDistance <= 1 -> probe
else -> wait` }, emit)
  assert.equal(step(s).degrees, 345)
  assert.equal(step(s, { danger: true }).op, 'return')
  assert.equal(step(s, { signal: true, stage: 'suspeita' }).op, 'approach')
  assert.equal(step(s, { signal: true, stage: 'hipótese' }).op, 'measure')
  assert.equal(step(s, { signal: true, signalDistance: 1 }).op, 'probe')
  assert.equal(step(s, { signal: false, stage: 'hipótese', signalDistance: 0 }).op, 'wait')
  assert.deepEqual(step(s, { options: ['construir/estufa/L'] }), { op: 'tool', code: 'construir/estufa/L' })
  assert.equal(step(s, { options: [] }).op, 'wait')
})

test('falhas repetidas devolvem a decisão à fábrica sem desligar o outro orbe', () => {
  const s = orb(), other = orb()
  installFirmware(s, custom('tool construir/estufa/L'), emit)
  installFirmware(other, custom('wait'), emit)
  for (let i = 0; i < LIMITS.faults; i++) assert.equal(step(s), null)
  assert.equal(firmwareView(s).errors, LIMITS.faults)
  assert.equal(firmwareView(s).factory, true)
  assert.equal(step(other).op, 'wait')
  installFirmware(s, custom('collect'), emit)
  firmwareFault(s, 'Amostra ausente.', emit)
  firmwareSuccess(s)
  firmwareFault(s, 'Amostra ausente.', emit)
  firmwareFault(s, 'Amostra ausente.', emit)
  assert.equal(firmwareView(s).factory, false)
  firmwareFault(s, 'Amostra ausente.', emit)
  assert.equal(firmwareView(s).factory, true)
})

test('relatórios têm limite, histórico circular e contexto sem comentários ou memória', () => {
  const s = orb(), messages = []
  const source = 'orbe 1\n# confidencial\nelse -> report solar ; wait # confidencial'
  installFirmware(s, { source }, emit)
  for (; s.t < 90; s.t++) decideFirmware(s, { solar: 12 }, (type, data) => messages.push([type, data]))
  assert.equal(messages.length, 3)
  assert.ok(messages.every(([type, data]) => type === 'piloto' && data.texto.includes('solar = 12')))
  assert.equal(s.firmware.history.length, LIMITS.history)
  const firmware = firmwareView(s)
  assert.equal(firmware.history.length, 6)
  assert.equal(firmware.history.at(-1).at, 89)
  const view = {
    team: ['confidencial'], worldKey: 'confidencial', body: { x: 77, solar: 12, identity: 'confidencial' },
    expedition: { firmware, metrics: { energy: 72, player: 'confidencial' }, objective: 'Investigar',
      science: { signals: [
        { stage: 'suspeita', id: 'confidencial', x: 1, density: 4.5 },
        { stage: 'hipótese', density: 4.5, hardness: 6 },
        { stage: 'confirmada', density: 4.5, hardness: 6, thermal: 5 },
      ] } },
  }
  const context = firmwareContext(view)
  assert.ok(!JSON.stringify(context).includes('confidencial'))
  assert.equal(context.capabilities.solar, 12)
  assert.equal(context.report.energy, 72)
  assert.deepEqual(context.report.signals, [
    { stage: 'suspeita' }, { stage: 'hipótese', density: 4.5 }, { stage: 'confirmada', density: 4.5, hardness: 6 },
  ])
  assert.equal(context.report.decisions, 90)
  assert.doesNotThrow(() => compileFirmware(context.firmware.source))
})

test('as mesmas pistas distinguem o prospector de espera, marcha cega e ações impossíveis', () => {
  const [miner, sweep, solar] = EXAMPLES.map(({ source }) => trainFirmware(source))
  assert.deepEqual(miner, trainFirmware(EXAMPLES[0].source))
  assert.equal(miner.crafted, miner.runs)
  assert.equal(miner.discoveries, miner.runs * 2)
  assert.equal(miner.errors, 0)
  assert.ok(sweep.energy > miner.energy)
  assert.ok(solar.efficiency > 0)
  assert.ok(trainFirmware(null).discoveries > 0)
  const stationary = trainFirmware(custom('wait').source)
  assert.equal(stationary.discoveries, 0)
  assert.equal(stationary.idle, 90)
  const straight = trainFirmware(custom('explore 0').source)
  assert.ok(straight.survival < miner.survival)
  assert.ok(straight.energy > miner.energy)
  assert.equal(trainFirmware(custom('tool nao_disponivel').source).errors, LIMITS.faults * miner.runs)
})

function mission(source) {
  const life = new Life({ current: emit, start(s) { s.id = 1 }, save: emit })
  life.create = () => create(52, 0, 0, true)
  life.start()
  life.action(1, 'firmware', { source })
  return life
}

test('cada exemplo completa a primeira investigação no motor autoritativo', () => {
  for (const { source, name } of EXAMPLES) {
    const life = mission(source)
    assert.equal(life.view().expedition.science.signals.length, 0)
    for (let i = 0; i < 60 && !life.s.engineering?.lastProbe; i++) life.tick(1)
    const { science, engineering, firmware } = life.view().expedition
    assert.equal(firmware.version, 1, name)
    assert.equal(firmware.errors, 0, name)
    assert.ok(firmware.decisions > 0, name)
    assert.ok(science.signals.some((o) => o.advanced && o.evidence.length === 3), name)
    assert.equal(engineering.samples, 0, name)
    assert.equal(engineering.tool.durability, engineering.tool.maxDurability - 1, name)
    assert.ok(life.s.engineering.firstBuild.at < life.s.engineering.lastProbe.at, name)
  }
})

test('pedidos de coleta sem observação falham no motor e a fábrica reassume', () => {
  const life = mission(custom('collect').source)
  life.tick(5)
  const { engineering, firmware } = life.view().expedition
  assert.equal(firmware.errors, LIMITS.faults)
  assert.equal(firmware.factory, true)
  assert.equal(engineering.samples, 0)
  assert.deepEqual(Object.keys(life.s.extractions), [])
  life.tick(30)
  assert.ok(life.s.engineering.lastProbe)
})

test('o programa lê a última medição, mesmo depois da troca do alvo', () => {
  const app = mission('orbe 1\nwhen advanced -> set r1 thermal ; set r2 strength ; wait\nelse -> factory')
  app.tick(35)
  const reading = app.s.science.signals.find((o) => o.advanced)
  assert.ok(reading)
  assert.deepEqual(app.s.firmware.memory.registers.slice(1, 3), [reading.thermal, reading.strength])
  assert.equal(app.s.firmware.errors, 0)
})

test('a sonda usa a direção local, mede o trecho escavado e volta em modo de fábrica', () => {
  const app = mission([
    'orbe 1',
    'when cable >= 2 -> set r1 pressure ; set r2 temperature ; wait',
    'when available tunel/L -> tool tunel/L',
    'when available tunel/baixo -> tool tunel/baixo',
    'when available cavar/L -> tool cavar/L',
    'else -> wait',
  ].join('\n'))
  Object.assign(app.s.body, { x: 220, y: 150 })
  app.tick(5)
  assert.equal(app.s.probe, undefined)
  assert.ok(!app.view().expedition.science.pore)
  app.tick(30)
  const { pore } = app.view().expedition.science
  assert.ok(pore.pressure > 0 && Number.isFinite(pore.temperature))
  assert.equal(app.s.probe.length, 2)
  assert.deepEqual(app.s.firmware.memory.registers.slice(1, 3), [pore.pressure, pore.temperature])
  assert.equal(app.s.firmware.errors, 0)
  app.action(1, 'firmware', { factory: true })
  app.tick(1.5)
  assert.equal(app.s.probe, undefined)
})
