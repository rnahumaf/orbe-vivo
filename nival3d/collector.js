import { area, emptyLab, recordTrail, recordWork, visited } from './laboratory.js'
import { inventory, recordCraft } from './workshop.js'
import { locationOf } from './checkpoints.js'

// A entrada inferior separa grãos por procedência. Só o chassi em movimento
// gera amostras. Nem um giro de cabeça nem um salto ao abrir o jogo contam.
export class Collector {
  constructor(work, geology, { lab = emptyLab(), save, saveCut, saveCraft, now = Date.now } = {}) {
    this.work = work
    this.geology = geology
    this.lab = lab
    this.save = save
    this.saveCut = saveCut
    this.saveCraft = saveCraft
    this.now = now
    this.points = []
    this.moved = 0
    this.nextProbe = 0.32
    this.seen = visited(lab)
  }

  get context() {
    const { life, ground } = this.work
    return {
      cuts: ground.rampCuts ?? ground.revision ?? 0,
      legacy: [...life.collection, life.cargo].filter(Boolean),
    }
  }

  inventory() {
    return inventory(this.lab, this.context.cuts, this.context.legacy)
  }

  follow(drive, arrival = false) {
    const distance = drive.trackLength ?? drive.distance
    const previous = this.previous ?? drive.position
    this.previous = { ...drive.position }
    if (distance <= this.moved) return
    // O motor termina o segmento antes de virar. Interpolar aqui evita
    // que o FPS desloque os pontos nas bordas de exclusão de uma amostra.
    const { x, y, z } = drive.position
    while (this.nextProbe <= distance + 1e-8) {
      const t = Math.min(1, (this.nextProbe - this.moved) / (distance - this.moved))
      const px = previous.x + t * (x - previous.x)
      const pz = previous.z + t * (z - previous.z)
      const level = previous.y + t * (y - previous.y)
      const support = this.work.ground.support(px, pz, level)
      if (Number.isFinite(support)) this.sample({ x: px, y: support, z: pz })
      this.nextProbe += 0.32
    }
    if (arrival) this.sample(drive.position)
    this.moved = distance
  }

  sample({ x, y, z }) {
    const point = [x, y, z].map(n => +n.toFixed(2))
    const key = area(point[0], point[2])
    if (this.seen.has(key) || Math.hypot(point[0], point[2]) < 1.15) return
    this.seen.add(key)
    this.points.push(point)
  }

  async flush(pose) {
    if (this.saving) await this.saving
    while (this.points.length) {
      const landing = locationOf(pose)
      const points = this.points.slice(0, 40)
      const { version } = this.lab
      this.saving = this.commit(this.save, { version, points, landing },
        () => recordTrail(this.lab, points, this.context))
      try {
        await this.saving
        this.points.splice(0, points.length)
      } finally {
        this.saving = null
      }
    }
  }

  async commit(save, data, local) {
    const lab = save ? await save(data) : local()
    if (lab?.version !== data.version + 1) throw new Error('Alteração do mundo não confirmada.')
    this.lab = lab
  }

  async excavate(cut, pose) {
    await this.flush(pose)
    const data = { version: this.lab.version, cut, landing: locationOf(pose) }
    await this.commit(this.saveCut, data, () => recordWork(this.lab, cut, this.now()))
  }

  async craft(order, pose) {
    const landing = locationOf(pose)
    const next = recordCraft(this.lab, order, { ...this.context, landing })
    if (!next) return false
    await this.commit(this.saveCraft, { version: this.lab.version, order, landing }, () => next)
    return true
  }
}
