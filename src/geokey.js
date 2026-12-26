import { createHmac } from 'node:crypto'

const worlds = new WeakMap()
const limit = 4096

// A chave continua no estado privado do mundo. O cache fica fora dos
// instantâneos e todos os orbes da mesma missão compartilham os cálculos.
function cacheFor(root) {
  const key = root.worldKey
  if (typeof key !== 'string' || !key.length) throw new TypeError('Falta a chave do mundo.')
  let cache = worlds.get(root)
  if (cache?.key !== key) {
    cache = { key, blocks: new Map() }
    worlds.set(root, cache)
  }
  return cache
}

// Geologia 2. A ordem dos campos, a profundidade em centímetros e a
// leitura dos oito valores de 32 bits fazem parte do formato persistente.
export function geoDraw(s, domain, x = 0, y = 0, depth = 0, lane = 0) {
  if (typeof domain !== 'string' || !domain.length) throw new TypeError('Informe o domínio geológico.')
  if (![x, y, depth, lane].every(Number.isSafeInteger))
    throw new RangeError('Coordenadas, profundidade e índice exigem inteiros seguros.')
  const { key, blocks } = cacheFor(s.root ?? s)
  const block = Math.floor(lane / 8)
  const message = JSON.stringify(['nival', 2, domain, x, y, depth, block])
  let bytes = blocks.get(message)
  if (!bytes) {
    bytes = createHmac('sha256', key).update(message).digest()
    if (blocks.size >= limit) blocks.delete(blocks.keys().next().value)
    blocks.set(message, bytes)
  }
  return bytes.readUInt32LE((lane - block * 8) * 4) / 2 ** 32
}
