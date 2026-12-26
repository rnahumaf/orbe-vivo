import test from 'node:test'
import assert from 'node:assert/strict'
import { create, expand, object, restoreEnvironment, look, sense } from '../src/world.js'
import { advance, act } from '../src/body.js'
import { molhar, tread, updateGround } from '../src/hydrology.js'
import { cell, tile } from '../public/land.js'
import { moisture, terrain, indexAt, soloBase } from '../public/soil.js'
import { render } from '../public/pixels.js'

const noop = () => {}
function field() {
  const s = create(123)
  s.items = []
  s.seen = {}
  s.climateAt = 1e6
  return s
}
function flow(s, seconds) {
  for (let i = 0; i < seconds; i += 4) {
    s.clock += 4
    s.t += 4
    updateGround(s)
  }
}

test('O solo começa estéril e com menos de 7% de umidade, inclusive nas regiões negativas', () => {
  const s = field()
  const tipos = new Set()
  for (let x = -96; x < 384; x += 4)
    for (let y = -96; y < 384; y += 4) {
      tipos.add(terrain(s, x, y))
      assert.ok(moisture(s, x, y) > 0 && moisture(s, x, y) < 0.07)
      assert.ok(indexAt(x, y) >= 0 && indexAt(x, y) < 144)
    }
  assert.deepEqual(tipos, new Set(['areia', 'crosta', 'cascalho']))
  assert.deepEqual(s.wear, {})
})

test('Passagens repetidas das esteiras abrem uma trilha que o tempo apaga', () => {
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
  assert.equal(terrain(s, 164, 172), 'areia')
  const one = s.wear[cell(164, 172)]
  assert.ok(one > 0 && one < 500)
  for (const d of ['O', 'L', 'O', 'L', 'O']) walk(d)
  assert.equal(terrain(s, 164, 172), 'trilha')
  assert.equal(terrain(s, 164, 196), 'areia')
  assert.equal(s.known[cell(164, 172)].soil, 'trilha')
  advance(s, 36000, noop)
  assert.equal(terrain(s, 164, 172), 'areia')
  assert.equal(s.wear[cell(164, 172)], undefined)
})

test('Repouso sem sol, abrigo e imobilidade não abrem trilha. Escavações e canteiros têm prioridade', () => {
  const s = field()
  advance(s, 12, noop)
  const de = { x: 160, y: 171 }, para = { x: 176, y: 171 }
  s.body.desligado = true
  tread(s, de, para)
  s.body.desligado = false
  s.body.inside = { id: 1 }
  tread(s, de, para)
  s.body.inside = null
  s.soil[cell(160, 171)] = 'terra'
  s.soil[cell(168, 171)] = 'canteiro'
  tread(s, de, para)
  assert.deepEqual(s.wear, {})
})

test('A textura altera a evaporação e uma estufa retém a água dos canteiros ao alcance', () => {
  const s = field(),
    comEstufa = field()
  const amostras = {}
  object(comEstufa, 'estufa', 150, 204)
  for (const mundo of [s, comEstufa]) {
    mundo.clock = 0
    for (let x = 4; x < 384; x += 8) {
      const y = 204
      if (x === 164 || x === 212) mundo.soil[cell(x, y)] = 'canteiro'
      else amostras[soloBase(mundo.seed, x, y)] ??= x
      mundo.moisture[tile(x, y)][indexAt(x, y)] = 8000
    }
    flow(mundo, 120)
  }
  assert.equal(Object.keys(amostras).length, 3)
  assert.ok(moisture(s, amostras.areia, 204) < moisture(s, amostras.crosta, 204))
  assert.ok(moisture(s, 164, 204) < moisture(comEstufa, 164, 204))
  assert.ok(moisture(comEstufa, 164, 204) < 0.8)
  assert.equal(moisture(s, 212, 204), moisture(comEstufa, 212, 204))
})

test('A tempestade de água umedece o solo e a de areia apaga marcas, sem criar um canteiro', () => {
  const s = field()
  const chave = cell(164, 204)
  s.wear[chave] = 700
  s.weather = 'Tempestade de água'
  flow(s, 60)
  const molhado = moisture(s, 164, 204)
  assert.ok(molhado > 0.15 && molhado < 0.3)
  assert.equal(terrain(s, 164, 204), 'trilha')
  s.weather = 'Tempestade de areia'
  flow(s, 180)
  assert.ok(moisture(s, 164, 204) < molhado)
  assert.equal(s.wear[chave], undefined)
  assert.deepEqual(s.soil, {})
})

test('Água e trilhas sobrevivem à retomada e à expansão sem vazamento nas camadas sensoriais', () => {
  const s = field()
  s.weather = 'Tempestade de água'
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
  Object.assign(s.body, { x: -131, y: 190 })
  assert.ok(expand(s).includes('-2,1'))
  assert.equal(moisture(s, 164, 172), water)
  assert.equal(s.moisture['-2,1'].length, 144)
  assert.ok(moisture(s, -131, 188) < 0.07)
  const images = () => ['terreno', 'objetos', 'termica'].map((layer) => render(s, layer, 160, 144).data)
  look(s)
  const before = sense(s),
    pixels = images()
  s.moisture['1,1'].fill(0)
  s.wear[key] = 0
  assert.deepEqual(sense(s), before)
  assert.deepEqual(images(), pixels)
  assert.ok(before.tato.some((t) => t.includes('Umidade')))
})

test('Uma dose de água afeta só a célula escolhida, respeita a saturação e persiste após retomada', () => {
  const s = field()
  const p = { x: -1, y: -1 }, vizinha = moisture(s, 0, -1)
  molhar(s, p, 0.5)
  assert.ok(moisture(s, -8, -8) > 0.5)
  molhar(s, p, 1)
  restoreEnvironment(s)
  assert.equal(moisture(s, -1, -1), 1)
  assert.equal(moisture(s, 0, -1), vizinha)
  molhar(s, p, -2)
  assert.equal(moisture(s, -1, -1), 0)
})
