import test from 'node:test'
import assert from 'node:assert/strict'
import { dynamics } from '../src/dynamics.js'
import { SIDE, travel } from '../public/planet.js'
import { UNIT } from '../public/land.js'

const modes = ['baseline', 'chaos', 'gravity']
const world = () => ({ worldKey: 'amostra/dinamica/0' })

test('a trajetória independe da ordem de consulta, do orbe e do cache', () => {
  const root = world(), p = [-123.5, 456.25, 1.5]
  const original = dynamics(root, ...p)
  assert.deepEqual(original, {
    fault: 0.000143, basin: 0.79175, basalt: 0.260394, heat: 0.445903, anomaly: 0.759565,
  })
  const results = modes.map((mode) => dynamics({ root }, ...p, mode))
  assert.deepEqual(results[1], original)
  assert.notDeepEqual(results[0], original)
  assert.notDeepEqual(results[2], original)
  assert.deepEqual(root, world())
  root.worldKey = 'amostra/dinamica/1'
  assert.notDeepEqual(dynamics(root, ...p), original)
  root.worldKey = world().worldKey
  for (const [i, mode] of modes.entries()) {
    dynamics(root, 0, 0, 5, mode)
    assert.deepEqual(dynamics(root, ...p, mode), results[i])
    assert.deepEqual(dynamics(world(), ...p, mode), results[i])
  }
  assert.throws(() => dynamics(root, ...p, 'outro'), RangeError)
  assert.throws(() => dynamics(root, 0, 0, -1), RangeError)
})

test('a projeção mantém continuidade ao atravessar as quatro bordas das seis faces', () => {
  const s = world()
  for (let i = 0; i < 6; i++) for (const sign of [-1, 1]) {
    const center = i * 2 * SIDE, limit = sign * (SIDE / 2 - 0.001)
    for (const p of [{ x: center + limit, y: 31 }, { x: center + 19, y: limit }]) {
      const angle = p.y === 31 ? (sign > 0 ? 0 : Math.PI) : sign * Math.PI / 2
      const q = travel(p, angle, 0.003)
      assert.ok(Math.abs(p.x - q.x) > SIDE / 2)
      for (const mode of modes) {
        const a = dynamics(s, p.x, p.y, 1.5, mode), b = dynamics(s, q.x, q.y, 1.5, mode)
        for (const key of Object.keys(a)) assert.ok(Math.abs(a[key] - b[key]) < 0.001, key)
      }
    }
  }
})

test('campos normalizados variam mais em dezenas de metros do que entre vizinhos', () => {
  const s = world()
  for (const mode of modes) {
    const line = Array.from({ length: 1024 }, (_, i) => dynamics(s, i * UNIT, 0, 0, mode))
    for (const key of Object.keys(line[0])) {
      const values = line.map((point) => point[key])
      assert.ok(values.every((x) => x >= 0 && x <= 1))
      const delta = (d) => values.slice(d).reduce((sum, x, i) => sum + Math.abs(x - values[i]), 0) / (values.length - d)
      assert.ok(delta(40) > 0.07 && delta(40) > 3 * delta(1), key)
      assert.notEqual(values[0], dynamics(s, 0, 0, 5, mode)[key])
    }
  }
})
