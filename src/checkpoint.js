import { parentPort, workerData } from 'node:worker_threads'
import { Archive } from './archive.js'

const { folder, signal } = workerData
const archive = new Archive(folder, true)
const region = archive.db.prepare('SELECT data FROM regions WHERE run=? AND region=?')
parentPort.on('message', ({ state, events, batch, ticket, id, read, keys, billing }) => {
  try {
    if (read) {
      const rows = []
      for (const key of keys) {
        const row = region.get(id, key)
        if (row) rows.push([key, JSON.parse(row.data)])
      }
      parentPort.postMessage({ id, read, rows })
      return
    }
    let charge
    if (billing?.reserve) charge = archive.reserve(state, ...billing.reserve)
    else if (billing?.settle) archive.finishCall(state, ...billing.settle, events, batch)
    else archive.transaction(() => archive.write(state, events, null, batch))
    parentPort.postMessage({ ticket, id: state.id, seq: archive.sequence, billed: Boolean(billing), charge })
    Atomics.store(signal, 0, ticket)
  } catch (error) {
    Atomics.store(signal, 0, -1)
    throw error
  } finally {
    Atomics.notify(signal, 0)
  }
})
