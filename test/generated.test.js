import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { TILE } from '../public/land.js'
import { blueprint, candidate, compile, designRequest } from '../src/blueprint.js'
import { attach, newOrb } from '../src/crew.js'
import { Generator } from '../src/generator.js'
import { install, instrument, outer, solve } from '../src/machines.js'
import { connectRegions, storeRegions } from '../src/regions.js'
import { draw, geology } from '../src/resources.js'
import { create, expand, restoreEnvironment } from '../src/world.js'

const sample = { seed: 342, worldKey: 'amostra/342' }
const sites = [{ x: 20, y: 30 }, { x: 44, y: 30 }, { x: 68, y: 30 }, { x: 20, y: 58 }]
const wind = { seed: 342, x: 0, y: 0, vento: 83 }

test('a oficina mantém as juntas originais e a dinâmica de uma instalação salva na versão 1', () => {
  const design = blueprint(sample, 4, 1)
  assert.equal(design.version, 1)
  assert.deepEqual(design.nodes.map((n) => n.axis), ['giro', 'vertical', 'horizontal'])
  const s = { ...sample, t: 0, serial: 0, items: [] }
  const parts = install(s, design, sites.slice(0, 3))
  assert.ok(parts.every((o) => !('damping' in o.mechanical) && !('stroke' in o.mechanical)))
  const restored = JSON.parse(JSON.stringify(s))
  for (const o of restored.items) {
    o.mechanical.damping = 0
    if (o.geometry.axis !== 'giro') o.mechanical.stroke = o.geometry.axis === 'vertical' ? 0.65 : 0.36
  }
  for (let i = 0; i < 100; i++) {
    solve(s, parts, 0.05, wind, [])
    solve(restored, restored.items, 0.05, wind, [])
    assert.deepEqual(parts.map(instrument), restored.items.map(instrument))
  }
  assert.ok(parts[0].mechanical.work > 0)
})

test('a geologia varia a transmissão sem aumentar o número de peças ou a frequência das usinas', () => {
  const drives = new Set()
  for (let x = -180; x <= 180; x += 4) for (const y of [-13, 1, 12]) {
    const { basalt, basin, industry } = geology(sample, x, y)
    assert.equal(candidate(sample, x, y), Math.max(Math.abs(x), Math.abs(y)) >= 6 &&
      y % 3 !== 0 && draw(sample, 'usina', x, y) < 0.036 * industry)
    if (Math.abs(x) < 6) continue
    const design = blueprint(sample, x, y)
    assert.equal(design.version, 2)
    const { nodes, mass } = compile(design)
    assert.ok(mass > 0 && mass <= 45)
    assert.equal(nodes.length, draw(sample, 'oficina', x, y, 7) > 0.5 ? 4 : 3)
    for (const part of nodes.slice(1)) {
      assert.equal(nodes[part.parent].axis, 'giro')
      assert.equal(part.drive, part.ratio * nodes[part.parent].drive)
    }
    const parents = nodes.slice(-2).map((n) => n.parent).join(',')
    assert.equal(parents, nodes.length === 3 ? '0,0' : basin > 0.55 ? '0,1' : basalt > 0.45 ? '1,0' : '1,1')
    drives.add(parents)
  }
  assert.equal(drives.size, 4)
})

test('pátios vizinhos compartilham a geologia com dimensões próprias em cada oficina', () => {
  const nodes = Array.from({ length: 9 }, (_, i) => blueprint(sample, 9 + i, 1).nodes)
  const values = (pick) => new Set(nodes.map(pick))
  assert.equal(values((parts) => parts[0].damping).size, 1)
  assert.equal(values((parts) => parts.at(-2).damping).size, 1)
  assert.equal(values((parts) => parts.at(-1).material).size, 1)
  assert.ok(values((parts) => parts[0].width).size > 1)
})

test('a compilação recusa ciclos, código e parâmetros fora da faixa antes de instalar', () => {
  const source = blueprint(sample, 8, 1)
  const s = { ...sample, t: 0, serial: 4, items: [] }
  for (const [index, fields] of [[0, { damping: NaN }], [0, { stroke: 0.1 }], [0, { damping: 1.2 }],
    [-1, { parent: source.nodes.length - 1 }], [-1, { parent: source.nodes.length - 2 }],
    [-1, { stroke: 0.37 }], [-2, { stroke: 0 }], [-1, { damping: -1 }], [-2, { damping: 61 }],
    [-2, { stroke: '0.1' }], [-1, { code: 'x' }]]) {
    const design = structuredClone(source)
    Object.assign(design.nodes.at(index), fields)
    assert.throws(() => install(s, design, sites.slice(0, design.nodes.length)), /Projeto mecânico inválido/)
  }
  for (const version of [1, 3]) assert.throws(() => compile({ ...source, version }))
  delete source.nodes[1]
  assert.throws(() => compile(source), /Projeto mecânico inválido/)
  assert.equal(s.serial, 4)
  assert.deepEqual(s.items, [])
})

test('o amortecedor dissipa energia e o primeiro batente limita todas as juntas', () => {
  const design = blueprint(sample, 8, 1)
  const s = { ...sample, t: 0, serial: 0, items: [] }
  const parts = install(s, design, sites.slice(0, design.nodes.length))
  const m = parts[0].mechanical
  const free = structuredClone(s)
  for (const part of free.items) part.mechanical.damping = 0
  solve(free, free.items, 0.05, wind, [])
  const limit = Math.min(...parts.slice(-2).map(({ mechanical: n }) => n.stroke / n.drive))
  for (let i = 0; i < 300; i++) {
    const heat = m.heat
    solve(s, parts, 0.05, i < 100 ? wind : { ...wind, vento: 0 }, [])
    if (!i) assert.ok(m.speed > 0 && m.speed < free.items[0].mechanical.speed)
    if (i === 99) assert.equal(m.q, limit)
    assert.ok(m.heat >= heat && m.q >= 0 && m.q <= limit)
    let energy = 0
    for (const { mechanical: n, geometry: g } of parts) {
      assert.equal(g.offset, m.q * n.drive)
      const inertia = n.kg * (n.axis === 'giro' ? n.width ** 2 / 8 : 1)
      energy += (inertia * (m.speed * n.drive) ** 2 + n.spring * g.offset ** 2) / 2
      if (n.axis === 'vertical') energy += n.kg * 9.81 * g.offset
    }
    assert.ok(Math.abs(m.work - m.heat - energy) < 1e-9)
  }
  assert.equal(m.q, 0)
  assert.ok(m.heat > 0)
  const visible = JSON.stringify([parts.map(outer), parts.map(instrument)])
  for (const key of ['mechanical', 'history', 'damping', 'stroke', 'drive']) assert.ok(!visible.includes(key))
})

test('o segundo orbe antecipa sem perceber, instala uma vez e recupera o mesmo conjunto de uma região fria', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE TABLE regions(run INTEGER, region TEXT, data TEXT, PRIMARY KEY(run, region))')
  const s = create(sample.seed)
  s.id = 1
  s.pause = false
  connectRegions(s, { db })
  const x = Array.from({ length: 512 }, (_, i) => i + 18).find((i) => candidate(s, i, 1))
  assert.ok(x)
  const key = x + ',1'
  const guest = attach(s, newOrb(2, (x - 4) * TILE, TILE))
  s.team.push(guest)
  const generator = new Generator({ s, preferences: { generation: false } })
  generator.anticipate(s)
  await new Promise((resolve) => setImmediate(resolve))
  const design = s.designs[key]
  assert.deepEqual(design, blueprint(sample, x, 1))
  assert.deepEqual([guest.known, guest.seen, guest.memory], [{}, {}, []])
  assert.ok(!s.tiles[key])
  const request = designRequest(s, x, 1, 'local')
  assert.equal(request.endpoint, 'responses')
  assert.equal(request.body.store, false)
  assert.deepEqual(JSON.parse(request.body.input), { ...geology(s, x, 1), example: design })
  design.nodes.at(-1).stroke = 0.09
  const origin = { x: s.body.x, y: s.body.y }
  Object.assign(s.body, { x: (x + 4) * TILE, y: TILE })
  generator.prepare(s)
  assert.equal(s.designs[key], design)
  Object.assign(s.body, origin)
  guest.body.x = (x - 2) * TILE
  expand(guest)
  assert.ok(!s.designs[key])
  const group = (world) => world.items.filter((o) => o.mechanical && Math.floor(o.x / TILE) === x && Math.floor(o.y / TILE) === 1)
  const parts = group(s)
  assert.equal(parts.length, design.nodes.length)
  assert.equal(parts.at(-1).mechanical.stroke, 0.09)
  solve(s, parts, 0.05, wind, [])
  assert.ok(parts[0].mechanical.q > 0)
  guest.body.x = (x - 4) * TILE
  storeRegions(s, db)
  assert.ok(s.inactiveTiles.has(key))
  generator.prepare(s)
  assert.ok(!s.designs[key])
  const restored = JSON.parse(JSON.stringify(s))
  restoreEnvironment(restored)
  connectRegions(restored, { db })
  Object.assign(restored.body, { x: (x - 2) * TILE, y: TILE })
  expand(restored)
  assert.deepEqual(group(restored), parts)
})
