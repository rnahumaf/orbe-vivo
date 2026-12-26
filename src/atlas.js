import { tile, TILE } from '../public/land.js'
import { face, SIDE } from '../public/planet.js'
import { side } from '../public/soil.js'

const archives = new WeakMap()
const capacity = 64
const reads = 8

// O índice de regiões frias já existe na missão. Guarde só as observações
// da última visita, nunca os corpos, o clima ou o terreno da simulação.
export function connectAtlas(root, read) {
  archives.set(root, { read, players: new Map(), resumedAt: root.t })
}

// Invalide apenas a lembrança do observador. A visita de outro orbe
// não deve alterar a paginação de uma área desconhecida.
export function forgetAtlas(root, player, key, memory) {
  const cache = archives.get(root)?.players.get(player)
  if (cache?.has(key) && (Object.keys(memory.known).length || Object.keys(memory.seen).length)) cache.delete(key)
}

function windowKeys({ x, y, radius = 2 } = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x - face({ x }).x) > SIDE / 2 ||
      Math.abs(y) > SIDE / 2 || !Number.isInteger(radius) || radius < 0 || radius > 3)
    throw new Error('Janela de memória inválida.')
  const keys = new Set()
  // Leia do centro para fora. Ao dobrar uma quina, duas posições da
  // janela podem apontar para a mesma região.
  for (let r = 0; r <= radius; r++)
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++)
      if (Math.max(Math.abs(i), Math.abs(j)) === r) keys.add(tile(x + i * TILE, y + j * TILE))
  return keys
}

// A estação fornece o instante do pacote recebido. Não use o instante
// do pedido do cliente nem reative uma região para consultar a lembrança.
export function atlas(orb, area, at, packet) {
  const keys = windowKeys(area ?? {})
  const root = orb.root ?? orb
  const archive = archives.get(root)
  const result = { known: {}, seen: {}, more: false }
  if (!Number.isFinite(at) || at < 0 || (orb !== root && !root.team.includes(orb))) return result
  const cutoff = Math.min(at, root.t)
  if (archive) cold(archive, root, orb.player, keys, cutoff, result)
  if (packet) {
    // Consulte só as células da janela no instantâneo recebido. A sessão
    // pode já ter visto ou desmontado objetos depois dessa transmissão.
    for (const key of keys) {
      const [x, y] = key.split(',').map(Number)
      for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
        const cell = (x * side + i) + ',' + (y * side + j)
        const observation = packet.known[cell]
        if (observation && (observation.at ?? cutoff) <= cutoff) result.known[cell] = observation
      }
    }
    for (const [id, object] of Object.entries(packet.seen))
      if ((object.observedAt ?? cutoff) <= cutoff && keys.has(tile(object.x, object.y))) result.seen[id] = object
  }
  return structuredClone(result)
}

function cold({ players, read, resumedAt }, root, player, keys, cutoff, result) {
  // Duas janelas grandes e distantes devem poder avançar em paralelo.
  if (!players.has(player)) players.set(player, new Map())
  const cache = players.get(player)
  let remaining = reads
  for (const key of keys) {
    let entry = cache.get(key)
    if (entry) cache.delete(key)
    else {
      // Uma posição ainda desconhecida consome a mesma vaga de uma
      // arquivada. Assim, more não denuncia as visitas dos colegas.
      if (!remaining) {
        result.more = true
        continue
      }
      remaining--
      const region = root.inactiveTiles.has(key) ? read(key) : null
      entry = { memory: region?.players?.[player], archivedAt: region?.archivedAt ?? resumedAt }
      if (cache.size >= capacity) cache.delete(cache.keys().next().value)
    }
    cache.set(key, entry)
    const { memory } = entry
    if (!memory) continue
    // As primeiras versões não datavam os objetos. A gravação ou a
    // retomada da missão dá um limite superior seguro para essas leituras.
    for (const [cell, observation] of Object.entries(memory.known))
      if ((observation.at ?? entry.archivedAt) <= cutoff) result.known[cell] = observation
    for (const [id, object] of Object.entries(memory.seen))
      if ((object.observedAt ?? entry.archivedAt) <= cutoff) result.seen[id] = object
  }
}
