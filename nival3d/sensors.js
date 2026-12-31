import { rawExposure, validJpeg, sensorWidth, sensorHeight } from './exposure.js'
import { telemetry } from './optics.js'
import { gripState } from './grip.js'
import { offset } from './earthworks.js'
import { species } from './mineralogy.js'
import { boreStep, entrance, chamber, surface } from './subsoil.js'
import { chamberOpens, cutCount } from './deposits.js'
import { lorebook } from './lorebook.js'
import { atmosphere, soilTemperature } from './planet.js'

const round = n => Math.round(n * 100) / 100
const degrees = a => Math.round((Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI)
const srgb = Uint8ClampedArray.from({ length: 256 }, (_, c) =>
  c <= 0.0031308 * 255 ? 12.92 * c : 255 * (1.055 * (c / 255) ** (1 / 2.4) - 0.055),
)

// O único buffer exportado é o alvo WebGL do visor. A imagem final da
// tela, o rádio e a câmera do espectador nunca entram nesta leitura.
let capture
function cameraCanvas() {
  const canvas = document.createElement('canvas')
  canvas.width = sensorWidth
  canvas.height = sensorHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  return { canvas, ctx, pixels: ctx.createImageData(sensorWidth, sensorHeight) }
}

function convert({ rgba, width, height }, dest, channels) {
  if (width !== sensorWidth || height !== sensorHeight || rgba.length !== width * height * 4)
    throw new RangeError('Leitura incompleta do visor.')
  let out = 0
  for (let y = height - 1; y >= 0; y--) {
    for (let i = y * width * 4; i < (y + 1) * width * 4; i += 4) {
      for (let c = 0; c < 3; c++) dest[out++] = srgb[rgba[i + c]]
      if (channels === 4) dest[out++] = 255
    }
  }
}

export function pixelPhoto(frame) {
  const rgb = new Uint8Array(sensorWidth * sensorHeight * 3)
  convert(frame, rgb, 3)
  return rawExposure(rgb)
}

export function photo(frame) {
  try {
    capture ??= cameraCanvas()
    if (capture) {
      const { canvas, ctx, pixels } = capture
      convert(frame, pixels.data, 4)
      ctx.putImageData(pixels, 0, 0)
      const encoded = canvas.toDataURL('image/jpeg', 0.8)
      if (validJpeg(encoded)) return encoded
    }
  } catch {
    capture = undefined
  }
  return pixelPhoto(frame)
}

export function temperature({ ground, geology, weather }, p) {
  const column = geology.at(p.x, p.z)
  return round(soilTemperature(weather, column, p.y, ground.covered(p.x, p.y + 0.2, p.z)))
}

export function thermalMap(world, pose, step) {
  const { ground, blockers } = world,
    p = pose.center
  const dx = Math.sin(pose.heading),
    dz = Math.cos(pose.heading)
  function sample(a, b) {
    const x = p.x + step * (a * dx + b * dz),
      z = p.z + step * (a * dz - b * dx)
    const y = ground.support(x, z, p.y, 0.08)
    if (!Number.isFinite(y)) return null
    const count = Math.ceil(Math.hypot(x - p.x, z - p.z) / 0.08)
    for (let i = 1; i < count; i++) {
      const t = i / count
      const u = p.x + (x - p.x) * t,
        v = p.z + (z - p.z) * t,
        h = p.y + 0.66 + (y - p.y - 0.66) * t
      if (
        ground.air(u, h, v) <= 0 ||
        blockers.some(
          r =>
            r.top >= h &&
            (r.bottom ?? r.top - r.radius * 2) <= h &&
            (r.x - u) ** 2 + (r.z - v) ** 2 <= r.radius ** 2,
        )
      )
        return null
    }
    return temperature(world, { x, y, z })
  }
  return {
    passoM: step,
    ordem: 'linhas de 4 passos à frente até o chassi, colunas da esquerda à direita, null sem leitura',
    soloC: [4, 3, 2, 1, 0].map(a => [2, 1, 0, -1, -2].map(b => sample(a, b))),
  }
}

export function cutIndex(soil) {
  let i = 0
  while (i < cutCount && soil.has(boreStep(i))) i++
  return i
}

export function destination(soil, x, z) {
  const i = cutIndex(soil)
  const onRamp = i > 0 && x >= entrance.x && x <= boreStep(i).x + 0.2 && Math.abs(z - entrance.z) < 1
  const cut = boreStep((x - entrance.x) / 0.4)
  const ground = soil.ground
  let level = onRamp ? Math.max(cut.y, cut.limit) : x >= 15 && i >= chamberOpens ? -1.62 :
    ground.works?.length ? ground.topAt(x, z) : surface(x, z)
  for (const work of ground.works ?? []) {
    if (work.modo !== 'tunel') continue
    const { distance, t } = offset(work, x, z)
    if (distance < work.largura / 2) level = work.fundo1 + t * (work.fundo2 - work.fundo1)
  }
  const y = soil.ground.support(x, z, level)
  return Number.isFinite(y) ? { x, y, z, onRamp } : null
}

function landmarks(soil) {
  const i = cutIndex(soil)
  const map = { capsula: [0, 0], margem: [3.8, -6.4], passagem: [7.2, -3.1], entrada: [entrance.x, entrance.z] }
  if (i < cutCount) map.frenteDeCorte = [round(boreStep(i).x), entrance.z]
  if (i >= chamberOpens) map.gruta = [chamber.x, chamber.z]
  return map
}

// Dividir a busca para não prender o renderizador durante o cálculo da carta.
export async function chart(hardware, sensors) {
  const { passage, drive, soil } = hardware
  const from = drive.position
  const routes = {}
  let deadline = performance.now() + 2
  async function cost(x, z) {
    const goal = destination(soil, x, z)
    if (!goal) return null
    const search = passage.route(from, goal)
    let step
    do {
      if (performance.now() > deadline) {
        if (globalThis.scheduler?.yield) await globalThis.scheduler.yield()
        else await new Promise(resolve => setTimeout(resolve, 0))
        deadline = performance.now() + 2
      }
      step = search.next()
    } while (!step.done)
    if (!step.value) return null
    let length = 0, previous = from
    for (const point of step.value) {
      length += Math.hypot(point.x - previous.x, point.y - previous.y, point.z - previous.z)
      previous = point
    }
    return round(length)
  }
  for (const [name, point] of Object.entries(sensors.marcosXZ)) routes[name] = await cost(...point)
  const exits = []
  for (const [x, z] of sensors.relevo.saidasXZ) {
    const length = await cost(x, z)
    if (length !== null && length >= 0.6) exits.push([x, z])
  }
  sensors.relevo.saidasXZ = exits
  sensors.relevo.rotasM = routes
  sensors.relevo.cortes = cutIndex(soil)
}

export function terrainReport(pose, world, passage) {
  const { ground, blockers } = world
  const p = pose.center
  function corridor(angle) {
    const a = pose.heading + angle
    let end = p
    for (let cm = 10; cm <= 300; cm += 10) {
      const next = passage.trace(end, p.x + (Math.sin(a) * cm) / 100, p.z + (Math.cos(a) * cm) / 100)
      if (!next) break
      end = next
    }
    return { livreM: round(Math.hypot(end.x - p.x, end.z - p.z)), desnivelM: round(end.y - p.y) }
  }
  // Projetar no mapa apenas retas em que o casco inteiro tem apoio.
  // O orbe pode escolher uma saída lateral sem girar para sondar cada uma.
  const saidasXZ = []
  let frente, re
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4
    const path = corridor(angle)
    if (!i) frente = path
    if (i === 4) re = path
    if (path.livreM < 0.7) continue
    const d = path.livreM - 0.08
    const x = round(p.x + Math.sin(pose.heading + angle) * d)
    const z = round(p.z + Math.cos(pose.heading + angle) * d)
    if (passage.trace(p, x, z, true) && passage.trace(p, x, z)) saidasXZ.push([x, z])
  }
  return { ...telemetry(pose, ground, blockers), frente, re, saidasXZ }
}

export function observedTargets(plan, work) {
  const sites = new Map(work.exposed.map(o => [o.id, o]))
  return plan.targets.flatMap(({ id, x, y, rgb, pixels }) => {
    const site = sites.get(id)
    if (!site) return []
    // A gruta existe antes de abrir a passagem. Uma etiqueta isolada do
    // visor não pode identificar uma inclusão através de rocha maciça.
    const from = plan.origin
    const dx = site.x - from.x, dy = site.y - from.y - 0.66, dz = site.z - from.z
    const steps = Math.ceil(Math.hypot(dx, dy, dz) / 0.1)
    for (let i = 1; i < steps; i++) {
      const t = i / steps
      if (work.ground.air(from.x + dx * t, from.y + 0.66 + dy * t, from.z + dz * t) < -0.04) return []
    }
    return [{ id, x, y, rgb, pixels, mineral: species[site.shape.kind].name }]
  })
}

export function readings(hardware, plan) {
  const { pose, world, work, passage, soil } = hardware
  const { life } = work,
    p = pose.center
  const soilView = world.geology.material(p.x, p.y, p.z)
  return {
    posicao: [round(p.x), round(p.y), round(p.z)],
    rumo: degrees(pose.heading),
    marcosXZ: landmarks(soil),
    agua: soil.ground.water?.report(),
    relevo: terrainReport(pose, world, passage),
    ambiente: atmosphere(world.weather, world.geology.at(p.x, p.z), p.y),
    soloC: temperature(world, p),
    pinca: gripState(pose),
    visao: {
      pan: degrees(pose.gaze), inclinacao: degrees(pose.tilt),
      solo: { substrato: soilView.host, minerais: soilView.minerals },
      alvos: observedTargets(plan, work),
    },
    caderno: { desejoInicial: lorebook.wishes[life.wish] },
  }
}
