import { catchUp } from './weather.js'
import { connectAtlas, forgetAtlas } from './atlas.js'
import { gerador, tile, TILE, vivo } from '../public/land.js'
import { centro } from '../public/soil.js'
import { forgetGround, prepareGround } from './hydrology.js'

// A janela ativa acompanha todos os exploradores. Regiões com processos
// biológicos, máquinas ou objetos em movimento continuam sendo simuladas.
export function connectRegions(s, archive) {
  const { db, pending } = archive
  const get = db.prepare('SELECT data FROM regions WHERE run=? AND region=?')
  const inactive = new Set(db.prepare('SELECT region FROM regions WHERE run=?').all(s.id).map((r) => r.region))
  const cache = new Map()
  let request = 0
  archive.receiveRegions = ({ id, read, rows }) => {
    if (id !== s.id) return
    for (const [key, data] of rows) {
      const entry = cache.get(key)
      if (entry?.read === read) entry.data = data
    }
  }
  // Leia o anel vizinho um setor antes de ele entrar na simulação. Uma
  // resposta atrasada nunca pode substituir uma versão já revisitada.
  Object.defineProperty(s, 'preload', { value(p) {
    if (!archive.writer || !inactive.size) return
    const keys = []
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== 3) continue
      const key = tile(p.x + i * TILE, p.y + j * TILE)
      if (!inactive.has(key) || cache.has(key)) continue
      if (cache.size >= 512) cache.delete(cache.keys().next().value)
      cache.set(key, { read: request + 1 })
      keys.push(key)
    }
    if (keys.length) archive.writer.postMessage({ id: s.id, read: ++request, keys })
  } })
  const loaded = new Set()
  const decode = db.decodeRegion ?? JSON.parse
  const stored = (key) => cache.get(key)?.data ?? decode(get.get(s.id, key).data)
  connectAtlas(s, (key) => pending?.get(key)?.region ?? stored(key))
  Object.defineProperty(s, 'inactiveTiles', { value: inactive })
  Object.defineProperty(s, 'loadedTiles', { value: loaded })
  Object.defineProperty(s, 'loadTile', { value(key) {
    if (!inactive.has(key)) return false
    // A roda pode cruzar a fronteira novamente antes do COMMIT.
    const cached = pending?.get(key)
    const region = cached ? structuredClone(cached.region) : stored(key)
    cache.delete(key)
    inactive.delete(key)
    loaded.add(key)
    s.tiles[key] = true
    s.items.push(...region.items)
    s.moisture[key] = region.moisture
    for (const field of ['soil', 'dug', 'wear', 'tunnels', 'tracks', 'drift']) Object.assign(s[field], region[field])
    if (region.extractions) Object.assign(s.extractions, region.extractions)
    for (const orb of [s, ...s.team]) {
      const memory = region.players[orb.player]
      if (!memory) continue
      forgetAtlas(s, orb.player, key, memory)
      Object.assign(orb.known, memory.known)
      Object.assign(orb.seen, memory.seen)
    }
    prepareGround(s, [key])
    catchUp(s, key, region)
    return true
  } })
}

export function splitRegions(s) {
  if (!s.loadTile) return
  const crew = [s, ...s.team]
  const removed = [...s.loadedTiles]
  s.loadedTiles.clear()
  const active = new Set()
  for (const orb of crew) {
    for (const p of [orb.body, ...orb.scouts]) {
      for (let i = -3; i <= 3; i++)
        for (let j = -3; j <= 3; j++) active.add(tile(p.x + i * TILE, p.y + j * TILE))
    }
  }
  for (const o of s.items)
    if (o.support || o.tow || o.links?.length || vivo(o) || gerador(o) || o.type === 'condensador' || o.estoque?.some(vivo) || o.items?.some(vivo) || o.vz != null)
      active.add(tile(o.x, o.y))
  const bases = new Set(s.items.filter((o) => o.support).flatMap((o) => o.supports ?? [o.support]))
  for (const o of s.items) if (bases.has(o.id)) active.add(tile(o.x, o.y))
  const regions = new Map()
  for (const key of Object.keys(s.tiles)) {
    if (active.has(key)) continue
    s.inactiveTiles.add(key)
    regions.set(key, { archivedAt: s.t, air: { ...s.air }, drift: {}, items: [], moisture: s.moisture[key],
      soil: {}, wear: {}, dug: {}, tunnels: {}, tracks: {}, players: {} })
    forgetGround(s, key)
    delete s.tiles[key]
    delete s.moisture[key]
  }
  if (!regions.size) return { removed, regions }
  s.items = s.items.filter((o) => {
    const region = regions.get(tile(o.x, o.y))
    if (region) region.items.push(o)
    return !region
  })
  function transfer(entries, destination, seen = false) {
    for (const key of Object.keys(entries)) {
      const point = seen ? entries[key] : centro(key)
      const region = regions.get(tile(point.x, point.y))
      if (region) {
        destination(region)[key] = entries[key]
        delete entries[key]
      }
    }
  }
  for (const field of ['soil', 'wear', 'dug', 'tracks', 'tunnels', 'drift']) transfer(s[field], (region) => region[field])
  if (s.extractions) transfer(s.extractions, (region) => region.extractions ??= {})
  for (const orb of crew) {
    for (const region of regions.values()) region.players[orb.player] = { known: {}, seen: {} }
    for (const field of ['known', 'seen'])
      transfer(orb[field], (region) => region.players[orb.player][field], field === 'seen')
    for (const [key, region] of regions) {
      const memory = region.players[orb.player]
      if (Object.keys(memory.known).length) {
        orb.mappedRegions ??= {}
        orb.mappedRegions[key] ??= s.t
      }
      forgetAtlas(s, orb.player, key, memory)
    }
  }
  return { removed, regions }
}

export function storeRegions(s, db, batch = splitRegions(s)) {
  if (!batch) return
  const { removed, regions } = batch
  for (const key of removed) db.prepare('DELETE FROM regions WHERE run=? AND region=?').run(s.id, key)
  if (!regions.size) return
  const save = db.prepare('INSERT OR REPLACE INTO regions VALUES(?,?,?)')
  const encode = db.encodeRegion ?? JSON.stringify
  for (const [key, region] of regions) save.run(s.id, key, encode(region))
}
