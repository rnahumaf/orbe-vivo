import test from 'node:test'
import assert from 'node:assert/strict'
import { attach, newOrb } from '../src/crew.js'
import { balance, land, shape, stack, strike, supporting } from '../src/balance.js'
import { reactions } from '../src/support-polygon.js'
import { fit } from '../src/rigging.js'
import { settleObjects } from '../src/motion.js'
import { encosta } from '../src/demonstracao.js'
import { tile, UNIT } from '../public/land.js'
import { indexAt } from '../public/soil.js'

const noop = () => {}
const circuit = (id, x) => ({ type: 'circuito', id, x, y: 176 })
const plate = (id) => ({ type: 'chapa', id, kg: 1.4, pinca: 1 })
function ground(...items) {
  const s = attach({ ...newOrb(1, 114, 176), items, seed: 1, team: [], tiles: { [tile(120, 176)]: true } })
  s.body.items.push(plate(3))
  return s
}

test('duas áreas de contato sustentam a chapa que uma só não suporta', () => {
  const a = circuit(1, 120), b = circuit(2, 125)
  const s = ground(b, a), part = s.body.items[0]
  const events = []
  stack(s, part, a, 1, (type, data) => events.push({ type, ...data }))
  assert.equal(part.x, 122.5)
  assert.equal(part.z, shape(a).height)
  assert.equal(events[0].torque, 9.81 * part.kg * 8.5 / UNIT)
  assert.deepEqual(part.supports, [1, 2])
  assert.ok(supporting(s, b))
  assert.ok(part.kg * 9.81 > shape(a).resistance)
  balance(s, noop)
  assert.equal(part.support, 1)
  const restored = attach(JSON.parse(JSON.stringify(s)))
  restored.items.reverse()
  for (const world of [s, restored]) {
    balance(world, noop)
    const upper = world.items.find((o) => o.id === 3)
    assert.deepEqual(upper.supports, [1, 2])
    world.items = world.items.filter((o) => o.id !== 2)
    const falls = []
    for (let i = 0; i < 2; i++) balance(world, (type, data) => falls.push({ type, ...data }))
    assert.equal(upper.support, undefined)
    assert.equal(upper.supports, undefined)
    assert.equal(falls.length, 1)
    assert.equal(falls[0].motivo, 'tombamento')
    assert.ok(upper.vx > 0)
  }
  assert.deepEqual(restored.items.reverse(), s.items)
})

test('o vão respeita o nível das faces e uma base móvel deixa de transmitir carga', () => {
  const a = circuit(1, 120), b = { ...circuit(2, 125), z: -0.3 }
  const s = ground(a, b), part = s.body.items[0]
  stack(s, part, a, 1, noop)
  assert.ok(part.x < 122)
  assert.equal(part.supports, undefined)
  a.x += 7
  balance(s, noop)
  assert.equal(part.support, undefined)
  assert.equal(part.vz, 0)
})

test('reações em três contatos conservam o peso e os momentos nos dois eixos', () => {
  const contacts = [[-2, -1], [2, -1], [0, 2]].map(([x, y]) =>
    ({ left: x - 0.2, right: x + 0.2, bottom: y - 0.2, top: y + 0.2, area: 0.16 }))
  const center = { x: 0.6, y: 0.25 }
  const shares = reactions(contacts, center)
  assert.ok(shares.every((q) => q.fraction > 0))
  for (const [key, expected] of [['fraction', 1], ['mx', center.x], ['my', center.y]])
    assert.ok(Math.abs(shares.reduce((n, q) => n + q[key], 0) - expected) < 1e-10)
  assert.equal(reactions(contacts, { x: 1.8, y: 1.8 }), undefined)
})

test('a base recebe a soma das cargas e a falha alcança o andar superior no mesmo passo', () => {
  const a = circuit(1, 120)
  const level = shape(a).height
  const left = { type: 'pilha', id: 2, x: 119.2, y: 176, z: level, support: 1, kg: 0.4 }
  const right = { ...left, id: 4, x: 120.8 }
  const cap = { ...left, id: 5, z: level + shape(left).height, support: 2, kg: 0.1 }
  const s = ground(right, cap, a, left)
  balance(s, noop)
  assert.deepEqual([left.support, right.support, cap.support], [1, 1, 2])
  right.kg = 0.6
  const fallen = []
  balance(s, (type, data) => fallen.push(data.objeto))
  assert.deepEqual(fallen, [2, 4, 5])
  assert.ok([left, right, cap].every((o) => o.vz === 0 && !o.support))
})

test('o segundo orbe não sobrepõe a própria carga nem arrasta um apoio pela junta', () => {
  const a = circuit(1, 120), b = circuit(2, 125), hook = circuit(5, 131)
  hook.links = [2]
  b.links = [5]
  const s = ground(a, b, hook)
  const guest = attach(s, newOrb(2, 126, 166))
  s.team.push(guest)
  guest.body.items.push(plate(4))
  stack(s, s.body.items[0], a, 1, noop)
  assert.match(stack(guest, guest.body.items[0], a, 1, noop), /indisponível/)
  assert.equal(guest.body.items[0].id, 4)
  assert.match(fit(guest, { ato: 'engatar', alvo: 'v5' }, s.items), /preso/)
  assert.ok(s.items.every((o) => !o.tow))
  assert.equal(guest.body.tow, undefined)
})

test('na encosta, o sensor resiste ao vento normal e cai sob a rajada', () => {
  const s = encosta()
  const [, , sensor, base] = s.items
  s.items.splice(s.items.indexOf(sensor), 1)
  s.body.items.push({ ...sensor, pinca: 1 })
  const part = s.body.items[0]
  stack(s, part, base, 0, noop)
  settleObjects(s, 0.05, noop)
  assert.equal(part.support, base.id)
  s.weather = 'Tempestade de areia'
  settleObjects(s, 0.05, noop)
  assert.equal(part.support, undefined)
  assert.ok(part.vz < 0)
})

test('a peça passa acima de um obstáculo e perde velocidade ao tocar sua face superior', () => {
  const a = circuit(1, 120), z = shape(a).height
  const part = { ...plate(4), x: 117, y: 176, z: z + 1, vx: 9, vy: 0, vz: -10 }
  const s = ground(a, part)
  const next = { x: 117.5, y: 176 }
  assert.equal(strike(s, part, next), false)
  part.z = z - 0.2
  assert.equal(strike(s, part, next), true)
  Object.assign(part, { x: 120, z: z - 0.02 })
  assert.equal(land(s, part, z + 0.1, noop), false)
  assert.ok(part.z > z && part.vx > 0 && part.vx < 9)
  const previousZ = part.z
  Object.assign(part, { z: z - 0.1, vz: -6 })
  assert.equal(land(s, part, previousZ, noop), true)
  assert.equal(part.z, z)
  assert.equal(part.support, a.id)
  assert.equal(part.vz, undefined)
})

test('a queda em passos de 50 ms encontra os dois apoios antes de atingir o chão', () => {
  const a = circuit(1, 120), b = circuit(2, 125)
  const part = { ...plate(4), x: 122.5, y: 176, z: 4, vx: 0, vy: 0, vz: 0 }
  const s = ground(b, part, a)
  const events = []
  for (let i = 0; i < 12; i++) settleObjects(s, 0.05, (type) => events.push(type))
  assert.deepEqual(events, ['apoio'])
  assert.equal(part.z, shape(a).height)
  assert.deepEqual(part.supports, [1, 2])
})

test('a mesma rajada vence o atrito sobre uma base molhada', () => {
  const a = circuit(1, 120)
  const part = { ...circuit(4, 120), z: shape(a).height, support: 1 }
  const s = ground(a, part)
  s.weather = 'Vento forte'
  balance(s, noop)
  assert.equal(part.support, 1)
  s.moisture = { [tile(a.x, a.y)]: { [indexAt(a.x, a.y)]: 10000 } }
  const causes = []
  balance(s, (type, data) => causes.push(data.motivo))
  assert.deepEqual(causes, ['deslizamento'])
})
