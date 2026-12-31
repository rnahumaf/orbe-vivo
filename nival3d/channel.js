import { Passage } from './navigation.js'
import { earthwork, cm, offset, workLimit } from './earthworks.js'
import { spacing, width, xAt, zAt } from './subsoil.js'

// Procurar o colo com menos material entre a margem original e a ravina.
// O motor cuida da geometria. O Orbe vê a água seguir seu curso.
export function survey(ground) {
  const water = ground.water
  if (!water) return
  const state = water.report()
  if (water.reached || (water.hasPath && water.flow > 0) || ground.works.length >= workLimit) return state
  const banks = new Map()
  for (const n of water.shore) {
    const z = cm(zAt(Math.floor(n / width))), x = cm(xAt(n % width))
    if (z < -11 || z > -6 || x < (banks.get(z) ?? 0)) continue
    banks.set(z, x)
  }
  let best = Infinity
  for (const [z, x] of banks) {
    let end = 5.8
    while (end < 8.6 && ground.topAt(end, z) >= -0.65) end += spacing
    if (end >= 8.6) continue
    const cut = earthwork({ modo: 'canal', x1: x - 0.6, z1: z, x2: end + 0.2, z2: z,
      fundo1: water.source.head - 0.23, fundo2: water.source.head - 0.42, largura: 1.25 })
    if (!cut) continue
    let volume = 0
    for (let u = x; u < end; u += spacing) {
      const floor = cut.fundo1 + (cut.fundo2 - cut.fundo1) * (u - cut.x1) / (cut.x2 - cut.x1)
      volume += Math.max(0, ground.topAt(u, z) - floor) * spacing * cut.largura
    }
    if (volume < best) {
      state.sugestao = cut
      best = volume
    }
  }
  return state
}

function *stations(cut, ground, start) {
  const { x1, z1, x2, z2, fundo1, fundo2, largura } = cut
  const length = Math.hypot(x2 - x1, z2 - z1)
  const dx = (x2 - x1) / length, dz = (z2 - z1) / length
  if (offset(cut, start.x, start.z).distance > largura / 2 + 0.75) yield start
  for (const side of [1, -1]) {
    for (const slide of [0, -0.5, 0.5, -1, 1]) {
      for (const gap of [0.95, 1.35, 1.75]) {
        const reach = side * (largura / 2 + gap)
        const x = cm((x1 + x2) / 2 - dz * reach + dx * slide)
        const z = cm((z1 + z2) / 2 + dx * reach + dz * slide)
        yield { x, z, y: ground.support(x, z, ground.topAt(x, z)) }
      }
    }
    const x = cm((side === 1 ? x1 : x2) - side * (largura / 2 + 0.9) * dx)
    const z = cm((side === 1 ? z1 : z2) - side * (largura / 2 + 0.9) * dz)
    yield { x, z, y: ground.support(x, z, side === 1 ? fundo1 : fundo2) }
  }
}

// Testar a ida no terreno intacto e a volta com o vale já inundado.
// O gerador compartilha o orçamento de quadro da navegação.
function *approach(hardware, cut, draft) {
  const { world, passage, drive } = hardware
  draft.water = world.ground.water.preview(draft)
  const after = new Passage(draft, world.blockers)
  const base = { x: 0, z: 0, y: draft.support(0, 0, 0.29) }
  const { x1, z1, x2, z2, fundo1, fundo2 } = cut
  for (const site of stations(cut, world.ground, drive.position)) {
    const { x, y, z } = site
    if (!Number.isFinite(y) || Math.hypot(x - x1, z - z1, y - fundo1) > 5 ||
        Math.hypot(x - x2, z - z2, y - fundo2) > 5) continue
    const support = after.contact(x, z, y, true)
    if (!Number.isFinite(support) || Math.abs(support - y) > 0.025) continue
    if (!(yield* passage.route(drive.position, site))) continue
    if (yield* after.route(site, base)) return site
  }
}

export async function excavate(hardware, input) {
  const { drive, pose, soil, collector, passage, world } = hardware
  const fail = erro => ({ ok: false, erro })
  const cut = earthwork(input)
  if (!cut) return fail('corte_invalido')
  if (soil.ground.works.length >= workLimit) return fail('limite_de_cortes')
  const plan = soil.ground.planCut(cut)
  if (!plan.removed) return fail('sem_material')
  const search = approach(hardware, cut, plan.draft)
  let step
  await hardware.until(() => {
    const deadline = performance.now() + 2
    do step = search.next()
    while (!step.done && performance.now() < deadline)
    return step.done
  })
  const site = step.value
  if (!site) return fail('sem_posto_seguro')
  if (site !== drive.position) {
    pose.phase = 'travel'
    drive.navigate(site, 1.06)
    const result = await hardware.travel()
    if (!result.ok) return result
  }
  const { x1, z1, x2, z2, fundo1, fundo2 } = cut
  const heading = Math.atan2((x1 + x2) / 2 - site.x, (z1 + z2) / 2 - site.z)
  await hardware.until(dt => drive.turnTo(heading, dt) < 0.01)
  pose.phase = 'drill'
  await hardware.look(0, -0.41)
  await hardware.animate(1 + Math.hypot(x2 - x1, z2 - z1) * 0.52, t => {
    const x = x2 + (x1 - x2) * t, z = z2 + (z1 - z2) * t
    const y = cut.modo === 'tunel' ? fundo2 + (fundo1 - fundo2) * t + 0.72 : soil.ground.topAt(x, z)
    pose.cutTarget = { x, z, y }
    pose.drilling = 1
  })
  pose.drilling = 0
  pose.cutTarget = undefined
  await collector.excavate(cut, pose)
  const dirty = plan.apply()
  soil.water.rebuild(soil.ground)
  hardware.rebuild(dirty)
  passage.setRocks(world.blockers)
  if (soil.water.hasPath && !soil.water.reached) {
    let elapsed = 0
    await hardware.until(dt => (elapsed += dt) >= 12 || soil.water.reached || soil.water.sleeping)
  }
  return { ok: true, agua: soil.water.report() }
}
