import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFirmware, firmwareContext, newMemory, runFirmware, trainFirmware } from '../public/firmware.js'
import { flyExpedition } from '../src/expedition.js'
import { installFirmware } from '../src/firmware.js'
import { create } from '../src/world.js'

const reading = { x: 0, y: -1.25, depth: 0, at: 10, fracture: 32, hydration: 8, heat: 10,
  anomaly: 44, grade: 60, gradient: 1.25, gradientBearing: 295 }

test('o programa de prospecção documentado segue o gradiente e compara leituras nas pistas', () => {
  const source = readFileSync(new URL('../public/prospeccao.txt', import.meta.url), 'utf8')
  const program = compileFirmware(source), memory = newMemory()
  const decide = (input) => runFirmware(program, memory, { solar: 15, integrity: 100, ...input })
  assert.equal(decide({}).action.op, 'factory')
  const input = { ...reading, survey: true }
  const first = decide(input)
  assert.deepEqual(first.action, { op: 'explore', degrees: 295 })
  assert.deepEqual(first.report, { name: 'r0', value: 60 })
  assert.equal(decide({ ...input, grade: 48, x: 2 }).report, undefined)
  assert.deepEqual(memory.registers.slice(0, 3), [60, 0, -1.25])
  assert.equal(decide({ ...input, integrity: 45 }).action.op, 'factory')
  const signal = { ...input, signal: true, options: ['expedition/measure'] }
  assert.equal(decide(signal).action.op, 'measure')
  assert.equal(decide({ ...signal, tool: true, charge: 12, options: ['expedition/probe'] }).action.op, 'probe')
  const result = trainFirmware(source)
  assert.equal(result.errors, 0)
  assert.equal(result.discoveries, 2 * result.runs)
})

test('a bordo, o espectro ordena as confirmações mesmo após revisitas e novas hipóteses', () => {
  const s = create(52, 12, 0, true), emit = () => {}
  s.science = { sampleIndex: 1, transect: [reading], signals: [
    { x: 160, y: 176, stage: 'confirmada', composition: 'Pirita · FeS₂', density: 5,
      evidence: [{ at: 1 }, { at: 2 }, { at: 9 }], advanced: true },
    { x: 184, y: 152, stage: 'confirmada', composition: 'Calcopirita · CuFeS₂', density: 4.1,
      evidence: [{ at: 4 }, { at: 5 }] },
    { x: 170, y: 160, stage: 'hipótese', density: 4.9, evidence: [{ at: 11 }] },
  ] }
  installFirmware(s, { source: `orbe 1
when not survey -> wait
when x != 0 -> wait
when y != -1.25 -> wait
when surveyAt != 10 -> wait
when not measured -> wait
when not previousConfirmed -> wait
when not confirmed -> wait
when discoveries == 2 and density == 4.9 and composition != previousComposition -> set r0 composition ; set r1 lastX ; set r2 lastY ; set r3 lastDensity ; set r4 previousComposition ; set r5 previousX ; set r6 previousY ; set r7 previousDensity ; wait
else -> wait` }, emit)
  flyExpedition(s, {}, emit, () => [])
  assert.deepEqual(s.firmware.memory.registers, [2, 11.5, 9.5, 4.1, 3, 10, 11, 5])
})

test('o contexto ordena o percurso e filtra propriedades por instrumento e estágio', () => {
  const survey = { ...reading, worldKey: 'sigiloso' }
  const transect = [survey, { ...survey, at: 3 }]
  const signal = { id: 'sigiloso', x: 161, y: 160, composition: 'Magnetita · Fe₃O₄', survey,
    density: 5, hardness: 6, conductivity: 55, thermal: 3, strength: 120 }
  const signals = ['suspeita', 'hipótese', 'confirmada'].map((stage) => ({ ...signal, stage }))
  signals.push({ ...signal, stage: 'confirmada', advanced: true, composition: 'sigiloso' })
  const context = firmwareContext({ body: { x: 500 }, expedition: {
    firmware: { source: 'orbe 1\nelse -> wait # sigiloso', memory: 'sigiloso' },
    science: { survey, transect, signals, hidden: 'sigiloso' },
  } })
  const { report } = context
  assert.doesNotMatch(JSON.stringify(context), /sigiloso|worldKey/)
  assert.deepEqual(report.survey, reading)
  assert.deepEqual(report.transect, [{ ...reading, at: 3 }, reading])
  assert.equal(transect[0].at, 10)
  const position = { x: 10.063, y: 10 }
  assert.deepEqual(report.signals[0], { stage: 'suspeita', ...position })
  assert.deepEqual(report.signals[1], { stage: 'hipótese', ...position, density: 5 })
  assert.deepEqual(report.signals[2], { stage: 'confirmada', ...position, density: 5, composition: 1,
    hardness: 6, conductivity: 55, survey: reading })
  assert.equal(report.signals[3].strength, 120)
  assert.equal(report.signals[3].thermal, 3)
})
