import { recordCraft } from './workshop.js'
import { birth } from './journal.js'
import { legacyCuts, soilStore } from './excavation.js'
import { worldBook } from './checkpoints.js'
import { emptyLab, recordTrail, recordWork } from './laboratory.js'

async function connect() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('orbe-vivo-nival3d-caderno', 2)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('orbe')) request.result.createObjectStore('orbe')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  db.onversionchange = () => db.close()
  // Caderno, cortes e ponto ativo mudam juntos. Cada checkpoint tem
  // uma chave própria para evitar ler todo o histórico a cada escavação.
  return function transaction(change, load) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('orbe', change ? 'readwrite' : 'readonly')
      const store = tx.objectStore('orbe')
      const current = store.get('lago')
      const source = load && store.get(load)
      let result, error
      const last = source || current
      last.onsuccess = () => {
        try {
          result = change ? change(current.result, store, source?.result) : current.result
        } catch (e) {
          error = e
          tx.abort()
        }
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(error ?? tx.error ?? new Error('Gravação interrompida.'))
    })
  }
}

export async function localWorlds(memory) {
  const transaction = await connect()
  let initial = await transaction()
  if (!initial?.life) {
    const edits = await legacyCuts()
    initial = await transaction((current, store) => {
      if (current?.life) return current
      const state = {
        life: current ?? birth(),
        edits,
        world: 1,
        next: 2,
        generation: '',
        revision: 0,
        checkpoints: [],
      }
      store.put(state, 'lago')
      return state
    })
  }
  const { generation, landing } = initial
  let revision = initial.revision
  const stale = () => new Error('A expedição mudou. Reabra o lago.')

  // O SQLite local guarda apenas as lembranças do piloto. Se o servidor
  // cair após gravar a partida, retomar a operação idempotente ao reabrir.
  async function synchronize(pending) {
    if (!pending) return
    const result = await fetch('/api/nival3d/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pending),
      signal: AbortSignal.timeout(10000),
    })
    if (!result.ok) throw new Error('Não foi possível confirmar as lembranças do orbe.')
    await transaction((state, store) => {
      if (state.pending?.key !== pending.key) return
      delete state.pending
      store.put(state, 'lago')
    })
  }
  await synchronize(initial.pending)
  async function write(update, load) {
    const result = await transaction((state, store, source) => {
      if (state.generation !== generation || state.revision !== revision || state.pending) throw stale()
      const value = update(state, store, source)
      state.revision++
      store.put(state, 'lago')
      return { value, pending: state.pending }
    }, load)
    revision++
    await synchronize(result.pending)
    return result.value
  }
  const worlds = worldBook(initial, ({ op, id, name, landing }) =>
    write(
      (state, store, source) => {
        const key = crypto.randomUUID()
        if (memory) state.pending = { key, op, id: id ?? key }
        if (op === 'save') {
          const checkpoint = { id: key, name, world: state.world, savedAt: Date.now() }
          state.checkpoints.unshift(checkpoint)
          store.add({ life: state.life, edits: state.edits, landing, lab: state.lab }, key)
          return { checkpoint }
        }
        const index = state.checkpoints.findIndex(c => c.id === id)
        if (op !== 'new' && index === -1) throw stale()
        if (op === 'delete') {
          state.checkpoints.splice(index, 1)
          store.delete(id)
          return { deleted: id }
        }
        if (op === 'load' && !source) throw stale()
        state.life = source?.life ?? birth()
        state.edits = source?.edits ?? []
        state.landing = source?.landing
        state.lab = source?.lab ?? emptyLab()
        state.world = source ? state.checkpoints[index].world : state.next++
        state.generation = key
        return { generation: key }
      },
      op === 'load' && id,
    ),
  )
  function change(update) {
    return worlds.track(() =>
      write(state => {
        state.landing = null
        return update(state)
      }),
    )
  }
  const soil = soilStore(initial.edits, stamp => change(state => state.edits.push(stamp)))
  await soil.restore(initial.lab?.works)
  let life = initial.life
  const journal = {
    read: () => structuredClone(life),
    async change(update) {
      life = await change(state => {
        update(state.life)
        state.life.revision++
        return state.life
      })
      return structuredClone(life)
    },
  }
  const laboratory = {
    lab: initial.lab ?? emptyLab(),
    saveCraft: ({ version, order, landing }) =>
      change(state => {
        const before = state.lab ?? emptyLab()
        const lab = recordCraft(before, order, {
          cuts: state.edits.length,
          legacy: [...state.life.collection, state.life.cargo].filter(Boolean),
          landing,
        })
        if (before.version !== version || !lab) throw stale()
        state.lab = lab
        state.landing = landing
        return lab
      }),
    saveCut: ({ version, cut, landing }) =>
      change(state => {
        const before = state.lab ?? emptyLab()
        const lab = recordWork(before, cut, Date.now())
        if (before.version !== version || !lab) throw stale()
        state.lab = lab
        state.landing = landing
        return lab
      }),
    save: ({ version, points, landing }) =>
      change(state => {
        const before = state.lab ?? emptyLab()
        if (before.version !== version) throw stale()
        const lab = recordTrail(before, points, { cuts: state.edits.length })
        if (!lab) throw new Error('Percurso inválido.')
        state.lab = lab
        state.landing = landing
        return lab
      }),
  }
  return { generation, worlds, landing, soil, journal, laboratory }
}
