import test from 'node:test'
import assert from 'node:assert/strict'
import { Expedition } from '../nival3d/expedition.js'
import { Drive } from '../nival3d/motion.js'
import { Passage, body } from '../nival3d/navigation.js'
import { Subsoil, surface, entrance, chamber, boreStep, stoneAt, bounds } from '../nival3d/subsoil.js'
import { Sections, sectionCount } from '../nival3d/sections.js'

const rocks = [
  { x: 3.54, z: -3.42, radius: 0.83, top: 0.99 },
  { x: 3.99, z: -3.05, radius: 0.62, top: 0.86 },
  { x: 5.25, z: -6.85, radius: 0.92, top: 2.43 },
]
const point = (g, x, z, y = surface(x, z)) => ({ x, z, y: g.support(x, z, y) })
const cuts = Array.from({ length: 21 }, (_, i) => boreStep(i))
function route(nav, a, b) {
  const search = nav.find(a, b)
  let step
  do {
    step = search.next()
  } while (!step.done)
  return step.value
}

test('a roda vence o degrau da plataforma e recusa a beira do penhasco, a água e o cânion', () => {
  const g = new Subsoil(),
    nav = new Passage(g, rocks)
  const start = point(g, 5.6, -3.2)
  const after = nav.trace(start, 6.6, -3.2)
  assert.ok(after.y - start.y > 0.08 && after.y - start.y < body.step)
  assert.equal(nav.trace(point(g, 9, -3), 9, -1), null)
  assert.equal(nav.trace(point(g, 0, 0), -3, 0), null)
  const crystal = point(g, 3.8, -6.4),
    gate = point(g, entrance.x, entrance.z)
  assert.equal(nav.trace(crystal, gate.x, gate.z), null)
  const path = route(nav, crystal, gate)
  // O cruzamento pode cair no meio de um segmento reto entre duas curvas.
  const i = path.findIndex(p => p.x >= 7.15)
  assert.ok(i > 0)
  const a = path[i - 1],
    b = path[i]
  const crossing = a.z + ((b.z - a.z) * (7.15 - a.x)) / (b.x - a.x)
  assert.ok(crossing > -3.87 + body.radius && crossing < -2.04 - body.radius)
  assert.ok(path.every(p => p.y > 0))
  const block = stoneAt(9.13, -6.04, 1.55, 0.8)
  assert.ok(block.size * block.stretch < body.step)
  assert.equal(stoneAt(3.54, -3.42, 0.83, 0.67).size, 0.83)
})

test('um bloco novo invalida a rota em curso e o motor refaz o desvio', () => {
  const g = new Subsoil(),
    nav = new Passage(g)
  const a = point(g, 0, 0),
    b = point(g, 3.8, -6.4)
  const stone = { x: 1.8, z: -3, radius: 0.48, top: 1.4 }
  const drive = new Drive(nav, a, 2.6)
  drive.navigate(b)
  for (let i = 0; i < 500 && drive.distance < 0.56; i++) drive.advance(1 / 60)
  assert.ok(drive.distance >= 0.56)
  assert.ok(nav.trace(drive.position, b.x, b.z))
  nav.setRocks([stone])
  assert.equal(nav.trace(drive.position, b.x, b.z), null)
  for (let i = 0; i < 1700 && drive.state !== 'arrived'; i++) {
    drive.advance(1 / 60)
    const p = drive.position
    assert.ok(Math.hypot(p.x - stone.x, p.z - stone.z) >= body.radius + stone.radius)
  }
  assert.equal(drive.state, 'arrived')
  assert.deepEqual(drive.position, b)
})

test('uma passagem fechada interrompe o movimento e uma mudança durante a busca invalida o resultado', () => {
  const g = new Subsoil(),
    nav = new Passage(g, rocks)
  const a = point(g, 3.8, -6.4),
    b = point(g, 9, -6)
  const search = nav.find(a, b)
  assert.equal(search.next().done, false)
  g.cut(boreStep(0))
  assert.deepEqual(search.next(), { done: true, value: null })
  nav.setRocks([...rocks, { x: 5, z: -4.4, radius: 0.36, top: 1 }])
  const drive = new Drive(nav, a)
  drive.navigate(b)
  for (let i = 0; i < 500 && drive.state === 'planning'; i++) drive.advance(1 / 60)
  assert.equal(drive.state, 'blocked')
  assert.deepEqual(drive.position, a)
  nav.setRocks(rocks)
  drive.advance(1 / 60)
  assert.notEqual(drive.state, 'blocked')
})

test('a galeria preserva os dois pisos, o teto, o pilar e a rocha acima da caverna', () => {
  const g = new Subsoil(),
    nav = new Passage(g)
  const entry = point(g, 9, -6),
    cave = point(g, chamber.x, chamber.z, -1.55)
  const ridge = point(g, 17, -6)
  assert.equal(route(nav, entry, cave), null)
  assert.ok(g.air(14.2, -1, -6) < 0)
  for (const edit of cuts) {
    const dirty = g.cut(edit)
    assert.ok(dirty.size > 0 && dirty.size <= 4)
  }
  assert.ok(g.air(14.2, -1, -6) > 0 && g.air(14.2, 0.4, -6) < 0)
  assert.ok(g.air(19.14, -0.8, -6.08) < 0)
  assert.ok(g.air(21.2, -0.8, -6) > 0)
  assert.equal(point(g, 17, -6).y, ridge.y)
  const floor = point(g, 17, -6, -1.7)
  assert.ok(ridge.y - floor.y > 7)
  assert.equal(g.covered(17, floor.y + 0.66, -6), true)
  assert.equal(g.covered(17, ridge.y + 0.66, -6), false)
  assert.equal(g.covered(10, 0.82, -6), false)
  assert.equal(g.covered(12, 0.06, -6), true)
  assert.equal(nav.trace(floor, cave.x, cave.z), null)
  nav.setRocks([{ ...ridge, radius: 1.8, top: ridge.y + 2, bottom: ridge.y - 1 }])
  assert.ok(route(nav, floor, cave))
  assert.ok(route(nav, cave, entry))
  assert.equal(g.cut(cuts[8]).size, 0)
  const restored = new Subsoil([...cuts].reverse())
  assert.deepEqual(restored.field, g.field)
  assert.throws(() => g.cut({ x: 0, y: -7, z: -6 }), RangeError)
})

test('uma escavação transversal independente da rampa mantém a superfície e respeita a altura do casco', () => {
  const g = new Subsoil()
  const x = 12,
    z = -10,
    y = -2.5
  const before = point(g, x, z)
  assert.ok(g.air(x, y + 0.6, z) < 0)
  for (let i = -2; i <= 2; i++) g.cut({ x, y, z: z + i * 0.4, heading: 0 })
  assert.ok(g.air(x, y + 0.6, z) > 0)
  assert.equal(point(g, x, z).y, before.y)
  assert.ok(Number.isNaN(g.support(x, z, y, 2.2)))
  assert.ok(new Passage(g).trace(point(g, x, z, y), x, z + 0.7))
})

test('a expedição escava ao alcance do orbe e reutiliza cada corte depois de interromper e retomar', async () => {
  const saved = new Map()
  for (const mode of ['interrupt', 'resume', 'revisit']) {
    const ground = new Subsoil(saved.values())
    const start = saved.size
    const soil = {
      ground,
      has: edit => saved.has(edit.x),
      async dig(edit) {
        assert.equal(saved.has(edit.x), false)
        const p = trip.drive.position
        assert.ok(Math.hypot(edit.x - p.x, edit.z - p.z) < 0.05)
        saved.set(edit.x, edit)
        return ground.cut(edit)
      },
    }
    const trip = new Expedition(soil, rocks)
    let surveyed = false
    for (let i = 0; i < 12000 && trip.phase !== 'home'; i++) {
      const dt = mode === 'resume' ? 1 / 60 : [1 / 24, 1 / 120, 1 / 50, 1 / 90, 0.23, 1 / 30][i % 6]
      const prev = trip.drive.position
      trip.advance(dt)
      if (trip.phase === 'saving') await trip.pending
      if (trip.error) throw trip.error
      assert.notEqual(trip.drive.state, 'blocked')
      const p = trip.drive.position
      assert.ok(Math.hypot(prev.x - p.x, prev.y - p.y, prev.z - p.z) < 0.1)
      assert.ok(ground.air(p.x, p.y + body.height, p.z) > 0)
      if (trip.phase === 'sample') trip.explore()
      if (trip.phase === 'survey') surveyed = true
      if (mode === 'interrupt' && saved.size === 8) break
    }
    if (mode === 'interrupt') {
      assert.equal(saved.size, 8)
      assert.equal(surveyed, false)
      continue
    }
    assert.equal(surveyed, true)
    assert.equal(trip.phase, 'home')
    assert.deepEqual(trip.drive.position, trip.origin)
    assert.equal(saved.size - start, mode === 'resume' ? 13 : 0)
  }
})

test('reconstruir só as regiões modificadas produz a mesma superfície sem fendas entre setores', () => {
  const g = new Subsoil(),
    sections = new Sections(g)
  const tiles = Array.from({ length: sectionCount }, (_, i) => sections.build(i))
  for (const edit of cuts) {
    for (const id of g.cut(edit)) tiles[id] = sections.build(id)
  }
  const vertices = new Map(),
    edges = new Map()
  for (const [id, mesh] of tiles.entries()) {
    assert.deepEqual(mesh, sections.build(id))
    const { positions: p, normals: n, indices: t } = mesh
    const local = []
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2]
      const key = [x, y, z].join(',')
      if (!vertices.has(key)) {
        vertices.set(key, { id: vertices.size, normal: [n[i], n[i + 1], n[i + 2]], x, z })
      }
      const vertex = vertices.get(key)
      if (vertex.normal.some((v, k) => v !== n[i + k])) assert.fail('Normais divergentes entre regiões')
      local.push(vertex)
    }
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i] * 3,
        b = t[i + 1] * 3,
        c = t[i + 2] * 3
      const x = p[b] - p[a],
        y = p[b + 1] - p[a + 1],
        z = p[b + 2] - p[a + 2]
      const u = p[c] - p[a],
        v = p[c + 1] - p[a + 1],
        w = p[c + 2] - p[a + 2]
      const dot =
        (n[a] + n[b] + n[c]) * (y * w - z * v) +
        (n[a + 1] + n[b + 1] + n[c + 1]) * (z * u - x * w) +
        (n[a + 2] + n[b + 2] + n[c + 2]) * (x * v - y * u)
      assert.ok(dot > 0)
      for (let j = 0; j < 3; j++) {
        const from = local[t[i + j]],
          to = local[t[i + ((j + 1) % 3)]]
        if (from.x === to.x && (from.x === bounds.left || from.x === bounds.right)) continue
        if (from.z === to.z && (from.z === bounds.back || from.z === bounds.front)) continue
        const key = from.id * 1e6 + to.id
        const opposite = to.id * 1e6 + from.id
        if (!edges.delete(opposite)) {
          assert.ok(!edges.has(key))
          edges.set(key, true)
        }
      }
    }
  }
  assert.equal(edges.size, 0)
})
