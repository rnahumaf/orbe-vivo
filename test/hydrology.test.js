import test from 'node:test'
import assert from 'node:assert/strict'
import { create, expand, restoreEnvironment, look, sense } from '../src/world.js'
import { advance, act } from '../src/body.js'
import { tread, updateGround } from '../src/hydrology.js'
import { cell, ground, stream, tile } from '../public/land.js'
import { moisture, terrain, indexAt, soilName } from '../public/soil.js'
import { render } from '../public/pixels.js'

const noop = () => {}
function field() {
  const s = create(123)
  s.items = []
  s.fauna = []
  s.climateAt = 1e6
  s.organicAt = 1e6
  return s
}
function flow(s, seconds) {
  for (let i = 0; i < seconds; i += 4) {
    s.clock += 4
    s.t += 4
    updateGround(s)
  }
}

test('O leito e a ponte são fixos. Fora deles não nasce trilha por coordenada nem por uma troca de tempo', () => {
  const s = field()
  for (const weather of ['Chuva', 'Céu aberto']) {
    s.weather = weather
    for (let x = 0; x < 480; x += 3)
      for (const y of [69, 172]) {
        assert.equal(terrain(s, x, y), 'grama')
      }
    assert.equal(terrain(s, 226, stream(226, s.seed)), 'ponte')
    assert.equal(terrain(s, 132, stream(132, s.seed)), 'rio')
    assert.equal(ground(226, 160, s.seed, s.level), 'grama')
  }
  assert.deepEqual(s.wear, {})
})

test('Rolagens reais compactam aos poucos e o abandono permite a recuperação', () => {
  const s = field()
  Object.assign(s.body, { x: 152, y: 172 })
  const walk = (d) => {
    act(
      s,
      { ato: 'andar', direcao: d, metros: 'curta', marcha: 'rapida', forma: 'reta', acordar: 'nada' },
      noop,
    )
    for (let i = 0; s.plan && i < 120; i++) advance(s, 0.1, noop)
    assert.equal(s.wake, 'Destino alcançado')
  }
  walk('L')
  assert.equal(terrain(s, 164, 172), 'grama')
  const one = s.wear[cell(164, 172)]
  assert.ok(one > 0 && one < 500)
  for (const d of ['O', 'L', 'O', 'L', 'O']) walk(d)
  assert.equal(terrain(s, 164, 172), 'trilha')
  assert.equal(terrain(s, 164, 196), 'grama')
  assert.equal(s.known[cell(164, 172)].soil, 'trilha')
  advance(s, 36000, noop)
  assert.equal(terrain(s, 164, 172), 'grama')
  assert.equal(s.wear[cell(164, 172)], undefined)
})

test('Saltos, suspensão e imobilidade não abrem trilha. O rio e a ponte não são pisoteados', () => {
  const s = field()
  advance(s, 12, noop)
  act(s, { ato: 'pular', direcao: 'L', metros: 'curta', forma: 'reta', acordar: 'nada' }, noop)
  for (let i = 0; s.plan && i < 60; i++) advance(s, 0.1, noop)
  assert.ok(s.distance > 0)
  s.body.held = true
  tread(s, { x: 164, y: 192 }, { x: 320, y: 224 })
  s.body.held = false
  for (const x of [200, 226]) {
    const y = stream(x, s.seed)
    tread(s, { x, y: y - 8 }, { x, y: y + 8 })
  }
  assert.deepEqual(s.wear, {})
})

test('Com a mesma umidade, sol e composição alteram a velocidade da secagem', () => {
  const s = field(),
    shadow = field()
  s.clock = shadow.clock = 43200
  const samples = {}
  for (let x = 4; x <= 420; x += 8) {
    const y = 204
    const type = soilName(s, x, y)
    samples[type] ??= { x, y }
    for (const field of [s, shadow]) field.moisture[tile(x, y)][indexAt(x, y)] = 8000
  }
  assert.equal(Object.keys(samples).length, 3)
  shadow.items.push({ type: 'arvore', x: 164, y: 204, stage: 2 })
  flow(s, 120)
  flow(shadow, 120)
  const sample = ({ x, y }) => moisture(s, x, y)
  assert.ok(sample(samples.arenoso) < sample(samples.argiloso))
  assert.ok(moisture(s, 164, 204) < moisture(shadow, 164, 204))
  assert.ok(moisture(shadow, 164, 204) < 0.8)
})

test('Enxurradas erodem trechos localizados sem pisoteio, respeitam os abrigos e a direção do escoamento', () => {
  const s = field()
  s.roofs = [{ x: 164, y: 204 }]
  s.weather = 'Chuva'
  const dry = moisture(s, 164, 204)
  flow(s, 60)
  assert.ok(moisture(s, 164, 204) < dry)
  assert.ok(moisture(s, 212, 204) > moisture(s, 164, 204))
  assert.ok(Object.values(s.wear).every((v) => v < 500))
  flow(s, 620)
  const exposed = Object.values(s.wear).filter((v) => v >= 500).length
  assert.ok(exposed > 0 && exposed < Object.keys(s.tiles).length * 144 * 0.05)
  assert.deepEqual(s.soil, {})
})

test('Água e trilhas sobrevivem à retomada e à expansão sem vazamento nas camadas sensoriais', () => {
  const s = field()
  s.weather = 'Chuva'
  flow(s, 120)
  const key = cell(164, 172)
  s.wear[key] = 905
  s.soil[cell(204, 180)] = 'terra'
  const copy = JSON.parse(JSON.stringify(s))
  restoreEnvironment(copy)
  assert.deepEqual(copy.moisture, s.moisture)
  assert.deepEqual(copy.wear, s.wear)
  flow(s, 8)
  flow(copy, 8)
  assert.deepEqual(copy.moisture, s.moisture)
  assert.deepEqual(copy.wear, s.wear)
  const water = moisture(s, 164, 172)
  Object.assign(s.body, { x: -41, y: 190 })
  expand(s)
  assert.equal(moisture(s, 164, 172), water)
  assert.ok(s.moisture['-1,1'].length === 144)
  assert.ok(moisture(s, -44, 188) > 0.5)
  const images = () => ['terreno', 'objetos', 'termica'].map((layer) => render(s, layer, 160, 144).data)
  look(s)
  const before = sense(s),
    pixels = images()
  s.moisture['1,1'].fill(0)
  s.wear[key] = 0
  assert.deepEqual(sense(s), before)
  assert.deepEqual(images(), pixels)
  assert.ok(before.tato.some((t) => t.includes('umidade')))
})

test('Migração preserva a escavação original e absorve o prazo antigo uma única vez', () => {
  const s = field()
  delete s.moisture
  delete s.waterAt
  delete s.wear
  s.t = 650
  s.dryAt = 750
  s.soil[cell(173, 204)] = 'terra'
  restoreEnvironment(s)
  assert.equal(s.soil[cell(173, 204)], 'terra')
  assert.equal(s.waterAt, s.t)
  assert.equal(s.dryAt, undefined)
  assert.ok(moisture(s, 173, 204) > 0.4 && moisture(s, 173, 204) < 0.66)
  const old = moisture(s, 173, 204)
  restoreEnvironment(s)
  assert.equal(moisture(s, 173, 204), old)
})
