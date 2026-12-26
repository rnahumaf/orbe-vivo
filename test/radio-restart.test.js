import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { codec, PlanetStore } from '../cloud/storage.js'
import { Life } from '../src/life.js'
import { Station } from '../src/station.js'

function laboratory(t) {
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
  return () => {
    const app = new Life(new PlanetStore(storage), { demonstration: true })
    if (app.s) Object.assign(app.s, { pause: false, reason: '' })
    app.station = new Station(app, undefined, codec)
    app.station.idle = true
    return app
  }
}

test('recarregar a cada alarme preserva a amostra original sem antecipar o sinal', (t) => {
  const open = laboratory(t)
  let app = open()
  app.start()
  app.s.identity = 'azul'
  app.join('verde').pilot.auto = false
  app.archive.trialUntil = 80000
  const area = { x: app.s.body.x, y: app.s.body.y, radius: 2 }
  const empty = { known: {}, seen: {}, more: false }
  for (const time of [0, 15000]) {
    app.archive.checkpoint(app, time)
    app = open()
    assert.equal(app.archive.trialUntil, 80000)
    assert.equal(app.archive.through, time)
    for (const orb of [app.s, ...app.s.team]) {
      assert.equal(app.station.view(orb).waiting, true)
      assert.deepEqual(app.station.atlas(orb, area), empty)
      assert.deepEqual(app.station.records(orb), [])
    }
    if (!time) app.tick(15)
  }
  app.tick(0.05)
  for (const orb of [app.s, ...app.s.team]) {
    const view = app.station.view(orb)
    assert.equal(view.waiting, false)
    assert.equal(view.t, 0)
    assert.equal(view.player, orb.player)
    assert.ok(view.link.age >= view.link.seconds)
    const map = app.station.atlas(orb, area)
    assert.ok(Object.keys(map.known).length)
    assert.ok(Object.values(map.known).every((o) => o.at <= view.t))
    const key = Object.keys(map.known)[0]
    orb.known[key] = { at: orb.t, future: true }
    assert.deepEqual(app.station.atlas(orb, area), map)
    assert.throws(() => app.station.atlas(orb, { ...area, x: Infinity }), /inválida/)
  }
})

test('instantâneo anterior ao rádio e sem prazo aguarda uma captura legítima', (t) => {
  const open = laboratory(t)
  const first = open()
  first.start()
  first.s.identity = 'azul'
  first.station = undefined
  first.archive.checkpoint(first, 123)
  const app = open()
  assert.equal(app.archive.trialUntil, undefined)
  assert.equal(app.station.view(app.s).waiting, true)
  assert.deepEqual(app.station.records(app.s), [])
  assert.equal(app.s.identity, first.s.identity)
  assert.equal(app.s.worldKey, first.s.worldKey)
})
