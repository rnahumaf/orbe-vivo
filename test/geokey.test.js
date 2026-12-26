import assert from 'node:assert/strict'
import test from 'node:test'
import { geoDraw } from '../src/geokey.js'

test('a geologia se repete após reinício, sem gravar o cache no mundo', () => {
  const s = { worldKey: 'ab'.repeat(32), seed: 12 }
  const saved = JSON.stringify(s)
  const lanes = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, Number.MAX_SAFE_INTEGER]
  const sample = (world, lane) => geoDraw(world, 'falha', -23, Number.MAX_SAFE_INTEGER, -15, lane)
  const values = lanes.map((lane) => sample(s, lane))
  assert.ok(values.every((n) => n >= 0 && n < 1))
  assert.equal(new Set(values).size, lanes.length)
  assert.equal(JSON.stringify(s), saved)
  const restored = JSON.parse(saved)
  assert.deepEqual(lanes.toReversed().map((lane) => sample(restored, lane)), values.toReversed())
})

test('orbes compartilham o mundo e cada chave, domínio e posição têm seu sorteio', () => {
  const root = { worldKey: 'amostra/1', seed: 12 }
  const other = { worldKey: 'amostra/2', seed: 12 }
  const first = geoDraw(root, 'veio')
  assert.equal(geoDraw({ root }, 'veio', 0, 0, 0, 0), first)
  const second = geoDraw(other, 'veio')
  assert.equal(new Set([
    first, second, geoDraw(root, 'rocha'), geoDraw(root, 'veio', -1),
    geoDraw(root, 'veio', 0, -1), geoDraw(root, 'veio', 0, 0, -1),
    geoDraw(root, 'veio', 2 ** 32),
  ]).size, 7)
  root.worldKey = other.worldKey
  assert.equal(geoDraw(root, 'veio'), second)
})

test('a geologia exige chave privada, domínio e índices inteiros seguros', () => {
  const s = { worldKey: 'amostra/3' }
  assert.throws(() => geoDraw({ seed: 3 }, 'falha'), TypeError)
  assert.throws(() => geoDraw(s, ''), TypeError)
  assert.throws(() => geoDraw(s, 'falha', 2 ** 53), RangeError)
  assert.throws(() => geoDraw(s, 'falha', 0, NaN), RangeError)
  assert.throws(() => geoDraw(s, 'falha', 0, 0, 0.5), RangeError)
  assert.throws(() => geoDraw(s, 'falha', 0, 0, 0, Infinity), RangeError)
})
