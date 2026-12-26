import { buildWorldMeshes, MeshBatch, VERTEX_STRIDE } from './mesh3d.js'

// Alterne os dois buffers transferíveis sem copiar o lote completo.
const batch = new MeshBatch(8192)
batch.blocks = new Map()
batch.pebbles = []
batch.ranges = new Map()
let view, last

function sameVertices(a, b, n) {
  const first = new Uint32Array(a.buffer, a.byteOffset, n)
  const second = new Uint32Array(b.buffer, b.byteOffset, n)
  for (let i = 0; i < n; i++) if (first[i] !== second[i]) return false
  return true
}

self.onmessage = ({ data: request }) => {
  const { version, requestId, uploaded, reuseId, origin, limits, open, reuse, memory, reset } = request
  // A fila só entrega mensagens sequenciais. Reutilize os ramos que não
  // mudaram, inclusive numa panorâmica sobre a mesma janela do atlas.
  view = reset ? request.view : { ...view, ...request.view }
  batch.origin = origin
  // Uma resposta descartada por mudança de modo não comprova que a
  // mesma geometria esteja na GPU ou sequer no buffer devolvido.
  batch.previous = !reset && reuseId && reuseId === last?.id && reuse?.length >= last.count * VERTEX_STRIDE ? reuse : null
  batch.mirrored = last?.unchanged
  const { piso, rotores } = buildWorldMeshes(view, limits, memory, open, batch)
  const { count, pebbles } = batch
  const n = count * VERTEX_STRIDE
  const compare = batch.equalEnd === count ? batch.equalStart : count
  const unchanged = !!batch.previous && uploaded === last.id && count === last.count && piso === last.piso &&
    last.pebbles.length === pebbles.length && pebbles.every((v, i) => v === last.pebbles[i]) &&
    sameVertices(batch.data, reuse, compare * VERTEX_STRIDE)
  // Após reduzir a janela, solte o excedente de uma cena muito maior.
  const data = unchanged ? reuse : batch.data.length > Math.max(65536, 3 * n) ? batch.data.slice(0, n) : batch.data
  batch.previous = null
  if (!unchanged) batch.data = reuse && reuse.length <= Math.max(65536, 2 * n) ? reuse : new Float32Array(0)
  last = { id: requestId, unchanged, piso, count, pebbles: pebbles.slice() }
  self.postMessage({ version, requestId, unchanged, piso, rotores, data, count, pebbles }, [data.buffer])
}
