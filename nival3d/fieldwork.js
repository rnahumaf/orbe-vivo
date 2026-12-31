import { lorebook } from './lorebook.js'
import { Outcrops } from './outcrops.js'
import { telemetry } from './optics.js'

const position = p => ({ x: p.x, y: p.y, z: p.z })
const removed = life => (life.cargo ? [...life.collection, life.cargo] : life.collection)
const samePlace = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 0.04
// Reconstitui somente eventos históricos de versões com coleta manual.
export function remember(life, choice, object, result, reflection) {
  const { action, id } = choice
  let voice
  if (action === 'measure') {
    life.findings[id] = { ...result, origin: position(object) }
    voice = result.handling === 'loose' ? (life.collection.length ? 'compare' : 'keepsake') : result.handling
    if (result.handling === 'loose' && result.strongMagneticResponse) voice = 'magnetic'
    if (!life.cargo) life.wish = result.handling === 'loose' ? 'keepsake' : 'observe'
  } else if (action === 'pick') {
    life.cargo = id
    // O laudo da cápsula já confirmou a lasca. Pegar a peça não produz
    // um segundo espectro nem antecipa uma análise.
    life.findings[id] ??= {
      id,
      match: object.shape.kind,
      handling: 'loose',
      diameter: object.shape.diameter,
      origin: position(object),
    }
    life.findings[id].mass = object.shape.mass
    life.wish = 'return'
    voice = 'picked'
  } else if (action === 'shelve') {
    life.collection.push(id)
    life.cargo = null
    life.wish = life.collection.length < 3 ? 'compare' : 'preserve'
    voice = 'shelved'
  }
  const event = { turn: life.revision + 1, action, id, wish: life.wish }
  if (reflection?.memory) event.memory = reflection.memory
  if (reflection?.wish) life.desire = reflection.wish
  event.speech = reflection?.speech ?? lorebook.lines[voice] ?? ''
  life.events.push(event)
}

// O observador não recebe o mapa do subsolo nem a composição interna das
// peças. Apenas o executor físico possui a lista de ocorrências expostas.
export class Fieldwork {
  constructor(ground, journal, life) {
    this.ground = ground
    this.journal = journal
    this.life = life
    this.field = new Outcrops(ground)
  }
  get exposed() {
    return this.field.exposed(removed(this.life))
  }
  // A amostra sai do lugar de origem e reaparece na coleção da margem
  // apenas quando o orbe chega em casa. Assim não existe em dois lugares.
  get collection() {
    return this.life.collection.map((id, i) => this.field.deposited(id, -0.52 + i * 0.13, 0.48)).filter(Boolean)
  }
  async look(optics, scene, pose, targets, rocks, orientation) {
    const revision = this.ground.revision
    const at = position(pose.center)
    const ranges = telemetry(pose, this.ground, rocks)
    const frame = await optics.frame(scene, pose, targets, orientation)
    if (revision !== this.ground.revision || !samePlace(pose.center, at)) return null
    return this.plan(frame, ranges)
  }
  // O visor só identifica exemplares realmente enquadrados.
  async survey(optics, scene, pose, targets, rocks, body) {
    let first
    for (const pan of [0, 1.35, -1.35]) {
      const view = { tilt: -0.69, pan }
      const plan = await this.look(optics, scene, pose, targets, rocks, { body, ...view })
      if (!plan) return null
      plan.view = view
      first ??= plan
      if (plan.targets.length) return plan
    }
    return first
  }
  plan(frame, ranges) {
    const { origin, targets } = frame
    return {
      revision: this.ground.revision,
      memory: this.life.revision,
      origin,
      targets,
      ranges,
      wish: this.life.wish,
    }
  }
}
