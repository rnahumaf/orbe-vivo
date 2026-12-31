import { companion, visit, profile, company, connect, grow } from '../public/vida/companion.js'
import { locationOf } from './checkpoints.js'
import { landmark } from './inventory.js'
import { dayMinutes } from './planet.js'

export function newLife() {
  return { bond: companion(), diary: [], log: [], trail: [], plan: '', thought: '', outings: 0, place: '' }
}

export function experience(life, save) {
  const { bond, diary, log } = life
  visit(bond, Date.now())
  let distance = 0, elapsed = 0
  function remember(kind, text) {
    const last = diary.at(-1)
    if (!text || (last?.kind === kind && last.text === text)) return
    diary.push({ day: profile(bond).day, kind, text })
  }
  function desire(plan, thought) {
    if (plan && plan !== life.plan) {
      life.plan = plan
      if (!thought) life.thought = ''
      remember('Plano', plan)
    }
    if (thought && life.thought !== thought) {
      life.thought = thought
      remember('Pensamento', thought)
    }
  }
  if (bond.reunion && bond.trust > 0) remember('Reencontro', 'Você voltou a Nival. Que bom ter companhia.')
  return {
    life, desire, remember, save,
    context() {
      const facts = company(bond)
      const recent = log.slice(-12).filter(row => row.state !== 'pendente' && row.state !== 'interrompido')
        .slice(-4).map(row => [row.id ? 'companhia' : 'Orbe', row.line.slice(0, 170)])
      const snapshot = { ...facts, lembranças: facts.lembranças.slice(-5), conversa: recent }
      while (recent.length && new TextEncoder().encode(JSON.stringify(snapshot)).length > 4800) recent.shift()
      return snapshot
    },
    reflect({ plan, thought, delta, memory }, messages) {
      desire(plan, thought)
      if (messages && [-1, 0, 1].includes(delta)) connect(bond, delta, memory)
      bond.reunion = false
      save()
    },
    advance(pose, dt) {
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
