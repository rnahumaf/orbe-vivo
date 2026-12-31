import { Drive } from './motion.js'
import { excavate, survey } from './channel.js'
import { Passage } from './navigation.js'
import { chassis } from './chassis.js'
import { gripState } from './grip.js'
import { workSite, recordCraft, afterBuilding } from './workshop.js'
import { locationOf } from './checkpoints.js'
import { sensorWidth, sensorHeight } from './exposure.js'
import { smooth } from './valley.js'
import { boreStep } from './subsoil.js'
import { cutCount } from './deposits.js'
import { validCall } from './protocol.js'
import { Collector } from './collector.js'
import { climate, dayDuration } from './planet.js'
import { chart, cutIndex, destination, photo, readings, terrainReport, thermalMap } from './sensors.js'

const rad = Math.PI / 180
const cruisingTilt = -0.065
const failure = erro => ({ ok: false, erro })
const success = data => ({ ok: true, ...data })
const near = (p, cut) =>
  Math.hypot(p.x - cut.x, p.z - cut.z) < 0.05 && Math.abs(p.y - Math.max(cut.y, cut.limit)) < 0.13

// Cada ordem termina com uma leitura. O relógio é o do mundo 3D, inclusive
// durante um giro ou o curso do braço. A rede nunca avança a simulação.
export class Actuators {
  constructor(soil, land, work, expose, landing, laboratory) {
    this.busy = false
    this.soil = soil
    this.world = {
      ground: soil.ground,
      geology: land.geology,
      blockers: land.blockers,
      weather: land.weather ?? climate(dayDuration / 2),
    }
    this.rebuild = land.rebuild
    this.work = work
    this.expose = expose
    this.passage = new Passage(soil.ground, land.blockers)
    this.drive = new Drive(this.passage, { x: 0, y: soil.ground.support(0, 0, 0.29), z: 0 }, 2.6, landing)
    this.chassis = chassis(soil.ground)
    this.pose = this.chassis.follow(this.drive)
    this.collector = new Collector(work, land.geology, laboratory)
    this.work.collector = this.collector
    for (const site of this.collector.lab.placed ?? []) this.addStructure(site, false)
    if (this.collector.lab.placed?.length) this.passage.setRocks(this.world.blockers)
    Object.assign(this.pose, this.drive.visor ?? { tilt: cruisingTilt })
    this.recenter = true
  }

  advance(dt) {
    if (dt > 0) {
      this.soil.water?.advance(dt)
      this.step?.(Math.min(0.08, dt))
      if (this.recenter) {
        const ease = 1 - Math.exp(-dt * 4.8)
        this.pose.tilt += (cruisingTilt - this.pose.tilt) * ease
        this.pose.gaze -= this.pose.gaze * ease
      }
    }
    return this.chassis.follow(this.drive)
  }

  until(step) {
    return new Promise(resolve => {
      this.step = dt => {
        if (!step(dt)) return
        this.step = undefined
        resolve()
      }
    })
  }

  animate(seconds, update = () => {}) {
    let elapsed = 0
    return this.until(dt => {
      elapsed += dt
      update(Math.min(1, elapsed / seconds))
      return elapsed >= seconds
    })
  }

  evidence() {
    const p = this.drive.position
    return {
      posicao: [p.x, p.y, p.z],
      agua: this.soil.ground.water?.report(),
      relevo: { cortes: cutIndex(this.soil) },
      pinca: gripState(this.pose),
    }
  }

  async observe(encode = photo) {
    if (this.busy) throw new Error('Instrumento ocupado.')
    const { pose, work, world } = this
    const revision = world.ground.revision
    const memory = work.life.revision
    const frame = await this.expose(pose)
    if (revision !== world.ground.revision || memory !== work.life.revision) throw new Error('Leitura vencida.')
    this.plan = work.plan(frame, {})
    const sensors = readings(this, this.plan)
    await chart(this, sensors)
    // Conservar o enquadramento pedido até a exposição. Enquanto a IA
    // decide, o visor já pode acompanhar o caminho de novo.
    this.recenter = true
    const channel = survey(world.ground)?.sugestao
    return { sensors, image: await encode(frame), ...(channel && { channel }) }
  }

  async execute(call, interrupted = () => false) {
    if (!validCall(call)) return failure('ordem_invalida')
    if (this.busy) return failure('ocupado')
    const { work, world, plan, drive } = this
    if (
      !plan ||
      plan.revision !== world.ground.revision ||
      plan.memory !== work.life.revision ||
      Math.hypot(
        plan.origin.x - drive.position.x,
        plan.origin.y - drive.position.y,
        plan.origin.z - drive.position.z,
      ) > 0.04
    )
      return failure('leitura_vencida')
    this.busy = true
    this.plan = undefined
    try {
      return await this.run(call, plan, interrupted)
    } finally {
      this.busy = false
      if (call.name !== 'visao') this.recenter = true
      Object.assign(this.pose, {
        grip: 0,
        release: false,
        focus: 0,
        scan: 0,
        drilling: 0,
        building: undefined,
        aim: undefined,
      })
    }
  }

  async run({ name, args }, plan, interrupted) {
    const { pose, drive } = this
    const { modo, valor } = args
    switch (name) {
      case 'esperar':
        await this.animate(args.segundos)
        return success({ segundos: args.segundos })
      case 'visao':
        await this.look(args.pan * rad, args.inclinacao * rad)
        return success({ largura: sensorWidth, altura: sensorHeight })
      case 'temperatura':
        return success(thermalMap(this.world, pose, args.passo))
      case 'inventario': {
        this.inspected = this.collector.inventory()
        return success({ inventario: structuredClone(this.inspected) })
      }
      case 'conectar': {
        const state = survey(this.soil.ground)
        if (state?.chegouAoCanion || (state?.passagemAberta && state.direcao)) return success({ agua: this.soil.water.report() })
        return state?.sugestao ? excavate(this, state.sugestao) : failure('sem_passagem_segura')
      }
      case 'movimento':
        if (modo === 'girar') {
          const heading = drive.heading + valor * rad
          await this.until(dt => drive.turnTo(heading, dt) < 0.001)
        } else if (modo !== 'ler') {
          drive.roll(modo === 'recuar' ? -valor : valor)
          return this.travel()
        }
        return success(terrainReport(pose, this.world, this.passage))
      case 'navegar':
        return this.go(args.x, args.z)
      case 'percorrer': {
        let destinos = 0
        const start = drive.distance
        const bloqueados = [], etapas = []
        const report = () => ({ destinos, etapas, metros: Math.round((drive.distance - start) * 100) / 100 })
        for (const [i, point] of args.pontos.entries()) {
          const leg = await this.go(point.x, point.z)
          etapas.push([point.x, point.z, leg.ok ? 'chegou' : leg.erro])
          if (leg.ok) destinos++
          else bloqueados.push([point.x, point.z])
          if (interrupted() && i + 1 < args.pontos.length)
            return { ok: !bloqueados.length, ...report(), bloqueados, interrompido: true }
        }
        return bloqueados.length
          ? { ...failure('passagem_bloqueada'), ...report(), bloqueados }
          : success(report())
      }
      case 'escavar':
        return this.dig(args.trechos)
      case 'cavar':
        return excavate(this, args)
      case 'pinca':
        return this.build(args)
    }
  }

  async look(pan, tilt) {
    const { pose } = this
    this.recenter = false
    const { gaze, tilt: from } = pose
    const duration = Math.max(0.23, Math.abs(pan - gaze) / 2.3, Math.abs(tilt - from) / 1.7)
    await this.animate(duration, t => {
      pose.gaze = gaze + (pan - gaze) * smooth(0, 1, t)
      pose.tilt = from + (tilt - from) * smooth(0, 1, t)
    })
  }

  async travel() {
    const { drive } = this,
      start = drive.distance
    await this.until(dt => {
      drive.advance(dt)
      const done = drive.state === 'blocked' || drive.state === 'arrived'
      this.collector.follow(drive, done)
      return done
    })
    await this.collector.flush(this.pose)
    const metros = Math.round((drive.distance - start) * 100) / 100
    return drive.state === 'arrived' ? success({ metros }) : { ...failure('passagem_bloqueada'), metros }
  }

  async go(x, z) {
    const { soil, drive, pose } = this
    const goal = destination(soil, x, z)
    if (!goal) return failure('sem_apoio')
    if (!Number.isFinite(this.passage.contact(x, z, goal.y))) return failure('destino_inviavel')
    pose.phase = x < drive.position.x ? 'return' : 'travel'
    this.recenter = true
    drive.navigate(goal, goal.onRamp ? 0.72 : 1.06)
    return this.travel()
  }

  async dig(count) {
    const { soil, drive, pose } = this
    let i = cutIndex(soil)
    if (i === cutCount) return failure('rampa_concluida')
    if (!near(drive.position, boreStep(i))) return failure('fora_da_frente_de_corte')
    const start = i
    await this.look(0, -0.32)
    while (i < cutCount && i - start < count) {
      const cut = boreStep(i)
      if (!near(drive.position, cut)) break
      await this.until(dt => drive.turnTo(Math.PI / 2, dt) < 0.01)
      await this.animate(0.44, t => {
        pose.drilling = smooth(0, 0.2, t)
      })
      const dirty = await soil.dig(cut)
      this.rebuild(dirty)
      pose.drilling = 0
      i++
      if (i < cutCount) {
        const next = boreStep(i)
        drive.navigate({ x: next.x, z: next.z, y: Math.max(next.limit, next.y) }, 0.61)
        if (!(await this.travel()).ok) return { ...failure('avanco_bloqueado'), cortes: i - start }
      }
    }
    return success({ cortes: i - start, concluida: i === cutCount })
  }

  addStructure([id, x, y, z], refresh = true) {
    if (id === 'mosaico') return
    this.world.blockers.push({ x, z, bottom: y - 0.02, top: y + 0.21, radius: 0.135 })
    if (refresh) this.passage.setRocks(this.world.blockers)
  }

  async build({ modo, objeto }) {
    const { pose, collector, world } = this
    const install = modo === 'instalar'
    const known = this.inspected
    if (!known || !(install ? known.objetos[objeto] : known.podeFabricar.includes(objeto)))
      return failure('consulte_inventario')
    const landing = locationOf(pose)
    const [x, , z] = workSite(landing)
    const floor = world.ground.support(x, z, pose.center.y)
    const order = install ? { modo, objeto, floor } : { modo, objeto }
    if (install && (!Number.isFinite(floor) || world.ground.water?.unsafe(x, floor, z) ||
        world.blockers.some(b => b.top > floor && (b.bottom ?? b.top - 2 * b.radius) < floor + 0.24 &&
          Math.hypot(x - b.x, z - b.z) < b.radius + 0.15))) return failure('sem_espaco')
    if (!recordCraft(collector.lab, order, { ...collector.context, landing }))
      return failure(install ? 'sem_espaco' : 'consulte_inventario')
    const count = objeto === 'mureta' ? 2 : 1
    pose.release = true
    pose.phase = 'build'
    await this.look(0, -0.55)
    for (let layer = 0; layer < count; layer++) {
      pose.building = { objeto, layer }
      pose.aim = { x, y: (install ? floor : pose.center.y + 0.17) + 0.04 + layer * 0.078, z }
      await this.animate(1.6, t => {
        pose.focus = smooth(0, 0.24, t) * smooth(1, 0.85, t)
        pose.grip = t
      })
    }
    if (!await collector.craft(order, pose)) return failure('consulte_inventario')
    if (install) this.addStructure(collector.lab.placed.at(-1))
    this.inspected = afterBuilding(known, order)
    return success({ modo, objeto })
  }
}
