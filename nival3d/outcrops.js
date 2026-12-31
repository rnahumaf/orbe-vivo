import { Quaternion, Vector3 } from 'three'
import { deposits, liftStatus, requiredCuts } from './deposits.js'
export { liftStatus }
import { boreStep, surface } from './subsoil.js'
import { sampler, species, specimen, matchSpectrum, calciteSaturation } from './mineralogy.js'

// Girar o sólido inteiro preserva o volume e a clivagem. As peças
// soltas repousam sobre uma face estável, inclusive os prismas deitados.
function orient(shape, attached, angle) {
  const points = shape.points.map(p => new Vector3(...p))
  const down = new Vector3(0, -1, 0)
  const turn = new Quaternion().setFromAxisAngle(down, angle)
  if (attached) turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.32))
  else {
    const [a, b, c] = shape.indices.slice(0, 3).map(i => points[i])
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    turn.multiply(new Quaternion().setFromUnitVectors(normal, down))
  }
  shape.points = points.map(p => p.applyQuaternion(turn).toArray())
  shape.top = Math.max(...points.map(p => p.y))
  shape.bottom = Math.min(...points.map(p => p.y))
  return shape
}

function sites() {
  return deposits.map(site => {
    const { id, kind, diameter, attached = false, rise = 0 } = site
    const cut = site.index == null ? null : boreStep(site.index)
    const x = cut ? cut.x : site.x
    const z = cut ? cut.z + site.side : site.z
    const level = cut ? Math.max(cut.y, cut.limit) : (site.level ?? surface(x, z))
    const shape = orient(specimen(kind, diameter), attached, x * 13 + z * 5)
    return { id, shape, x, z, level, rise, attached, required: requiredCuts(site) }
  })
}

function expose(ground, site) {
  const { x, z, level, rise, attached, shape } = site
  const floor = rise ? level : ground.support(x, z, level, 0.04)
  if (!Number.isFinite(floor) || floor > level + 0.07) return
  const y = rise ? level + rise : floor - shape.bottom * (attached ? 0.62 : 1)
  if (ground.air(x, y, z) <= 0) return
  // Uma lasca coberta por uma película de rocha ainda não está livre.
  if (!attached && shape.points.some(([a, b, c]) => ground.air(x + a, y + b, z + c) < -0.014)) return
  return { ...site, y }
}

export function armDistance(p, object) {
  return Math.hypot(p.x - object.x, p.y + 0.43 - object.y, p.z - object.z)
}

export function withinReach(p, object) {
  return armDistance(p, object) <= sampler.reach
}

export class Outcrops {
  #sites = sites()
  #open = new Map()
  #revision = -1
  constructor(ground) {
    this.ground = ground
  }
  // A procedência é estável mesmo que a escavação remova o piso original.
  deposited(id, x, z) {
    const source = this.#sites.find(site => site.id === id)
    if (!source) return null
    const y = this.ground.support(x, z, 0.32) - source.shape.bottom
    return { id, shape: source.shape, x, y, z, attached: false }
  }
  exposed(removed = []) {
    if (this.#revision !== this.ground.revision) {
      this.#open.clear()
      for (const site of this.#sites) {
        if (this.ground.works?.length && this.ground.rampCuts < site.required) continue
        const object = expose(this.ground, site)
        if (object) this.#open.set(site.id, object)
      }
      this.#revision = this.ground.revision
    }
    return [...this.#open.values()].filter(o => !removed.includes(o.id))
  }

  // A leitura exige alvo visto, exposto e ao alcance da sonda. A câmera
  // sozinha não fornece identidade, massa ou diagnóstico de magnetismo.
  measure(id, frame, p, removed = [], load = 0) {
    const object = this.exposed(removed).find(o => o.id === id)
    if (!object || !frame.targets.some(t => t.id === id) || !withinReach(p, object)) return null
    return measurement(object, frame.ranges?.water, load)
  }
}

export function measurement({ id, shape, attached }, water, load = 0) {
  const mineral = species[shape.kind]
  const peaks = [...mineral.raman]
  return {
    id,
    diameter: shape.diameter,
    peaks,
    match: matchSpectrum(peaks),
    strongMagneticResponse: mineral.magnetic,
    handling: liftStatus({ shape, attached }, load),
    saturation: shape.kind === 'calcite' ? calciteSaturation(water) : null,
  }
}
