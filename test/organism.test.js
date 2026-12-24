import test from 'node:test'
import assert from 'node:assert/strict'
import { act, advance, interrupt } from '../src/body.js'
import { create, object, restoreEnvironment, sense } from '../src/world.js'
import { moveAnimals } from '../src/fauna.js'
import { rhythms, sightLine } from '../src/organism.js'
import { OrbeMotion } from '../public/pose.js'
import { blocked, dist } from '../public/land.js'

const noop = () => {}
function field() {
  const s = create(52)
  s.items = []
  s.fauna = []
  return s
}

test('Rolar acelera os ritmos do corpo. Dormir reduz o esforço acumulado e o pulso', () => {
  const s = field()
  delete s.body.effort
  restoreEnvironment(s)
  assert.equal(s.body.effort, 0)
  const initial = rhythms(s)
  act(s, { ato: 'andar', marcha: 'rapida', direcao: 'L', metros: 'media', forma: 'reta' }, noop)
  for (let i = 0; i < 25; i++) advance(s, 0.1, noop)
  const active = rhythms(s)
  assert.ok(active.breaths > initial.breaths && active.pulse > initial.pulse)
  const { corpo } = sense(s)
  assert.equal(corpo.respiracoesPorMin, active.breaths)
  assert.equal(corpo.batimentosPorMin, active.pulse)
  interrupt(s, noop, 'Parada')
  advance(s, 1, noop)
  assert.ok(rhythms(s).pulse < active.pulse && rhythms(s).pulse > initial.pulse)
  const tired = s.body.effort
  act(s, { ato: 'descansar', pausa: 'breve' }, noop)
  advance(s, 12, noop)
  assert.ok(s.body.effort < tired)
  assert.ok(rhythms(s).pulse < initial.pulse)
  s.end = 'inanição'
  assert.deepEqual(rhythms(s), { pulse: 0, breaths: 0 })
})

test('Acompanhar uma ave respeita a oclusão, o intervalo de atenção e o sono', () => {
  const s = field()
  const bird = { id: 1, family: 'ave', x: 192, y: 171, vx: 1, vy: 0, next: 100, step: 1 }
  s.fauna.push(bird)
  advance(s, 0.1, noop)
  assert.equal(sense(s).visao.foco, 'a1')
  advance(s, 0.1, noop)
  assert.equal(sightLine(s).x, bird.x)
  object(s, 'pedra', 175, 171)
  assert.equal(sightLine(s), null)
  assert.equal(sense(s).visao.foco, undefined)
  assert.deepEqual(sense(s).fauna, [])
  advance(s, 0.1, noop)
  s.items = []
  advance(s, 0.1, noop)
  assert.equal(sightLine(s), null)
  advance(s, 3, noop)
  assert.equal(sightLine(s).signal, 'a1')
  s.body.sleepUntil = 100
  advance(s, 0.1, noop)
  assert.equal(sightLine(s), null)
  assert.equal(s.attention, null)
})

test('Um inseto procura alimento e um roedor em repouso escapa pela lateral de uma pedra', () => {
  const s = field()
  const insect = { id: 1, family: 'inseto', x: 130, y: 171, vx: 0, vy: 0, next: 0, step: 0 }
  const mouse = { id: 2, family: 'roedor', x: 174, y: 171, vx: 0, vy: 0, next: 10, step: 0 }
  s.fauna.push(insect, mouse)
  const fruit = object(s, 'fruto', 130, 183)
  object(s, 'pedra', 185, 171)
  const before = dist(insect, fruit)
  moveAnimals(s, 0.1)
  assert.ok(dist(insect, fruit) < before)
  assert.equal(insect.x, fruit.x)
  assert.equal(mouse.x, 174)
  assert.notEqual(mouse.y, 171)
  assert.equal(blocked(s, mouse), null)
})

test('O olhar prioriza o alvo, a pausa congela a pose e a soltura termina com compressão', () => {
  const pose = new OrbeMotion()
  const s = { seed: 52, rhythm: { pulse: 74, breaths: 22 } }
  const body = { x: 160, y: 171, effort: 0 }
  const target = { x: 130, y: 171 }
  const pointer = { x: 190, y: 171 }
  pose.frame(s, body, 0.05, 0, target, pointer)
  assert.ok(pose.gaze.x < 0)
  const frozen = structuredClone(pose)
  pose.frame(s, body, 0, 0, null, pointer)
  assert.deepEqual(structuredClone(pose), frozen)
  body.held = true
  pose.frame(s, body, 0.05, 0)
  const height = pose.height
  assert.ok(height > 0 && pose.sy > pose.sx)
  body.held = false
  body.x += 20
  pose.frame(s, body, 0.05, 0)
  assert.ok(pose.height > 0 && pose.height < height)
  for (let i = 0; i < 6; i++) pose.frame(s, body, 0.05, 0)
  assert.equal(pose.height, 0)
  assert.ok(pose.sx > pose.sy)
  assert.deepEqual(pose.rotation, frozen.rotation)
  for (let i = 0; i < 20; i++) pose.frame(s, body, 0.05, 0)
  assert.ok(Math.abs(pose.sx - pose.sy) < 0.05)
})
