import { gzipSync, gunzipSync } from 'node:zlib'
import { channels } from '../src/channels.js'
import { splitRegions } from '../src/regions.js'

const visible = new Set(Object.values(channels).flat())
const chunk = 512 * 1024
const encode = (value) => gzipSync(JSON.stringify(value), { level: 1 })
export const codec = { encode, decode: (data) => JSON.parse(gunzipSync(data)) }
const radioVersion = 2

// Os pacotes já estão em gzip. Evite transformar cada byte em um número
// no JSON do checkpoint. A estação limita o conjunto a dois por jogador.
function saveRadio(station) {
  return station?.checkpoint()?.map(packRadio)
}

function packRadio({ packets, ...owner }) {
  return { ...owner, packets: packets.map(({ arrival, data, memory }) => ({
    arrival, data: data.toString('base64'), memory: memory.toString('base64'),
  })) }
}

// O pacote em trânsito mantém a imagem e a hora originais. Nunca complete
// uma captura antiga com campos atuais do mundo ou do novo controlador.
function restorePacket({ arrival, data, memory }, version) {
  let bytes = Buffer.from(data, 'base64')
  if (version == null) {
    const packet = codec.decode(bytes)
    const { seed, ready, hasKey, inFlight, usageRevision, ...view } = packet.view
    if (seed != null) view.texture = seed
    bytes = encode({ ...packet, view })
  }
  return { arrival, data: bytes, memory: Buffer.from(memory, 'base64') }
}

// Um setor de 8 × 8 regiões costuma caber em uma linha. A coordenada y do
// atlas ocupa menos de 2²¹ regiões. O índice inteiro dispensa um segundo
// índice no SQLite. O objeto só hospeda uma missão.
function sector(key) {
  const [x, y] = key.split(',').map(Number)
  return Math.floor(x / 8) * 2 ** 21 + Math.floor(y / 8)
}

function regional(sql, store) {
  const individual = new Set()
  sql.exec('CREATE TABLE IF NOT EXISTS sectors(id INTEGER PRIMARY KEY, names TEXT NOT NULL, data BLOB NOT NULL)')
  function read(id) {
    const row = sql.exec('SELECT data FROM sectors WHERE id=?', id).toArray()[0]
    return row ? codec.decode(Buffer.from(row.data)) : {}
  }
  function write(statement, ...args) {
    store.regionWrites += sql.exec(statement, ...args).rowsWritten
  }
  function compress(value) {
    const json = JSON.stringify(value)
    const bytes = gzipSync(json, { level: 1 })
    store.regionInput += Buffer.byteLength(json)
    store.regionOutput += bytes.length
    return bytes
  }
  return {
    // connectRegions enumera as chaves ao iniciar e consulta uma por vez.
    // Cada região antiga migra quando volta a sair da janela ativa.
    prepare(statement) {
      return {
        all(run) {
          const rows = sql.exec(statement, run).toArray()
          for (const row of rows) individual.add(row.region)
          for (const { names } of sql.exec('SELECT names FROM sectors'))
            for (const region of JSON.parse(names)) rows.push({ region })
          return rows
        },
        get(run, key) {
          if (!individual.has(key)) return { data: read(sector(key))[key] }
          const { data } = sql.exec(statement, run, key).toArray()[0]
          return { data: typeof data === 'string' ? JSON.parse(data) : codec.decode(Buffer.from(data)) }
        },
      }
    },
    decodeRegion: (region) => region,
    save(root) {
      const { removed, regions } = splitRegions(root)
      const changed = new Map()
      function edit(key) {
        const id = sector(key)
        if (!changed.has(id)) changed.set(id, read(id))
        return changed.get(id)
      }
      for (const key of removed) {
        if (individual.delete(key)) write('DELETE FROM regions WHERE run=? AND region=?', root.id, key)
        else delete edit(key)[key]
      }
      for (const [key, region] of regions) edit(key)[key] = region
      for (const [id, group] of changed) {
        const names = Object.keys(group)
        const data = names.length && compress(group)
        if (data && data.length <= 2 * chunk) {
          write('INSERT OR REPLACE INTO sectors VALUES(?,?,?)', id, JSON.stringify(names), data)
          continue
        }
        write('DELETE FROM sectors WHERE id=?', id)
        // Um setor muito denso pode ultrapassar o limite de linha do objeto.
        for (const key of names) {
          write('INSERT OR REPLACE INTO regions VALUES(?,?,?)', root.id, key, compress(group[key]))
          individual.add(key)
        }
      }
    },
  }
}

export class PlanetStore {
  constructor(storage) {
    this.continuous = true
    this.storage = storage
    const { sql } = storage
    this.regionInput = this.regionOutput = this.regionWrites = 0
    this.db = regional(sql, this)
    sql.exec('CREATE TABLE IF NOT EXISTS regions(run INTEGER,region TEXT,data BLOB,PRIMARY KEY(run,region))')
    sql.exec('CREATE TABLE IF NOT EXISTS snapshot(part INTEGER PRIMARY KEY,data BLOB NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS standby(player INTEGER,part INTEGER,data BLOB NOT NULL,PRIMARY KEY(player,part))')
    this.changes = new Map()
    const parts = sql.exec('SELECT data FROM snapshot ORDER BY part').toArray()
    const data = parts.length ? codec.decode(Buffer.concat(parts.map((p) => Buffer.from(p.data)))) : {}
    this.parts = parts.length
    this.state = data.state
    this.radio = data.radio
    this.radioVersion = data.radioVersion
    this.trialUntil = data.trialUntil
    this.through = data.through ?? Date.now()
    this.events = data.events ?? []
    this.sequence = data.sequence ?? 0
    this.priority = false
    this.bytes = 0
    this.writes = 0
  }
  start(state) {
    state.id = 1
    this.state = state
  }
  current() { return this.state }
  takeRadio() {
    const radio = this.radio
    this.radio = undefined
    return radio?.map(({ packets, ...owner }) => ({
      ...owner, packets: packets.map((packet) => restorePacket(packet, this.radioVersion)),
    }))
  }
  delivered() { this.priority = true }

  // Sob pressão, retire do ciclo de gravação os blocos privados do orbe
  // desconectado. Corpo, carga e observações regionais continuam no planeta.
  suspend(orb, station) {
    const record = packRadio(station.record(orb))
    const data = {}
    for (const key of ['records', 'firmware', 'brief', 'transmission', 'memory', 'messages', 'route', 'legs', 'notes']) {
      data[key] = orb[key]
      delete orb[key]
    }
    this.changes.set(orb.player, encode({ data, record }))
    station.frames.delete(orb)
    orb.standby = true
  }
  resume(orb, station) {
    const rows = this.storage.sql.exec('SELECT data FROM standby WHERE player=? ORDER BY part', orb.player).toArray()
    const { data, record } = codec.decode(Buffer.concat(rows.map((r) => Buffer.from(r.data))))
    if (record.identity !== orb.identity || record.player !== orb.player || record.id !== orb.id)
      throw new Error('Registro incompatível com o orbe.')
    Object.assign(orb, data)
    delete orb.standby
    station.add(orb, record.packets.map((packet) => restorePacket(packet, radioVersion)))
    this.changes.set(orb.player, null)
  }

  save(state, events) {
    for (const { type, at, data } of events) {
      if (!visible.has(type)) continue
      const { orbe, texto, label, resultado, motivo, fragmento, foto, escolha } = data
      this.events.push({ tipo: type, segundos: at, n: ++this.sequence,
        dados: { orbe, texto, label, resultado, motivo, fragmento, foto, escolha } })
    }
    if (this.events.length > 512) this.events.splice(0, this.events.length - 512)
  }

  history(id, before, limit, channel, after, player) {
    const types = channel === true ? visible : new Set(Object.hasOwn(channels, channel) ? channels[channel] : [])
    const rows = this.events.filter((e) => types.has(e.tipo) && e.n < before && e.n > after &&
      (e.tipo === 'sinal' || (e.dados.orbe ?? 1) === player))
    return after ? rows.slice(0, limit) : rows.slice(-limit)
  }

  // Uma gravação atômica inclui as regiões que saíram da janela, as filas de
  // rádio, os recibos, o tempo já simulado e os inventários de todos os orbes.
  checkpoint(app, through) {
    if (!app.s) return
    app.flush()
    const { sql } = this.storage
    this.storage.transactionSync(() => {
      for (const [player, data] of this.changes) {
        if (!data) {
          this.writes += sql.exec('DELETE FROM standby WHERE player=?', player).rowsWritten
          continue
        }
        for (let i = 0; i * chunk < data.length; i++)
          this.writes += sql.exec('INSERT INTO standby VALUES(?,?,?)', player, i, data.subarray(i * chunk, (i + 1) * chunk)).rowsWritten
      }
      this.db.save(app.s)
      const data = encode({ state: app.s, through, events: this.events, sequence: this.sequence,
        trialUntil: this.trialUntil, radioVersion, radio: saveRadio(app.station) })
      const parts = Math.ceil(data.length / chunk)
      for (let i = 0; i < parts; i++) {
        const bytes = data.subarray(i * chunk, (i + 1) * chunk)
        this.writes += sql.exec('INSERT OR REPLACE INTO snapshot VALUES(?,?)', i, bytes).rowsWritten
      }
      if (parts < this.parts) this.writes += sql.exec('DELETE FROM snapshot WHERE part>=?', parts).rowsWritten
      this.parts = parts
      this.bytes = data.length
    })
    this.changes.clear()
    this.through = through
    this.priority = false
  }
}
