import { buildWorldMeshes, MeshBatch, VERTEX_STRIDE } from './mesh3d.js'

// Conserve os blocos estáveis entre chamadas. A vista recebe somente a faixa
// preenchida e devolve a memória transferida após o envio à GPU.
const batch = new MeshBatch(80000)
batch.blocks = new Map()
batch.pebbles = []
let view
self.onmessage = ({ data: request }) => {
  const { version, origin, limits, open, reuse, memory, reset } = request
  // A fila só entrega mensagens sequenciais. Reutilize os ramos que não
  // mudaram, inclusive numa panorâmica sobre a mesma janela do atlas.
  view = reset ? request.view : { ...view, ...request.view }
  batch.origin = origin
  const { piso, rotores } = buildWorldMeshes(view, limits, memory, open, batch)
  const { count, pebbles } = batch
  const n = count * VERTEX_STRIDE
  const data = reuse?.length >= n ? reuse : new Float32Array(Math.ceil(n / 16384) * 16384)
  data.set(batch.data.subarray(0, n))
  self.postMessage({ version, piso, rotores, data, count, pebbles }, [data.buffer])
}
