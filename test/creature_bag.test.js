import test from 'node:test'
import assert from 'node:assert/strict'
import { BAG_MAX_KG, BAG_MAX_VOLUME, HAND_MAX_ITEMS, bagLoad, canCarryMore, fitsInBag } from '../public/land.js'
import { MeshBatch, VERTEX_STRIDE, buildWorldMeshes } from '../public/mesh3d.js'
import { emitBackpack3D, emitCreature3D } from '../public/creature3d.js'
import { create, sense } from '../src/world.js'
import { act, advance } from '../src/body.js'
import { requestDecision } from '../src/mind.js'
import { OrbeMotion } from '../public/pose.js'

const noop = () => {}

function emptyWorld(seed = 141) {
  const s = create(seed)
  s.items = []
  s.fauna = []
  s.climateAt = 1e6
  s.organicAt = 1e6
  return s
}

function meshBounds(batch) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity
  for (let i = 0; i < batch.count; i++) {
    const o = i * VERTEX_STRIDE
    const x = batch.data[o],
      y = batch.data[o + 1],
      z = batch.data[o + 2]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  return { minX, maxX, minY, maxY, minZ, maxZ, dx: maxX - minX, dy: maxY - minY, dz: maxZ - minZ }
}

test('Objetos grandes demais não cabem na mala e o limite físico de força (12 kg) bloqueia excesso de peso', () => {
  assert.equal(fitsInBag({ type: 'tronco' }), false)
  assert.equal(fitsInBag({ type: 'placa' }), false)
  assert.equal(fitsInBag({ type: 'pedra', size: 8 }), false)
  assert.equal(fitsInBag({ type: 'pedra', size: 5 }), true)
  assert.equal(fitsInBag({ type: 'fruto', species: 0 }), true)
  assert.equal(fitsInBag({ type: 'bloco_pedra' }), true)
  assert.equal(fitsInBag({ type: 'mala' }), false)

  const s = emptyWorld(142)
  const bigLog = { id: ++s.serial, type: 'tronco', x: s.body.x + 5, y: s.body.y, born: 0 }
  const bigRock = { id: ++s.serial, type: 'pedra', size: 8, composition: 0, x: s.body.x - 5, y: s.body.y, born: 0 }
  s.items.push(bigLog, bigRock)

  act(s, { ato: 'guardar', alvo: 'v' + bigLog.id }, noop)
  act(s, { ato: 'guardar', alvo: 'v' + bigRock.id }, noop)
  assert.equal(s.body.items.length, 0, 'tronco e pedra grande não devem entrar na mala')
  assert.equal(s.items.length, 2, 'objetos grandes permanecem no chão')

  // Enche até perto dos 12 kg com pedras médias (3.2 kg cada -> cabem 3 = 9.6 kg; a 4ª passa para 12.8 kg!)
  const stones = []
  for (let i = 0; i < 4; i++) {
    const b = { id: ++s.serial, type: 'pedra', size: 6, composition: 0, x: s.body.x + 4 + i, y: s.body.y, born: 0 }
    stones.push(b)
    s.items.push(b)
    act(s, { ato: 'guardar', alvo: 'v' + b.id }, noop)
  }
  assert.equal(s.body.items.length, 3, '4 pedras médias de 3,2 kg excedem 12 kg e a 4ª deve ser recusada')
  const load = bagLoad(s.body.items, true)
  assert.ok(load.weightKg <= BAG_MAX_KG)
  assert.ok(load.volumeL <= BAG_MAX_VOLUME)
  assert.match(canCarryMore(s.body.items, stones[3], true).reason, /Pesado demais/)
})

test('Carregar peso na mala aumenta gasto energético, reduz velocidade e deixar_mala/pegar_mala funcionam no mundo físico', () => {
  const lightWorld = emptyWorld(143)
  const heavyWorld = emptyWorld(143)

  // Coloca 3 pedras médias (9,6 kg) + 2 blocos de pedra (1,84 kg) = 11,44 kg na mala do cenário pesado
  heavyWorld.body.items = [
    { id: 901, type: 'pedra', size: 6 },
    { id: 902, type: 'pedra', size: 6 },
    { id: 903, type: 'pedra', size: 6 },
    { id: 904, type: 'bloco_pedra' },
    { id: 905, type: 'bloco_pedra' },
  ]
  const heavyLoad = bagLoad(heavyWorld.body.items, true)
  assert.ok(heavyLoad.energyMult > 2.2, 'mala quase cheia deve mais que dobrar o custo energético')
  assert.ok(heavyLoad.speedMult < 0.72, 'mala pesada deve reduzir a velocidade de caminhada')

  // Ambos caminham para Leste por 8 segundos no mesmo terreno plano
  act(lightWorld, { ato: 'andar', direcao: 'L', passos: 40 }, noop)
  act(heavyWorld, { ato: 'andar', direcao: 'L', passos: 40 }, noop)
  const startLightE = lightWorld.body.energy
  const startHeavyE = heavyWorld.body.energy
  const startLightX = lightWorld.body.x
  const startHeavyX = heavyWorld.body.x
  for (let i = 0; i < 16; i++) {
    advance(lightWorld, 0.5, noop)
    advance(heavyWorld, 0.5, noop)
  }
  const lightDist = lightWorld.body.x - startLightX
  const heavyDist = heavyWorld.body.x - startHeavyX
  const lightDrain = startLightE - lightWorld.body.energy
  const heavyDrain = startHeavyE - heavyWorld.body.energy
  assert.ok(heavyDist < lightDist * 0.85, `pesado (${heavyDist.toFixed(1)}) deve percorrer menos que leve (${lightDist.toFixed(1)})`)
  assert.ok(heavyDrain > lightDrain * 1.45, `pesado (${heavyDrain.toFixed(2)}) deve gastar bem mais energia que leve (${lightDrain.toFixed(2)})`)

  // A mente enxerga deixar_mala como ação disponível quando carrega a mala
  const req = requestDecision(heavyWorld)
  assert.ok(req.body.questions.ato.criteria.deixar_mala, 'deixar_mala deve ser ofertado à consciência')

  // Deixar a mala no chão cria um objeto físico 'mala', zera o esforço e permite carregar até 2 itens leves nas mãos
  act(heavyWorld, { ato: 'deixar_mala' }, noop)
  assert.equal(heavyWorld.body.bagWorn, false)
  assert.equal(heavyWorld.body.items.length, 0)
  const dropped = heavyWorld.items.find((o) => o.type === 'mala')
  assert.ok(dropped, 'deixar_mala deve spawnar objeto físico mala no mundo')
  assert.equal(dropped.items.length, 5)

  // Verifica que a mala no chão gera geometria 3D pelo buildWorldMeshes
  const worldBatch = new MeshBatch(20000)
  const verts = buildWorldMeshes(worldBatch, [dropped], { worldSeed: 143 })
  assert.ok(verts > 200, 'mala deixada no chão deve gerar malha 3D real')

  // Sem a mala, consegue pegar no máximo HAND_MAX_ITEMS (2) frutas leves nas mãos
  for (let i = 0; i < 3; i++) {
    const f = { id: ++heavyWorld.serial, type: 'fruto', species: 0, x: heavyWorld.body.x + 3 + i, y: heavyWorld.body.y, born: 0 }
    heavyWorld.items.push(f)
    act(heavyWorld, { ato: 'guardar', alvo: 'v' + f.id }, noop)
  }
  assert.equal(heavyWorld.body.items.length, HAND_MAX_ITEMS, 'sem mala só cabem 2 itens nas mãos')

  // Ao pegar a mala de volta, recupera todos os itens + itens das mãos!
  const obs = sense(heavyWorld)
  assert.equal(obs.corpo.usandoMala, false)
  const bagEntry = obs.objetos.find((o) => o.mala)
  assert.ok(bagEntry, 'mala deixada no chão deve aparecer nas percepções')
  act(heavyWorld, { ato: 'pegar_mala', alvo: bagEntry.sinal }, noop)
  assert.equal(heavyWorld.body.bagWorn, true)
  assert.ok(!heavyWorld.items.some((o) => o.type === 'mala'), 'mala foi vestida de volta')
  assert.equal(heavyWorld.body.items.length, 7, 'deve juntar os 5 da mala + 2 das mãos')
})

test('Corpo 3D articulado tem postura bípede, sono encolhido orgânico com massa real e mala que cresce com conteúdo', () => {
  // 1) Mala vazia vs mala cheia cresce fisicamente em largura, bojo e altura
  const emptyBag = new MeshBatch(8000)
  emitBackpack3D(emptyBag, 0, 0, 0, 0, 0, 0, 0, [], false)
  const fullBag = new MeshBatch(8000)
  emitBackpack3D(
    fullBag,
    0,
    0,
    0,
    0,
    0,
    0,
    1.0,
    [{ type: 'tabua_madeira' }, { type: 'fruto', species: 0 }],
    false,
  )
  const bEmpty = meshBounds(emptyBag)
  const bFull = meshBounds(fullBag)
  assert.ok(bFull.dy > bEmpty.dy * 1.45, `mala cheia deve ficar bem mais larga (${bFull.dy.toFixed(2)} vs ${bEmpty.dy.toFixed(2)})`)
  assert.ok(bFull.dx > bEmpty.dx * 1.65, `mala cheia deve ficar bem mais bojuda (${bFull.dx.toFixed(2)} vs ${bEmpty.dx.toFixed(2)})`)
  assert.ok(bFull.dz > bEmpty.dz * 1.35, `mala cheia deve crescer em altura (${bFull.dz.toFixed(2)} vs ${bEmpty.dz.toFixed(2)})`)

  // 2) Criatura acordada bípede com braços, pernas e mala nas costas
  const awakeBatch = new MeshBatch(10000)
  const motion = new OrbeMotion()
  const body = {
    x: 0,
    y: 0,
    energy: 90,
    items: [{ type: 'bloco_pedra' }, { type: 'tabua_madeira' }, { type: 'fruto', species: 0 }],
    bagWorn: true,
  }
  emitCreature3D(awakeBatch, body, { ...motion, sleep: 0, speed: 3.0, stridePhase: 1.2, heading: 0.4 }, 1.5, 0)
  const bAwake = meshBounds(awakeBatch)
  assert.ok(awakeBatch.count > 1200, 'criatura 3D articulada deve emitir malha orgânica completa')
  assert.ok(bAwake.dz >= 6.0 && bAwake.dz <= 9.0, `altura bípede realista em corte de porta (~7 unid, got ${bAwake.dz.toFixed(2)})`)

  // 3) Postura de sono encolhida mantém volume e massa 3D orgânica (NUNCA uma panqueca achatada!)
  const sleepBatch = new MeshBatch(10000)
  emitCreature3D(sleepBatch, body, { ...motion, sleep: 1, speed: 0, stridePhase: 0, heading: 0.4 }, 2.0, 0)
  const bSleep = meshBounds(sleepBatch)
  assert.ok(sleepBatch.count > 1200)
  assert.ok(bSleep.dz >= 2.6, `dormindo encolhido deve preservar massa 3D vertical >= 2.6 (got ${bSleep.dz.toFixed(2)})`)
  assert.ok(bSleep.dx >= 3.5 || bSleep.dy >= 3.5, 'corpo deitado encolhido estende-se horizontalmente no chão')
})
