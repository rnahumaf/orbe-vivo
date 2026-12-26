import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { PlanetStore } from '../cloud/storage.js'
import { TILE, tile } from '../public/land.js'
import { SIDE } from '../public/planet.js'
import { Archive } from '../src/archive.js'
import { geologyVersion, migrateGeology } from '../src/geoversion.js'
import { Life } from '../src/life.js'
import { connectRegions } from '../src/regions.js'
import { measureSignal, observeScience, takeSample } from '../src/science.js'
import { create, expand } from '../src/world.js'

const key = 'a'.repeat(64)

test('Nival novo usa geologia 2 fora do pouso e as amostras reproduzíveis exigem opção explícita', () => {
  const current = create(undefined, 0, 0, true)
  const fixture = create(52, 0, 0, true, false, 2)
  for (const root of [current, fixture]) {
    assert.equal(geologyVersion(root, 0, 0), 1)
    assert.equal(geologyVersion(root, 258, 171), 1)
    assert.equal(geologyVersion(root, 255, 204), 1)
    assert.equal(geologyVersion({ root }, 3 * TILE, 171), 2)
    assert.equal(geologyVersion(root, -1, 171), 2)
  }
  for (const s of [create(), create(52, 0, 0, true)]) {
    delete s.geologyVersion
    migrateGeology(s)
    assert.equal(geologyVersion(s, 800, 171), 1)
  }
})

test('a fronteira preserva lacunas e emendas entre faces, qualquer que seja a ordem das regiões', () => {
  const x = SIDE / 2 + 4, y = TILE + 4
  const keys = ['-3,0', '-4,0', '5,0', '6,0', '8,0', tile(x, y)]
  function migrate(order) {
    const s = { worldKey: key, exoplanet: 1, tiles: {}, inactiveTiles: new Set(order) }
    migrateGeology(s)
    return s
  }
  const s = migrate(keys)
  assert.deepEqual(s.legacyGeology, migrate(keys.reverse()).legacyGeology)
  assert.deepEqual(s.legacyGeology[0], [-4, -3, 5, 6, 8, 8])
  assert.equal(geologyVersion(s, x, y), 1)
  assert.equal(geologyVersion(s, -4 * TILE, 4), 1)
  assert.equal(geologyVersion(s, 7 * TILE, 4), 2)
})

function storage(t, cloud) {
  if (!cloud) {
    const archive = new Archive(':memory:')
    t.after(() => archive.close())
    return { open: () => archive, save: (app) => app.flush() }
  }
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const storage = {
    sql: { exec(query, ...args) {
      const statement = db.prepare(query)
      if (!statement.columns().length) return { rowsWritten: statement.run(...args).changes }
      return statement.iterate(...args)
    } },
    transactionSync(write) {
      db.exec('BEGIN')
      try { write(); db.exec('COMMIT') }
      catch (error) { db.exec('ROLLBACK'); throw error }
    },
  }
  return { open: () => new PlanetStore(storage), save: (app) => app.archive.checkpoint(app, 12000) }
}

for (const cloud of [false, true])
  test('a retomada mantém regiões antigas, sinais e extrações e só promove a fronteira · ' + (cloud ? 'Cloudflare' : 'SQLite'), (t) => {
    const { open, save } = storage(t, cloud)
    const archive = open(), s = create(585, 0, 0, true)
    delete s.geologyVersion
    s.worldKey = key
    archive.start(s)
    connectRegions(s, archive)
    Object.assign(s.body, { x: 1225, y: 145 })
    expand(s)
    observeScience(s)
    const { id } = s.science.signals[0]
    measureSignal(s, id, false)
    s.t++
    measureSignal(s, id, false)
    takeSample(s, id)
    s.body.x = 2400
    expand(s)
    save({ s, archive, flush: () => archive.save(s, []) })
    assert.ok(s.inactiveTiles.has('12,1'))
    assert.deepEqual(s.extractions, {})

    const app = new Life(open()), root = app.s
    assert.equal(root.worldKey, key)
    assert.equal(geologyVersion(root, 2400, 145), 1)
    assert.equal(geologyVersion(root, 1225, 145), 1)
    assert.equal(geologyVersion(root, 28 * TILE, 145), 2)
    root.body.x = 28 * TILE
    expand(root)
    save(app)

    const restored = new Life(open()).s
    assert.equal(geologyVersion(restored, 28 * TILE, 145), 2)
    restored.body.x = 1225
    expand(restored)
    restored.t++
    observeScience(restored)
    assert.deepEqual(restored.science.signals, [{ ...s.science.signals[0], observedAt: restored.t }])
    assert.throws(() => takeSample(restored, id), /já foi coletada/)
  })
