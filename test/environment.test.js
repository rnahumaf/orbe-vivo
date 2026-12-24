import test from 'node:test'
import assert from 'node:assert/strict'
import { create, object, sense, ecology } from '../src/world.js'
import { act, advance, interrupt } from '../src/body.js'
import { requestDecision } from '../src/mind.js'
import { exposure, regulate, shade, sky, terrain } from '../public/environment.js'
import { moisture } from '../public/soil.js'
import { visibleSize } from '../public/camera.js'
import { render, foreground } from '../public/pixels.js'
import { grassAt } from '../public/nature.js'
import { cell, dist, radius, tile } from '../public/land.js'
const noop = () => {}
const walk = { ato: 'caminho', direcao: 'L', metros: 'curta', forma: 'reta', acordar: 'nada' }
function empty() {
  const s = create(123)
  s.items = []
  s.fauna = []
  return s
}

test('O descanso é opcional e ganha destaque apenas abaixo de 80% com reserva e saúde suficientes', () => {
  const s = empty(),
    p = s.body
  Object.assign(p, { energy: 79.9, reserve: 40, health: 90 })
  const asks = () => requestDecision(s).body.questions.ato
  assert.match(asks().instructions, /Considere dormir/)
  assert.ok(asks().criteria.andar)
  for (const change of [{ energy: 80 }, { health: 89 }, { reserve: 39 }, { ill: true }]) {
    const before = { ...p }
    Object.assign(p, change)
    assert.doesNotMatch(asks().instructions, /Considere dormir/)
    Object.assign(p, before)
  }
  act(s, { ato: 'descansar', pausa: 'cheia', acordar: 'nada' }, noop)
  assert.equal(p.sleepUntil, 0)
  for (let i = 0; i < 270 && s.plan; i++) advance(s, 1, noop)
  assert.equal(p.energy, 100)
  assert.ok(p.reserve < 40)
  assert.equal(s.wake, 'Energia recuperada')
})
test('A sombra se desloca, resfria gradualmente o corpo e coincide com o sinal térmico', () => {
  const s = empty()
  s.clock = 43200
  s.weather = 'Nublado'
  const light = []
  for (let i = 0; i < 480; i++) {
    s.t = i
    const strength = shade(sky(s), s.body.x, s.body.y)
    if (strength === 0 || strength === 1) light[strength] = i
  }
  assert.equal(light.length, 2)
  assert.ok(Number.isFinite(light[0]))
  const sample = (i) => {
    s.t = light[i]
    s.body.temperature = 36.6
    regulate(s, 10)
    const obs = sense(s)
    assert.equal(obs.luz, i ? 'sombra' : 'sol')
    return [s.body.temperature, obs.visao.vizinhanca[4][1]]
  }
  const sun = sample(0),
    shadow = sample(1)
  assert.ok(sun[0] > 36.6 && shadow[0] < 36.6 && sun[1] > shadow[1])
  s.clock = 0
  assert.equal(exposure(sky(s), s.body), 'noite')
})
test('Escavar leva tempo, uma interrupção cancela a obra e a chuva deixa barro temporário', () => {
  const s = empty()
  Object.assign(s.body, { x: 164, y: 204 })
  const dig = { ato: 'cavar', direcao: 'L' }
  act(s, dig, noop)
  advance(s, 4, noop)
  assert.equal(Object.keys(s.soil).length, 0)
  interrupt(s, noop, 'Voz percebida')
  advance(s, 2, noop)
  assert.equal(Object.keys(s.soil).length, 0)
  act(s, dig, noop)
  advance(s, 6, noop)
  assert.equal(terrain(s, 173, 204), 'terra')
  const before = moisture(s, 173, 204)
  s.weather = 'Chuva'
  s.climateAt = 999
  advance(s, 1, noop)
  assert.equal(terrain(s, 173, 204), 'terra')
  advance(s, 20, noop)
  assert.ok(moisture(s, 173, 204) > before)
  assert.equal(terrain(s, 173, 204), 'terra')
  advance(s, 110, noop)
  assert.equal(terrain(s, 173, 204), 'barro')
  const soaked = moisture(s, 173, 204)
  s.weather = 'Céu aberto'
  advance(s, 5, noop)
  assert.ok(moisture(s, 173, 204) < soaked)
  assert.equal(terrain(s, 173, 204), 'barro')
  advance(s, 181, noop)
  assert.equal(terrain(s, 173, 204), 'terra')
  act(s, walk, noop)
  for (let i = 0; s.plan && i < 250; i++) advance(s, 0.1, noop)
  assert.equal(s.wake, 'Destino alcançado')
  assert.equal(terrain(s, 173, 204), 'caminho')
  assert.equal(terrain(s, 187, 204), 'grama')
  assert.ok(s.body.energy < 99)
})
test('Abertura de caminho não atravessa uma pedra nem segue um desvio involuntário', () => {
  const s = empty()
  object(s, 'pedra', 171, 171)
  act(s, walk, noop)
  for (let i = 0; s.plan && i < 220; i++) advance(s, 0.1, noop)
  assert.ok(s.feedback.desvio)
  assert.deepEqual(s.soil, {})
})
test('A bolsa guarda o material escolhido e a construção cria sombra com um único consumo', () => {
  const s = empty()
  const piece = object(s, 'material', 165, 172)
  piece.traits = {
    form: 'lona dobrada',
    material: 'fibra',
    portable: true,
    build: 'abrigo',
    strength: 34,
    grams: 210,
  }
  act(s, { ato: 'guardar', alvo: 'v' + piece.id }, noop)
  assert.equal(s.body.items[0].traits.grams, 210)
  assert.equal(sense(s).corpo.bolsa[0].construir, 'abrigo')
  act(s, { ato: 'construir', direcao: 'L', bolsa: 'primeiro' }, noop)
  assert.equal(s.body.items.length, 0)
  assert.equal(s.items[0].source, piece.id)
  assert.equal(s.roofs.length, 1)
  assert.equal(exposure(sky(s), s.body), 'sombra')
  assert.equal(sense(s).objetos[0].portatil, false)
})
test('A fauna e o piso ocultos não entram nas três camadas nem no texto do Jev', () => {
  const s = empty()
  object(s, 'pedra', 175, 171)
  for (const layer of ['terreno', 'objetos', 'termica']) {
    s.vision = layer
    const before = requestDecision(s).body.state
    s.fauna.push({ id: 1, x: 200, y: 171, family: 'ave' })
    s.soil[cell(200, 171)] = 'terra'
    assert.deepEqual(requestDecision(s).body.state, before)
    s.fauna[0].x = 144
    assert.equal(sense(s).fauna.length, 1)
    s.fauna = []
    s.soil = {}
  }
})
test('As espécies e idades afetam a paisagem. A fauna se move sem expandir o mundo', () => {
  const s = create(52)
  const group = (kind, field) => new Set(s.items.filter((o) => o.type === kind).map((o) => o[field]))
  for (const [kind, field] of [
    ['arvore', 'species'],
    ['arvore', 'initialAge'],
    ['pedra', 'size'],
    ['pedra', 'composition'],
    ['fruto', 'species'],
  ])
    assert.ok(group(kind, field).size > 1)
  const grasses = Array.from({ length: 24 }, (_, i) => grassAt(i * 24, 160, s.seed, 0))
  assert.equal(new Set(grasses.map((g) => g.species)).size, 3)
  assert.equal(new Set(grasses.map((g) => g.stage)).size, 3)
  const young = object(s, 'broto', 170, 213)
  young.type = 'arvore'
  young.stage = 0
  young.species = 1
  young.initialAge = 0
  const prior = radius(young)
  s.t = 1900
  ecology(s, noop)
  assert.ok(radius(young) > prior)
  const count = Object.keys(s.tiles).length,
    old = structuredClone(s.fauna)
  assert.equal(new Set(old.map((a) => a.family)).size, 5)
  for (let i = 0; i < 40; i++) advance(s, 0.1, noop)
  assert.ok(s.fauna.some((a, i) => dist(a, old[i]) > 1))
  assert.ok(s.fauna.every((a) => s.tiles[tile(a.x, a.y)]))
  assert.equal(Object.keys(s.tiles).length, count)
})
test('O zoom preserva a escala nos dois eixos e objetos à frente encobrem o corpo', () => {
  for (const [w, h] of [
    [742, 348],
    [320, 490],
    [1660, 360],
    [1660, 1000],
  ])
    for (const z of [0.45, 1, 3]) {
      const rect = visibleSize(w, h, z)
      assert.ok(Math.abs(w / rect.width - h / rect.height) < 1e-10)
    }
  const s = empty()
  const o = object(s, 'arvore', 164, 184)
  const front = foreground(s.items, s.body)
  assert.ok(front.data.some((c) => c))
  const user = render(s, 'global', 160, 144)
  const sensor = render(s, 'sensor', 160, 144)
  assert.notDeepEqual(user.data, sensor.data)
  const behind = render(s, 'global', 160, 144, s.body, 0, false)
  const pixel = (b, x, y) => b.data.slice((x + y * 160) * 4, (x + y * 160) * 4 + 4)
  assert.deepEqual(pixel(user, 84, 70), pixel(behind, 84, 70))
  o.y = 156
  assert.equal(foreground(s.items, s.body), null)
})
