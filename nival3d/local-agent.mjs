import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { consult } from './agent-server.mjs'

export function localAgent(key) {
  if (key !== null && !key) throw new Error('O modo --ia requer OPENROUTER_API_KEY no servidor.')
  const directory = new URL('../data/', import.meta.url)
  mkdirSync(directory, { recursive: true })
  const db = new DatabaseSync(fileURLToPath(new URL('nival-orbe.sqlite', directory)))
  db.exec("CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY); INSERT OR IGNORE INTO players VALUES('local')")
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='nival3d_orbe'").get())
    db.exec(readFileSync(new URL('../migrations/0008_nival3d_orbe.sql', import.meta.url), 'utf8'))
  return localPilot(db, key)
}

export function localPilot(db, key) {
  db.exec(`CREATE TABLE IF NOT EXISTS local_marks(id TEXT PRIMARY KEY, mind TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS local_slot(id INTEGER PRIMARY KEY CHECK(id=1), generation TEXT NOT NULL)`)
  for (const table of ['nival3d_orbe', 'local_marks']) {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some(column => column.name === 'history'))
      db.exec(`ALTER TABLE ${table} ADD COLUMN history TEXT NOT NULL DEFAULT '[]'
        CHECK (json_valid(history) AND json_type(history) = 'array' AND length(history) <= 131072)`)
  }
  const query = (sql, args) => db.prepare(sql).get(...args)
  const slot = () => db.prepare('SELECT generation FROM local_slot WHERE id=1').get()?.generation
  function authorize({ generation = '' }) {
    if (typeof generation !== 'string' || generation.length > 36) return false
    db.prepare('INSERT OR IGNORE INTO local_slot VALUES(1,?)').run(generation)
    return slot() === generation
  }
  function sync({ op, id, key }) {
    if (![id, key].every(value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value))) return false
    if (op === 'save') {
      db.prepare(
        `INSERT OR IGNORE INTO local_marks(id,mind,history)
        SELECT ?,json_remove(mind,'$.last','$.revision','$.authorizedTurn','$.inventoryVersion','$.channel','$.consulted'),history
        FROM nival3d_orbe WHERE player='local'`,
      ).run(id)
    } else if (op === 'delete') db.prepare('DELETE FROM local_marks WHERE id=?').run(id)
    else if (op === 'load' || op === 'new') {
      if (slot() === key) return true
      db.exec('BEGIN IMMEDIATE')
      try {
        const mark = op === 'load' && db.prepare('SELECT mind,history FROM local_marks WHERE id=?').get(id)
        db.prepare("UPDATE nival3d_orbe SET mind=?,history=?,turn=turn+1 WHERE player='local'").run(
          mark?.mind ?? '{}',
          mark?.history ?? '[]',
        )
        db.prepare('INSERT OR REPLACE INTO local_slot VALUES(1,?)').run(key)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    } else return false
    return true
  }
  return { sync, decide: stream => consult({ key, stream, player: 'local', query, authorize }) }
}
