import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PlanetStore } from '../cloud/storage.js'
import { TILE, cell, tile } from '../public/land.js'
import { SIDE } from '../public/planet.js'
import { atlas, overview } from '../src/atlas.js'
import { attach, newOrb } from '../src/crew.js'
import { connectRegions, splitRegions, storeRegions } from '../src/regions.js'

const area = { x: 4, y: 4, radius: 0 }
const empty = { known: {}, seen: {}, more: false }

function world(t = 30) {
  const s = attach({
    ...newOrb(1, 20 * TILE, 4), team: [], t, id: 1, seed: 342, tiles: {}, moisture: {}, air: { elapsed: 0 },
    items: [], soil: {}, wear: {}, tracks: {}, drift: {}, dug: {}, tunnels: {},
  })
  s.team.push(attach(s, newOrb(2, 20 * TILE, 40)))
  return s
}

function visit(s, x = 4, y = 4) {
  const key = tile(x, y)
  s.tiles[key] = true
  s.moisture[key] = Array(144).fill(123)
  s.known[cell(x, y)] = { soil: 'areia', umidade: 0.2, at: 10 }
}

function database(t, path = ':memory:') {
  const db = new DatabaseSync(path)
  t.after(() => db.close())
  db.exec('CREATE TABLE regions(run INTEGER, region TEXT, data TEXT, PRIMARY KEY(run,region))')
  return db
}

test('camadas preservam a leitura privada no SQLite e respeitam a data inclusive depois de uma revisita', (t) => {
  const s = world(), db = database(t)
  connectRegions(s, { db })
  visit(s)
  const profile = [18, 39, -8.1, 72, 0]
  s.known['0,0'].profile = profile
  s.team[0].known['0,0'] = { at: 10, profile: [12, 4, 20, 7, 15] }
  const packet = { known: s.known, seen: s.seen }
  assert.equal(overview(s, packet, 17).samples, undefined)
  assert.equal(atlas(s, area, 17, packet).known['0,0'].profile, undefined)
  assert.deepEqual(overview(s, packet, 18).samples, [[0, 0, ...profile]])
  storeRegions(s, db)
  const restored = world(40)
  connectRegions(restored, { db })
  for (const orb of [restored, ...restored.team]) orb.mappedRegions = { '0,0': 10 }
  const emptyMap = { known: {} }
  assert.equal(overview(restored, emptyMap, 17).samples, undefined)
  assert.deepEqual(overview(restored, emptyMap, 40).samples, [[0, 0, ...profile]])
  assert.deepEqual(overview(restored.team[0], emptyMap, 40).samples, [[0, 0, 12, 4, 20, 7, 15]])
  assert.ok(restored.inactiveTiles.has('0,0'))
  restored.loadTile('0,0')
  assert.deepEqual(restored.known['0,0'].profile, profile)
})

test('o SQLite preserva a memória de cada jogador sem adiantar o rádio ou reativar o terreno', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'orbe-atlas-'))
  const path = join(folder, 'region.sqlite')
  const db = database(t, path)
  t.after(() => { unlinkSync(path); rmdirSync(folder) })
  const s = world()
  connectRegions(s, { db })
  visit(s)
  s.seen[1] = { id: 1, type: 'monte', x: 4, y: 4, observedAt: 12, leitura: 1 }
  s.seen[2] = { id: 2, type: 'ruina', x: 20, y: 4 }
  s.team[0].known['0,0'] = { soil: 'crosta', at: 20 }
  s.team[0].seen[3] = { id: 3, type: 'pilha', x: 20, y: 20, observedAt: 17 }
  s.items.push({ id: 1, type: 'monte', x: 4, y: 4, members: [{ type: 'platina' }] })
  s.soil['0,0'] = 'canteiro'
  const before = structuredClone({ known: s.known, seen: s.seen, more: false })
  storeRegions(s, db)
  const restored = world(40)
  connectRegions(restored, { db })
  assert.deepEqual(atlas(restored, area, 9), empty)
  assert.deepEqual(atlas(restored, area, 10), { ...empty, known: before.known })
  assert.deepEqual(atlas(restored, area, 12), { ...before, seen: { 1: before.seen[1] } })
  assert.deepEqual(atlas(restored, area, 30), before)
  const guest = atlas(restored.team[0], area, 30)
  assert.equal(guest.known['0,0'].soil, 'crosta')
  assert.deepEqual(Object.keys(guest.seen), ['3'])
  guest.known['0,0'].soil = 'areia'
  assert.equal(atlas(restored.team[0], area, 30).known['0,0'].soil, 'crosta')
  assert.ok(restored.inactiveTiles.has('0,0'))
  assert.deepEqual([restored.known, restored.seen, restored.items, restored.tiles], [{}, {}, [], {}])
  restored.loadTile('0,0')
  assert.deepEqual(atlas(restored, area, 40), empty)
  restored.known['0,0'].soil = 'cascalho'
  storeRegions(restored, db)
  assert.equal(atlas(restored, area, 40).known['0,0'].soil, 'cascalho')
})

test('o atlas lê a escrita pendente e usa a data de retomada nos registros antigos sem carimbo', (t) => {
  const db = database(t)
  const s = world()
  const pending = new Map()
  connectRegions(s, { db, pending })
  assert.deepEqual(atlas(s, area, 30), empty)
  visit(s)
  s.seen[1] = { id: 1, type: 'ruina', x: 4, y: 4 }
  const region = splitRegions(s).regions.get('0,0')
  pending.set('0,0', { region })
  assert.deepEqual(atlas(s, area, 30).seen, region.players[1].seen)
  delete region.archivedAt
  db.prepare('INSERT INTO regions VALUES(?,?,?)').run(1, '0,0', JSON.stringify(region))
  const restored = world(40)
  connectRegions(restored, { db })
  assert.deepEqual(atlas(restored, area, 39).seen, {})
  assert.deepEqual(atlas(restored, area, 40).seen, region.players[1].seen)
})

test('o adaptador do Durable Object lê a memória no setor compactado e respeita a janela do pacote', (t) => {
  const db = database(t)
  const sql = { exec(query, ...args) {
    const statement = db.prepare(query)
    if (!statement.columns().length) return { rowsWritten: statement.run(...args).changes }
    return statement.iterate(...args)
  } }
  const store = new PlanetStore({ sql })
  const s = world()
  connectRegions(s, store)
  visit(s)
  visit(s, -4)
  store.db.save(s)
  const recovered = world(50)
  connectRegions(recovered, new PlanetStore({ sql }))
  recovered.known['0,0'] = { soil: 'cascalho', at: 45 }
  const packet = {
    known: { '0,0': { soil: 'crosta', at: 15 }, '12,0': { soil: 'areia', at: 5 } },
    seen: { 1: { x: 4, y: 4, observedAt: 15 }, 2: { x: -4, y: 4, observedAt: 4 }, 3: { x: 4, y: 4, observedAt: 18 } },
  }
  assert.equal(atlas(recovered, area, 12, packet).known['0,0'].soil, 'areia')
  assert.deepEqual(atlas(recovered, area, 15, packet), {
    known: { '0,0': packet.known['0,0'] }, seen: { 1: packet.seen[1] }, more: false,
  })
  assert.equal(atlas(recovered, { x: -4, y: 4, radius: 0 }, 15).known['-1,0'].soil, 'areia')
  assert.deepEqual(atlas(recovered.team[0], area, 45), empty)
})

test('o orçamento limita acessos ao disco e a janela repetida aproveita o cache', (t) => {
  const db = database(t)
  const s = world()
  const calls = []
  connectRegions(s, { db: { prepare(query) {
    const statement = db.prepare(query)
    if (query.startsWith('SELECT region ')) return statement
    return { get(run, key) { calls.push(key); return statement.get(run, key) } }
  } } })
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    visit(s, i * TILE, j * TILE)
    visit(s, (i + 40) * TILE, j * TILE)
  }
  storeRegions(s, db)
  const window = { ...area, radius: 3 }
  const remote = { ...window, x: 40 * TILE }
  let map
  for (let n = 0; n < 7; n++) {
    map = atlas(s, window, 30)
    const other = atlas(s.team[0], remote, 30)
    assert.equal(map.more, n < 6)
    assert.deepEqual(other, { ...empty, more: n < 6 })
    assert.equal(calls.length, 2 * Math.min(49, 8 * (n + 1)))
  }
  assert.equal(calls[0], '0,0')
  assert.equal(Object.keys(map.known).length, 49)
  assert.deepEqual(atlas(s, window, 30), map)
  assert.equal(calls.length, 98)
  for (const invalid of [{ x: '0' }, { x: Number.MAX_VALUE }, { y: NaN }, { y: SIDE }, { radius: -1 },
    { radius: 1.5 }, { radius: 4 }]) assert.throws(() => atlas(s, { ...area, ...invalid }, 30), /Janela/)
  assert.deepEqual(atlas(s, area), empty)
  assert.equal(calls.length, 98)
  for (let n = 0; n < 7; n++) {
    const unknown = atlas(s.team[0], { ...window, x: -40 * TILE }, 30)
    assert.deepEqual(unknown, { ...empty, more: n < 6 })
  }
  assert.equal(calls.length, 98)
  assert.equal(atlas(s.team[0], remote, 30).more, true)
  assert.equal(calls.length, 106)
  assert.deepEqual(atlas(s, window, 30), map)
  assert.equal(calls.length, 106)
})
