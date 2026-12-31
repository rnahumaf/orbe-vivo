import { excavation, Subsoil } from './subsoil.js'
import { Basin } from './hydrology.js'
import { unpackCut } from './earthworks.js'

// As escavações são uniões de espaço livre. Aplicar duas vezes a mesma
// ferramenta ou trocar a ordem das operações não muda o volume final.
const database = 'orbe-vivo-nival3d-v1'
const cuts = 'escavacoes'
const fields = ['x', 'y', 'z', 'grade', 'heading', 'limit']

function connect() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(cuts, { keyPath: fields })
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

// Só a primeira abertura precisa consultar o banco anterior ao menu.
export async function legacyCuts() {
  const db = await connect()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(cuts, 'readonly')
      tx.onabort = () => reject(tx.error ?? new Error('Leitura interrompida.'))
      const request = tx.objectStore(cuts).getAll()
      tx.oncomplete = () => resolve(request.result)
    })
  } finally {
    db.close()
  }
}

export function soilStore(edits, save, close) {
  const ground = new Subsoil(edits)
  const water = ground.water = new Basin(ground)
  const key = edit => fields.map(name => edit[name]).join(',')
  // A conta guarda o índice do corte. Assim como na gravação local,
  // completar a direção e os limites antes de comparar cada operação.
  const saved = new Set(edits.map(edit => key(excavation(edit))))
  return {
    ground,
    water,
    async restore(works = [], now = Date.now()) {
      for (const [index, data] of works.entries()) {
        const plan = ground.planCut(unpackCut(data))
        plan.apply()
        water.rebuild(ground)
        const elapsed = Math.max(0, ((works[index + 1]?.[8] ?? now) - data[8]) / 1000)
        if (elapsed >= 7200 && !water.sleeping) water.settle()
        else if (elapsed > 0 && !water.sleeping) {
          // Reconstruir por ordem de abertura sem travar a thread do jogo.
          const batch = Math.max(4, Math.floor(120000 / water.edges.length))
          water.advance(elapsed, batch)
          while (!water.sleeping && water.debt + 1e-9 >= 1 / 30) {
            await new Promise(resolve => setTimeout(resolve, 0))
            const until = performance.now() + 12
            do water.advance(0, batch)
            while (!water.sleeping && water.debt + 1e-9 >= 1 / 30 && performance.now() < until)
          }
        }
      }
    },
    close,
    has: edit => saved.has(key(excavation(edit))),
    async dig(edit) {
      // Primeiro confirmar a gravação. Se falhar, o orbe continua
      // apoiado no mesmo chão, sem seguir por uma passagem não salva.
      const stamp = excavation(edit)
      if (saved.has(key(stamp))) return new Set()
      await save(stamp, saved.size)
      saved.add(key(stamp))
      const dirty = ground.cut(stamp)
      if (dirty.size) water.rebuild(ground)
      return dirty
    },
  }
}
