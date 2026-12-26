import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { PlanetStore } from '../cloud/storage.js'
import { Life } from '../src/life.js'
import { Station, C } from '../src/station.js'
import { expand } from '../src/world.js'
import { cell, tile } from '../public/land.js'
import { oficina } from '../src/demonstracao.js'

function sqlite(db) {
  return {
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
}

test('o instantâneo e a região fria preservam as juntas, o terreno, a fila e os dois pilotos', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const storage = sqlite(db)
  const app = new Life(new PlanetStore(storage))
  app.create = () => {
    const site = oficina()
    // Um painel ativo manteria o setor na simulação mesmo sem jogadores.
    site.items.find((o) => o.type === 'painel_solar').x = 350
    return site
  }
  app.station = new Station(app, C)
  app.start()
  const s = app.s
  s.identity = 'explorador-1'
  const guest = app.join('explorador-2')
  guest.pilot.profile.velocidade = 75
  const origin = { x: s.body.x, y: s.body.y }
  const machine = s.items.find((o) => o.mechanical)
  const history = machine.mechanical.history
  const key = cell(origin.x, origin.y)
  s.tracks[key] = { 12: 18 }
  app.station.send(guest, 'firmware', { source: 'orbe 1\nelse -> wait' }, 1, 'programa')
  Object.assign(s.body, { x: 1920, y: 160 })
  Object.assign(guest.body, { x: 1940, y: 160 })
  expand(s)
  expand(guest)
  app.archive.checkpoint(app, 7777)
  assert.ok(app.archive.regionOutput > 0 && app.archive.regionOutput < app.archive.regionInput)
  assert.ok(!s.tiles[tile(origin.x, origin.y)])
  assert.equal(s.tracks[key], undefined)
  assert.ok(!s.items.some((o) => o.id === machine.id))
  const recovered = new Life(new PlanetStore(storage))
  const root = recovered.s, player = root.team[0]
  assert.equal(recovered.archive.through, 7777)
  assert.equal(root.worldKey, s.worldKey)
  assert.equal(player.root, root)
  assert.equal(player.identity, guest.identity)
  assert.equal(root.identity, s.identity)
  assert.equal(player.pilot.profile.velocidade, 75)
  assert.equal(player.transmission.queue[0].id, 1)
  assert.equal(player.transmission.queue[0].args.source, 'orbe 1\nelse -> wait')
  assert.equal(root.transmission.cursor, 0)
  Object.assign(root.body, origin)
  expand(root)
  assert.equal(root.tracks[key][12], 18)
  const machines = root.items.filter((o) => o.id === machine.id)
  assert.equal(machines.length, 1)
  assert.equal(machines[0].mechanical.history, history)
  recovered.archive.checkpoint(recovered, 9999)
  const next = new Life(new PlanetStore(storage))
  assert.equal(next.s.items.filter((o) => o.id === machine.id).length, 1)
  assert.equal(next.s.tracks[key][12], 18)
})
