import { boreStep, chamber, entrance, surface } from './subsoil.js'
import { Drive } from './motion.js'
import { Passage } from './navigation.js'
import { cutCount } from './deposits.js'

const lastCut = cutCount - 1
const firstCut = soil => {
  let i = 0
  while (i <= lastCut && soil.has(boreStep(i))) i++
  return i
}

// Os objetivos definem onde investigar. O planejador decide como chegar.
// Só é possível escavar a partir da posição efetivamente alcançada.
export class Expedition {
  constructor(soil, rocks, onCut = () => {}, fieldwork, landing) {
    this.soil = soil
    this.fieldwork = fieldwork
    this.onCut = onCut
    this.passage = new Passage(soil.ground, rocks)
    this.origin = this.point(0, 0)
    this.drive = new Drive(this.passage, this.origin, 2.6, landing)
    // O roteiro usa o que voltou à margem. Nenhum destino depende da
    // localização de um mineral que o orbe ainda não observou.
    const objective = fieldwork?.objective ?? 'bank'
    if (objective === 'home') {
      const { x, z } = this.drive.position
      if (Math.hypot(x, z) > 0.05) this.go('return', this.origin)
      else this.phase = 'home'
      return
    }
    this.nextSurvey = objective === 'tunnel' ? 1 : Infinity
    if (objective === 'bank') this.go('mineral', this.point(3.8, -6.4), 0.59)
    else this.go('approach', this.point(entrance.x, entrance.z))
  }

  point(x, z, y = surface(x, z)) {
    return { x, z, y: this.soil.ground.support(x, z, y) }
  }

  go(phase, goal, speed) {
    this.phase = phase
    this.drive.navigate(goal, speed)
  }

  observe(station) {
    this.station = station
    this.phase = 'sample'
  }

  explore() {
    if (this.phase !== 'sample') return
    if (this.fieldwork?.life.cargo || this.station === 'cavern') this.go('return', this.origin)
    else if (this.station === 'tunnel') this.descend()
    else this.go('approach', this.point(entrance.x, entrance.z))
  }

  descend() {
    // Paradas a cada dois metros no levantamento do túnel. Também
    // funcionam quando o orbe volta por uma galeria já escavada.
    const next = firstCut(this.soil)
    this.index = Math.min(next, this.nextSurvey)
    this.inspectCut = this.index < next
    if (this.index > lastCut) {
      this.go('cavern', this.point(chamber.x, chamber.z, -1.55), 0.82)
      return
    }
    const cut = boreStep(this.index)
    const goal = this.point(cut.x, cut.z, Math.max(cut.limit, cut.y))
    this.go('ramp', goal, 0.61)
  }

  drill(dt) {
    const cut = boreStep(this.index)
    if (this.drive.turnTo(Math.PI / 2, dt) > 0.01) return
    this.elapsed += dt
    if (this.elapsed < 0.34) return
    const p = this.drive.position
    if (Math.hypot(p.x - cut.x, p.z - cut.z) > 0.05 || Math.abs(p.y - Math.max(cut.y, cut.limit)) > 0.13) {
      this.phase = 'blocked'
      return
    }
    this.phase = 'saving'
    this.pending = this.soil
      .dig(cut)
      .then(dirty => {
        this.onCut(dirty)
        this.descend()
      })
      .catch(error => {
        this.error = error
        this.phase = 'blocked'
      })
  }

  advance(dt) {
    if (!(dt > 0)) return
    if (this.phase === 'drill') return this.drill(Math.min(dt, 0.08))
    this.drive.advance(dt)
    if (this.drive.state !== 'arrived') return
    switch (this.phase) {
      case 'mineral':
        this.observe('bank')
        break
      case 'approach':
        this.descend()
        break
      case 'ramp':
        if (this.inspectCut) {
          this.nextSurvey += 5
          this.observe('tunnel')
          break
        }
        this.elapsed = 0
        this.phase = 'drill'
        break
      case 'cavern':
        if (this.fieldwork) {
          this.observe('cavern')
          break
        }
        this.phase = 'survey'
        this.elapsed = 0
        break
      case 'survey':
        this.elapsed += dt
        if (this.elapsed >= 3) this.go('return', this.origin)
        break
      case 'return':
        this.phase = 'home'
        break
    }
  }
}
