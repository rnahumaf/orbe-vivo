import { start } from './main.js'
import { birth } from './journal.js'
import { soilStore } from './excavation.js'
import { boreStep } from './subsoil.js'
import { Outcrops, measurement } from './outcrops.js'
import { remember } from './fieldwork.js'
import { connection } from './autonomy.js'
import { worldBook } from './checkpoints.js'

async function request(command) {
  const response = await fetch('/api/nival3d', {
    method: command ? 'POST' : 'GET',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    ...(command && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) }),
  })
  if (response.status === 401) {
    location.replace('/?mundo=nival3d')
    return
  }
  if (response.status === 409) throw new Error('A expedição mudou. Reabra o lago.')
  if (!response.ok) throw new Error('Expedição indisponível. Reabra o lago.')
  return response.json()
}

// A campanha tem uma rampa e um catálogo fixos. Reconstituir as mesmas
// medições a partir das ações confirmadas dispensa sincronizar a malha.
async function open() {
  const saved = await request()
  if (!saved) return
  const { actions, binding, generation, landing } = saved
  let revision = actions.length,
    turn
  const identity = () => ({ binding, revision, generation })
  let version = saved.lab.version
  const worlds = worldBook(saved, command => request({ ...command, ...identity(), version }))
  let epoch = saved.now - performance.now()
  const persist = (op, data) =>
    worlds.track(async () => {
      const result = await request({ ...identity(), op, turn, ...data })
      if (result?.lab?.version !== version + 1) throw new Error('Percurso não confirmado.')
      version = result.lab.version
      epoch = result.now - performance.now()
      return result.lab
    })
  const laboratory = {
    lab: saved.lab,
    now: () => epoch + performance.now(),
    save: data => persist('trail', data),
    saveCraft: data => persist('craft', data),
    saveCut: data => persist('excavate', data),
  }
  function updateBalance(info) {
    if (!info) return
    Object.assign(saved.credit, info)
    document.dispatchEvent(new Event('credit-change'))
  }
  const requestDecision = connection(() => ({ ...identity(), version }))
  async function decide(frame) {
    const answer = await worlds.track(() => requestDecision(frame))
    updateBalance(answer.credit)
    if (answer.turn) turn = answer.turn
    return answer
  }
  function save(action, id) {
    return worlds.track(async () => {
      const result = await request({ action, id, ...identity(), turn })
      if (result?.revision !== revision + 1) throw new Error('Registro não confirmado.')
      revision = result.revision
    })
  }
  const edits = actions.filter(a => a.action === 'cut').map(a => boreStep(a.id))
  const soil = soilStore(edits, (_, index) => save('cut', index))
  // Conservar a procedência das peças já retiradas. Uma vala posterior
  // pode ter removido o piso em que a amostra foi identificada.
  const sites = new Outcrops(soil.ground).exposed()
  await soil.restore(saved.lab.works, laboratory.now())
  let life = birth()
  for (const event of actions) {
    if (event.action === 'cut') continue
    const site = sites.find(site => site.id === event.id)
    if (!site) throw new Error('Registro de amostra incompatível com o terreno.')
    remember(life, event, site, event.action === 'measure' ? measurement(site) : null, { speech: '' })
    life.revision++
  }
  const journal = {
    read: () => structuredClone(life),
    async change(update) {
      const next = structuredClone(life)
      update(next)
      const { action, id } = next.events.at(-1)
      await save(action, id)
      next.revision++
      life = next
      return structuredClone(life)
    },
  }
  // Ao voltar de outra aba, conferir a conta antes de continuar.
  async function recover() {
    const current = await request()
    if (!current) return false
    if (
      current.binding !== binding ||
      current.generation !== generation ||
      current.actions.length !== revision ||
      current.lab.version !== version ||
      current.autonomous !== saved.autonomous
    ) {
      location.reload()
      return false
    }
    updateBalance(current.credit)
    epoch = current.now - performance.now()
    worlds.checkpoints.splice(0, worlds.checkpoints.length, ...current.checkpoints)
    return true
  }
  function resume() {
    if (!document.hidden) recover().catch(() => {})
  }
  document.addEventListener('visibilitychange', resume)
  window.addEventListener('pageshow', event => {
    if (event.persisted) resume()
  })
  return { soil, journal, worlds, landing, laboratory, recover, binding, generation, credit: saved.credit, decide: saved.autonomous ? decide : null }
}

start(open)
