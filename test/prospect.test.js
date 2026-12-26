import test from 'node:test'
import assert from 'node:assert/strict'
import { round, TILE } from '../public/land.js'
import { mineralV2, outcropV2, reading } from '../src/prospect.js'
import { column, stratum } from '../src/resources.js'

const planet = () => ({ worldKey: 'prospecção', seed: 91, geologyVersion: 2 })

test('a coluna em cache acompanha a versão do setor, o relevo e a chave privada', () => {
  const s = planet(), point = { x: -100, y: 312 }
  s.legacyGeology = { 3: [-2, -2] }
  const legacy = column(s, point)
  assert.deepEqual(legacy, {
    layer: 'Regolito', hard: false, porous: false, shallow: null, deep: 'substrato', temperature: 14.3, head: 0,
  })
  assert.deepEqual(reading(s, point.x, point.y), { fracture: 57, hydration: 68, heat: 3, anomaly: 6, grade: 5 })
  delete s.legacyGeology
  const current = column(s, point)
  assert.notDeepEqual(current, legacy)
  s.worldKey = 'outro mundo'
  assert.notDeepEqual(column(s, point), current)
  s.seed++
  assert.deepEqual(column(s, point), column({ ...s }, point))
})

test('a sonda e a coluna concordam sobre fraturas, calor e água livre a 1,5 m', () => {
  const s = planet(), layers = new Set()
  let springs = 0, hot = 0
  for (let i = 0; i < 1024; i++) {
    const x = -i * 88 - 4, y = 340
    const c = column(s, { x, y }), rock = stratum(s, x, y, 1.5)
    const deep = reading(s, x, y, 1.5)
    layers.add(c.layer)
    assert.ok(Object.values(rock).every((n) => n >= 0 && n <= 1))
    assert.ok(Object.values(deep).every((n) => Number.isInteger(n) && n >= 0 && n <= 100))
    assert.equal(c.porous, rock.fault > 0.82)
    assert.equal(c.temperature, round(13 + 42 * rock.heat))
    assert.equal(c.deep === 'agua', c.head > 0)
    if (c.head) {
      assert.ok(!c.hard && c.head <= 1.5 && deep.hydration >= 68 && deep.fracture >= 55)
      if (c.temperature > 40) hot++
    }
    if (c.shallow === 'agua') {
      assert.ok(c.head >= 1.1 && reading(s, x, y).hydration >= 62)
      springs++
    }
  }
  assert.equal(layers.size, 5)
  assert.ok(springs && hot)
})

test('a assinatura varia com a distância e favorece a busca sem garantir o achado', () => {
  const s = planet(), other = { ...s, player: 2, t: 9000 }, types = new Set()
  let near = 0, far = 0, high = 0, low = 0, rich = 0, poor = 0, hits = 0
  for (let i = -48; i < 0; i++) for (let j = 0; j < 48; j++) {
    const x = i * TILE + 48, y = j * TILE + 48
    const { grade } = reading(s, x, y)
    near += Math.abs(grade - reading(s, x + 8, y).grade)
    far += Math.abs(grade - reading(s, x + 1000, y).grade)
    const p = outcropV2(s, i, j)
    assert.deepEqual(p, outcropV2(other, i, j))
    if (grade > 65) high++
    if (grade < 30) low++
    if (!p) continue
    hits++
    if (grade > 65) rich++
    if (grade < 30) poor++
    assert.equal(Math.floor(p.x / TILE), i)
    assert.equal(Math.floor(p.y / TILE), j)
    const mineral = mineralV2(s, p)
    assert.deepEqual(mineral, mineralV2(other, p))
    types.add(mineral.composition)
    assert.ok(mineral.density > 0 && mineral.conductivity > 0 && mineral.thermal > 0 && mineral.strength > 0)
  }
  assert.ok(hits > 0.05 * 48 ** 2 && hits < 0.25 * 48 ** 2)
  assert.ok(near < far / 4)
  assert.ok(poor > 0 && rich < high && rich / high > 2 * poor / low)
  assert.deepEqual(types, new Set(['Magnetita · Fe₃O₄', 'Calcopirita · CuFeS₂', 'Pirita · FeS₂']))
})
