import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { digest, verifyEvent } from './audit.js'
import { mkdirSync, openSync, closeSync, writeSync, fsyncSync, renameSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const month = () => new Date().toISOString().slice(0, 7)
const date = () => new Date().toISOString()
const money = (n) => Math.round(n * 1e9) / 1e9
const channels = {
  conversa: [
    'voz',
    'falar',
    'refletir',
    'planejar',
    'carinho',
    'cocegas',
    'pilha',
    'recarga',
    'reparo',
    'descoberta',
    'achado',
    'canteiro',
    'extracao',
    'plantio',
    'rega',
    'maturacao_observada',
    'perda_observada',
    'descendente',
    'orbita',
    'transmitir',
    'brincadeira',
    'entrada',
    'saida',
    'estoque',
    'desconstrucao',
    'construcao',
    'receita_aprendida',
  ],
  decisoes: ['decisao'],
  percepcoes: ['percepcao', 'evocacao', 'habito', 'vida', 'pausa', 'fim'],
}
export const fileName = (id) => 'run-' + String(id).padStart(6, '0') + '.json'

// Diário, estado atual e reserva de cobrança são gravados na mesma transação.
export class Archive {
  constructor(folder) {
    this.folder = folder
    this.usageRevision = 0
    this.sequence = 0
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(join(folder, 'orbe.sqlite'))
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;')
    this.db.exec(
      [
        'CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY AUTOINCREMENT, seed INTEGER, start TEXT, end TEXT, reason TEXT, state TEXT, seq INTEGER DEFAULT 0, hash TEXT, distance REAL DEFAULT 0, seconds REAL DEFAULT 0, decisions INTEGER DEFAULT 0)',
        'CREATE UNIQUE INDEX IF NOT EXISTS single_life ON runs((1)) WHERE end IS NULL',
        'CREATE TABLE IF NOT EXISTS events(run INTEGER REFERENCES runs(id), seq INTEGER, type TEXT, entry TEXT, PRIMARY KEY(run, seq))',
        'CREATE INDEX IF NOT EXISTS events_type ON events(run,type,seq)',
        'CREATE TABLE IF NOT EXISTS charges(id TEXT PRIMARY KEY, run INTEGER REFERENCES runs(id), stamp TEXT, model TEXT, cause TEXT, reserved REAL, cost REAL, input INTEGER, output INTEGER)',
        'CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT)',
      ].join(';'),
    )
    for (const { id } of this.db.prepare('SELECT id FROM runs WHERE end IS NOT NULL').all()) {
      if (!existsSync(this.path(id))) this.export(id)
    }
  }
  transaction(action) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
  preferences() {
    return JSON.parse(
      this.db.prepare('SELECT value FROM settings WHERE key=?').get('prefs')?.value ??
        '{"limit":5,"model":"openai/gpt-6-luna"}',
    )
  }
  configure(prefs) {
    this.db.prepare('INSERT OR REPLACE INTO settings VALUES (?,?)').run('prefs', JSON.stringify(prefs))
    this.usageRevision++
  }
  current() {
    const row = this.db.prepare('SELECT state FROM runs WHERE end IS NULL').get()
    return row && JSON.parse(row.state)
  }
  start(state) {
    this.transaction(() => {
      state.id = Number(
        this.db.prepare('INSERT INTO runs(seed,start) VALUES(?,?)').run(state.seed, date()).lastInsertRowid,
      )
      this.write(state, [
        {
          type: 'nascimento',
          data: { semente: state.seed, corpo: state.body, versao: state.versaoMundo, horario: state.clock },
        },
      ])
    })
  }
  write(state, events, reason = null) {
    const row = this.db.prepare('SELECT seq, hash FROM runs WHERE id=? AND end IS NULL').get(state.id)
    if (!row) throw new Error('Missão encerrada.')
    const insert = this.db.prepare('INSERT INTO events VALUES(?,?,?,?)')
    for (const { type, data, at } of events) {
      const payload = {
        run: state.id,
        n: ++row.seq,
        utc: date(),
        segundos: at ?? state.t,
        tipo: type,
        dados: data,
        anterior: row.hash,
      }
      row.hash = digest(payload)
      insert.run(state.id, row.seq, type, JSON.stringify({ ...payload, sha256: row.hash }))
    }
    this.sequence = row.seq
    this.db
      .prepare(
        'UPDATE runs SET state=?,seq=?,hash=?,distance=?,seconds=?,decisions=?,end=?,reason=? WHERE id=?',
      )
      .run(
        reason ? null : JSON.stringify(state),
        row.seq,
        row.hash,
        state.distance,
        state.t,
        state.turn,
        reason ? date() : null,
        reason,
        state.id,
      )
  }
  save(state, events = [], reason = null) {
    this.transaction(() => this.write(state, events, reason))
    if (reason) this.export(state.id)
  }
  history(id, last = Number.MAX_SAFE_INTEGER, count = 80, diary = false, after = 0) {
    const types =
      diary === true ? Object.values(channels).flat() : Object.hasOwn(channels, diary) ? channels[diary] : []
    if (diary && !types.length) throw new Error('Lista de diário inválida.')
    const filter = types.length ? ' AND type IN (' + types.map(() => '?').join(',') + ')' : ''
    const rows = this.db
      .prepare(
        'SELECT entry FROM events WHERE run=? AND seq<? AND seq>?' +
          filter +
          ' ORDER BY seq ' +
          (after ? 'ASC' : 'DESC') +
          ' LIMIT ?',
      )
      .all(id, last, after, ...types, count)
    return (after ? rows : rows.reverse()).map((r) => JSON.parse(r.entry))
  }
  // A recordação consulta somente os registros sensoriais originais.
  sensory(id, first, before = 0) {
    const sql =
      "SELECT entry FROM events WHERE run=? AND seq<? AND type='contexto' AND json_extract(entry,'$.dados.endpoint')='decisions' ORDER BY seq "
    const order = first ? 'ASC LIMIT 1' : before ? 'DESC LIMIT 1' : 'DESC LIMIT 1 OFFSET 1'
    const row = this.db.prepare(sql + order).get(id, before || Number.MAX_SAFE_INTEGER)
    if (!row) return null
    const { n, dados } = JSON.parse(row.entry)
    const [text, picture] = dados.entrada.state
    const { agora, percurso } = JSON.parse(typeof text === 'string' ? text : text.text)
    return { n, agora, percurso, picture }
  }
  budget() {
    const today = date().slice(0, 10)
    const groups = this.db
      .prepare(
        'SELECT model, cause, substr(stamp,1,10) day, COUNT(*) calls, SUM(cost) cost, SUM(CASE WHEN cost IS NULL THEN reserved ELSE 0 END) held, SUM(input) inputs,SUM(output) outputs FROM charges WHERE substr(stamp,1,7)=? GROUP BY model,cause,day',
      )
      .all(month())
    return {
      ...this.preferences(),
      today,
      groups,
      used: money(groups.reduce((n, r) => n + r.cost, 0)),
      held: money(groups.reduce((n, r) => n + r.held, 0)),
    }
  }
  reserve(state, model, cause, reserved, context) {
    return this.transaction(() => {
      const { used, held, limit } = this.budget()
      if (money(used + held + reserved) > limit) return null
      const id = randomUUID()
      this.db
        .prepare('INSERT INTO charges(id,run,stamp,model,cause,reserved) VALUES(?,?,?,?,?,?)')
        .run(id, state.id, date(), model, cause, reserved)
      this.usageRevision++
      this.write(state, [
        { type: 'contexto', data: { id, motivo: cause, limiteEstimadoUSD: reserved, ...context } },
      ])
      return id
    })
  }
  finishCall(state, id, receipt, events) {
    this.transaction(() => {
      this.db
        .prepare('UPDATE charges SET cost=?,input=?,output=? WHERE id=? AND run=?')
        .run(receipt.custoUSD, receipt.entrada, receipt.saida, id, state.id)
      this.usageRevision++
      this.write(state, [{ type: 'uso', data: { id, ...receipt } }, ...events])
    })
  }
  list() {
    return this.db
      .prepare(
        'SELECT r.id,r.seed,r.start,r.end,r.reason,r.seq,r.distance,r.seconds,r.decisions,COALESCE(SUM(c.cost),0) usd FROM runs r LEFT JOIN charges c ON c.run=r.id GROUP BY r.id ORDER BY r.id DESC',
      )
      .all()
  }
  path(id) {
    return join(this.folder, fileName(id))
  }
  *report(id) {
    const row = this.db.prepare('SELECT * FROM runs WHERE id=?').get(id)
    if (!row) throw new Error('Missão inexistente.')
    const usage = this.db
      .prepare(
        'SELECT model modelo,COUNT(*) chamadas,COUNT(*)-COUNT(cost) pendentes, SUM(cost) custoUSD,SUM(input) entrada,SUM(output) saida FROM charges WHERE run=? GROUP BY model',
      )
      .all(id)
    const resumo = {
      formato: 'orbe-vivo/1',
      run: id,
      semente: row.seed,
      inicioUTC: row.start,
      fimUTC: row.end,
      encerramento: row.reason,
      segundos: row.seconds,
      distanciaMetros: row.distance,
      decisoes: row.decisions,
      uso: usage,
      quantidadeEventos: row.seq,
      hashFinal: row.hash,
    }
    yield '{"resumo":' + JSON.stringify({ ...resumo, sha256: digest(resumo) }) + ',"eventos":[\n'
    let previous = null,
      n = 0
    for (const { entry } of this.db
      .prepare('SELECT entry FROM events WHERE run=? ORDER BY seq')
      .iterate(id)) {
      previous = verifyEvent(JSON.parse(entry), id, ++n, previous)
      yield (n === 1 ? '' : ',\n') + entry
    }
    if (n !== row.seq || previous !== row.hash) throw new Error('Diário incompleto.')
    yield '\n]}\n'
  }
  export(id) {
    const file = this.path(id)
    if (existsSync(file)) return
    const fd = openSync(file + '.tmp', 'w', 0o600)
    try {
      for (const part of this.report(id)) {
        const bytes = Buffer.from(part)
        for (let i = 0; i < bytes.length;) i += writeSync(fd, bytes, i)
      }
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(file + '.tmp', file)
  }
  close() {
    this.db.close()
  }
}
