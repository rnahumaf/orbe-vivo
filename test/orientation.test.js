import test from 'node:test'
import assert from 'node:assert/strict'
import { octant, viewpoint } from '../public/orientation.js'
import { Tracking } from '../public/tracking.js'

test('a orientação relativa cruza o norte e só troca de vista depois da margem de estabilidade', () => {
  const read = viewpoint()
  const turn = (alpha, beta = 80, rotation = 0) => read({ alpha, beta, gamma: 0 }, rotation)
  assert.equal(read({ alpha: null, beta: null, gamma: null }), undefined)
  assert.deepEqual(turn(5), { yaw: 0, pitch: 0 })
  assert.equal(turn(341).yaw, 0)
  assert.equal(turn(338).yaw, 1)
  assert.equal(turn(344).yaw, 1)
  assert.equal(turn(352).yaw, 0)
  assert.deepEqual(turn(50, 100), { yaw: 7, pitch: 1 })
  assert.deepEqual(turn(50, 80, 90), { yaw: 0, pitch: 0 })
  assert.deepEqual(turn(5, 60, 90), { yaw: 1, pitch: -1 })
  const flat = viewpoint()
  flat({ beta: 0, gamma: 0 })
  assert.equal(flat({ beta: 0, gamma: 23 }).yaw, 1)
  assert.equal(flat({ beta: 0, gamma: -23 }).yaw, 7)
})

test('a câmera muda o rumo aparente em oito passos sem mudar o deslocamento contínuo', () => {
  const read = viewpoint()
  for (let i = 0; i < 8; i++) {
    const { yaw } = read({ alpha: (360 - i * 45) % 360, beta: 90, gamma: 0 })
    assert.equal(yaw, i)
    assert.equal(octant(90 + yaw * 45), (2 + i) % 8)
  }
  const tracker = new Tracking()
  const body = { x: 4, y: 0, angle: 0 }, next = { t: 1, body: { ...body, x: 0 } }
  const s = { t: 0, body, sceneId: 1, player: 1, playback: { start: 0, end: 1000, next } }
  tracker.receive(s, 0)
  assert.equal(tracker.frame(0, s).heading, 0)
  const reverse = tracker.frame(250, s)
  assert.equal(reverse.body.x, 3)
  assert.equal(reverse.body.angle, 0)
  assert.equal(reverse.heading, Math.PI)
  assert.equal(tracker.frame(250, s).heading, Math.PI)
  tracker.receive({ ...s, player: 2 }, 250)
  assert.equal(tracker.frame(0, s).heading, 0)
})
