import { companion, visit, profile, company, connect, grow, receiveLetter } from '../public/vida/companion.js'
import { locationOf } from './checkpoints.js'
import { landmark } from './inventory.js'
import { initialSilence, quietInterval } from './protocol.js'
import { dayMinutes } from './planet.js'

export function newLife() {
  return { bond: companion(), diary: [], log: [], trail: [], plan: '', thought: '', outings: 0, place: '' }
}

export function experience(life, save, clock = Date.now) {
  const { bond, diary, log } = life
  visit(bond, clock())
  life.thought = ''
  life.nextExpression ??= clock() + initialSilence
  let distance = 0, elapsed = 0, thoughtUntil = 0
  function remember(kind, text) {
    const last = diary.at(-1)
    if (!text || (last?.kind === kind && last.text === text)) return
    diary.push({ day: profile(bond).day, kind, text })
  }
  function intend(plan) {
    if (!plan || plan === life.plan) return
    life.plan = plan
    remember('Plano', plan)
  }
  function listen() {
    life.thought = ''
    life.nextExpression = clock() + quietInterval
  }
  function think(text) {
    if (!text || diary.findLast(row => row.kind === 'Pensamento')?.text === text) return
    life.thought = text
    thoughtUntil = clock() + 7000
    life.nextExpression = clock() + quietInterval
    remember('Pensamento', text)
  }
  if (bond.reunion && bond.trust > 0 && bond.away >= 10) remember('Reencontro', 'Você voltou!')
  return {
    life, remember, save, listen,
    desire(plan, thought) {
      intend(plan)
      if (thought && clock() >= life.nextExpression) think(thought)
    },
    letter() {
      const first = receiveLetter(bond)
      listen()
      if (!first) return ''
      if (bond.exchanges === 1) return 'Meu primeiro recado! Vou guardar.'
      if (bond.away < 10) return ''
      return bond.trust >= 3 ? 'Tava com saudade.' : 'Ah, você voltou!'
    },
    context() {
      const facts = company(bond)
      const recent = log.slice(-12).filter(row => row.state !== 'pendente' && row.state !== 'interrompido')
        .slice(-4).map(row => [row.id ? 'companhia' : 'Orbe', row.line.slice(0, 170)])
      const snapshot = { ...facts, lembranças: facts.lembranças.slice(-5), conversa: recent }
      while (recent.length && new TextEncoder().encode(JSON.stringify(snapshot)).length > 4800) recent.shift()
      return snapshot
    },
    reflect({ plan, thought, delta, memory }, messages) {
      intend(plan)
      if (messages) listen()
      else think(thought)
      if (messages && [-1, 0, 1].includes(delta)) connect(bond, delta, memory)
      bond.reunion = false
      save()
    },
    advance(pose, dt) {
      if (life.thought && clock() >= thoughtUntil) life.thought = ''
      const { x, y, z } = pose.center
      const place = landmark([x, y, z])
      if (place !== life.place) {
        life.place = place
        remember('Caminho', place)
      }
      grow(bond, dt / (60 * dayMinutes), pose.distance - distance, Math.hypot(x, z) < 0.35, remember)
      distance = pose.distance
      life.position = locationOf(pose)
      elapsed += dt
      if (elapsed >= 5) {
        elapsed = 0
        save()
      }
    },
  }
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// A conversa é local, como o restante do caderno pessoal. Nunca vai para o
// checkpoint público, nem passa para outro login ou para um mundo novo.
export async function openStory(worlds, binding = 'local', generation = '') {
  const request = indexedDB.open('orbe-vivo-companhia', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('vidas')
  const db = await result(request)
  const store = () => db.transaction('vidas', 'readwrite').objectStore('vidas')
  const key = [binding, 'atual']
  const current = await result(store().get(key))
  const life = current?.generation === generation ? current.life : newLife()
  for (const row of life.log) if (row.state === 'pendente') row.state = 'interrompido'
  let alive = true
  const owner = crypto.randomUUID()
  const warn = () => {
    document.getElementById('storage-error').hidden = false
  }
  async function save() {
    if (!alive) return
    life.bond.lastSeen = Date.now()
    try {
      const writer = store()
      const previous = await result(writer.get(key))
      if (previous?.owner !== owner) {
        alive = false
        warn()
        return
      }
      await result(writer.put({ owner, generation, life }, key))
    } catch { warn() }
  }
  const story = experience(life, save)
  await result(store().put({ owner, generation, life }, key))
  window.addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', () => { if (document.hidden) save() })
  worlds.afterChange = async (command, response) => {
    const writer = store()
    if (command.op === 'save' && response?.checkpoint)
      await result(writer.put(life, [binding, response.checkpoint.id]))
    if (command.op === 'delete' && response?.deleted === command.id)
      await result(writer.delete([binding, command.id]))
    if (response?.generation && ['new', 'load'].includes(command.op)) {
      alive = false
      const saved = command.op === 'load' && await result(writer.get([binding, command.id]))
      await result(writer.put({ generation: response.generation, life: saved || newLife() }, key))
    }
  }
  return story
}
