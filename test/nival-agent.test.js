import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { inflateSync } from 'node:zlib'
import { pixelPhoto } from '../nival3d/sensors.js'
import { visorImage } from '../nival3d/exposure-png.mjs'
import { validRaw } from '../nival3d/exposure.js'
import { Actuators } from '../nival3d/actuators.js'
import { Collector } from '../nival3d/collector.js'
import { emptyLab, recordTrail, recordWork, resources, area } from '../nival3d/laboratory.js'
import { inventory, recordCraft } from '../nival3d/workshop.js'
import { survey } from '../nival3d/channel.js'
import { climate, soilTemperature, dayDuration } from '../nival3d/planet.js'
import { Autonomy } from '../nival3d/autonomy.js'
import { consult } from '../nival3d/agent-server.mjs'
import { localPilot } from '../nival3d/local-agent.mjs'
import { locationOf, worldBook } from '../nival3d/checkpoints.js'
import { Drive } from '../nival3d/motion.js'
import { dailyLimit, reflect, reflectionRequest, reserve } from '../nival3d/reflection.mjs'
import { bytes, contextLimit, outputLimit } from '../nival3d/working-memory.mjs'
import { Fieldwork } from '../nival3d/fieldwork.js'
import { Geology } from '../nival3d/geology.js'
import { birth } from '../nival3d/journal.js'
import { soilStore } from '../nival3d/excavation.js'
import { parseDecision, tools, validCall } from '../nival3d/protocol.js'
import { chamberOpens, cutCount, deposits, requiredCuts } from '../nival3d/deposits.js'
import { boreStep, chamber } from '../nival3d/subsoil.js'
import { commitment, completed } from '../nival3d/commitments.js'
import { experience, newLife } from '../nival3d/story.js'
import { journey } from '../nival3d/journey.js'

function body() {
  const soil = soilStore([], async () => {})
  let life = birth()
  const work = new Fieldwork(
    soil.ground,
    {
      async change(f) {
        const next = structuredClone(life)
        f(next)
        next.revision++
        life = next
        return next
      },
    },
    life,
  )
  const land = { blockers: [], geology: new Geology(), rebuild: () => {} }
  return new Actuators(soil, land, work, pose => ({
    origin: { x: pose.center.x, y: pose.center.y, z: pose.center.z },
    targets: [],
  }))
}
async function perform(hardware, name, args) {
  await hardware.observe(() => null)
  const pending = hardware.execute({ name, args })
  for (let t = 0; t < 2000 && hardware.busy; t++) {
    hardware.advance(0.05)
    await Promise.resolve()
  }
  assert.equal(hardware.busy, false)
  return pending
}

test('cavar aproxima o chassi, aguarda água no cânion e deixa a cápsula acessível', async () => {
  const h = body()
  const sensors = h.evidence()
  const cut = survey(h.soil.ground).sugestao
  const goal = commitment('canal', { objetivo: 'conectar' }, sensors)
  assert.equal(completed(goal, sensors), false)
  assert.equal(completed(goal, { ...sensors, agua: { passagemAberta: true } }), false)
  assert.equal((await perform(h, 'cavar', { ...cut, x1: 0, z1: 0 })).erro, 'ordem_invalida')
  const result = await perform(h, 'conectar', {})
  assert.equal(result.ok, true)
  assert.deepEqual(result.agua, { passagemAberta: true, chegouAoCanion: true, direcao: 'do lago para o cânion' })
  assert.ok(h.soil.water.flow > 0 && h.soil.water.canyonVolume > 0)
  assert.equal(result.corte, undefined)
  assert.deepEqual(h.evidence().agua, result.agua)
  assert.ok((await perform(h, 'conectar', {})).ok)
  assert.equal(completed(goal, h.evidence()), true)
  assert.equal(h.evidence().relevo.cortes, 0)
  assert.equal(h.soil.ground.works.length, 1)
  assert.equal(h.collector.lab.works.length, 1)
  assert.equal((await perform(h, 'cavar', cut)).erro, 'sem_material')
  assert.ok(Number.isNaN(h.passage.contact(3.8, cut.z1, -0.32)))
  assert.ok((await perform(h, 'navegar', { x: 0, z: 0 })).ok)
  assert.equal(h.collector.lab.works.length, 1)
  assert.ok(h.collector.lab.areas.length > 0)
})

test('uma falha de gravação deixa terreno, colisão e água intactos', async () => {
  const h = body()
  const { ground, water } = h.soil
  const cut = survey(ground).sugestao
  const previous = ground.topAt(4, cut.z1)
  h.collector.saveCut = async () => { throw new Error('Conflito de versão') }
  await assert.rejects(perform(h, 'cavar', cut), /Conflito de versão/)
  assert.equal(ground.topAt(4, cut.z1), previous)
  assert.equal(ground.revision, 0)
  assert.equal(ground.works.length, 0)
  assert.equal(water.hasPath, false)
  assert.equal(water.transferred, 0)
})

test('a ré gira as rodas no sentido contrário, respeita o relevo e não muda a direção do visor', async () => {
  const h = body()
  const origin = { ...h.drive.position },
    heading = h.drive.heading
  assert.equal((await perform(h, 'movimento', { modo: 'avancar', valor: 0.4 })).ok, true)
  assert.equal((await perform(h, 'movimento', { modo: 'recuar', valor: 0.4 })).ok, true)
  assert.ok(Math.hypot(h.pose.center.x - origin.x, h.pose.center.z - origin.z) < 0.001)
  assert.ok(h.pose.distance >= 0.8 && Math.abs(h.pose.rolling) < 0.001)
  assert.equal(h.pose.heading, heading)
  h.passage.setRocks([{ x: origin.x + Math.sin(heading), z: origin.z + Math.cos(heading), top: 1, radius: 0.32 }])
  assert.equal((await perform(h, 'movimento', { modo: 'avancar', valor: 2 })).erro, 'passagem_bloqueada')
  assert.equal((await perform(h, 'movimento', { modo: 'girar', valor: -90 })).ok, true)
  assert.ok(Math.abs(h.pose.heading - heading + Math.PI / 2) < 0.001)
  assert.ok((await perform(h, 'movimento', { modo: 'ler', valor: 0 })).frente)
})

test('o visor identifica os minerais, a mochila é privada e a pinça só constrói', async () => {
  const h = body()
  assert.equal((await perform(h, 'escavar', { trechos: 4 })).erro, 'fora_da_frente_de_corte')
  const move = await perform(h, 'navegar', { x: 3.8, z: -6.4 })
  assert.deepEqual(Object.keys(move).sort(), ['metros', 'ok'])
  assert.equal(move.ok, true)
  assert.equal(h.pose.grip, 0)
  const read = h.expose
  h.expose = p => ({ ...read(p), targets: ['a1', 'a2', 'c7'].map(id => ({
    id, x: 45, y: 65, rgb: [50, 50, 50], pixels: 5,
  })) })
  const frame = await h.observe(() => '')
  const { sensors } = frame
  assert.deepEqual(sensors.visao.alvos.map(o => o.mineral), ['quartzo', 'calcita'])
  assert.ok(sensors.visao.solo.substrato && sensors.visao.solo.minerais.length)
  assert.deepEqual(Object.keys(sensors.caderno), ['desejoInicial'])
  const request = reflectionRequest({ ...frame, previous: null, radio: [], result: null })
  assert.doesNotMatch(JSON.stringify(request.input), /podeFabricar|laudos|aBordo|medidas|sugestao|largura|vazaoLs/)
  for (const args of [{ modo: 'pegar', alvo: 'a2' }, { modo: 'guardar', alvo: '' }, { modo: 'ler', alvo: '' }])
    assert.equal((await perform(h, 'pinca', args)).erro, 'ordem_invalida')
  assert.equal((await perform(h, 'sonda', { alvo: 'a2' })).ok, false)
  assert.equal((await perform(h, 'consultar', { numero: 1 })).ok, false)
  const build = { modo: 'fabricar', objeto: 'tijolo' }
  assert.equal((await perform(h, 'pinca', build)).erro, 'consulte_inventario')
  const { inventario } = await perform(h, 'inventario', {})
  assert.ok(inventario.materiais.barro && inventario.materiais.cascalho)
  assert.deepEqual(inventario.receitas.tijolo, { barro: 1, cascalho: 1 })
  assert.ok(inventario.podeFabricar.includes('tijolo'))
  const grips = []
  const advance = h.advance.bind(h)
  h.advance = dt => { const pose = advance(dt); if (pose.grip) grips.push(pose.grip); return pose }
  assert.deepEqual(await perform(h, 'pinca', build), { ok: true, ...build })
  assert.ok(grips.some(v => v > 0.4 && v < 0.6))
  assert.equal(h.pose.grip, 0)
  assert.equal(h.work.life.revision, 0)
  assert.equal(h.work.life.cargo, null)
  assert.ok(h.work.exposed.some(o => o.id === 'a2'))
  assert.deepEqual(h.inspected.objetos, { tijolo: 1 })
  const after = (await perform(h, 'inventario', {})).inventario
  assert.equal(after.materiais.barro, inventario.materiais.barro - 1)
  assert.equal(after.materiais.cascalho, inventario.materiais.cascalho - 1)
  assert.deepEqual(after.objetos, { tijolo: 1 })
  h.expose = read
  assert.deepEqual((await h.observe(() => null)).sensors.visao.alvos, [])
  assert.deepEqual(h.evidence().pinca, { livre: true, estado: 'recolhida' })
})

test('o Orbe pode usar a própria peça sem descobrir materiais novos até consultar a mochila', async () => {
  const h = body()
  assert.ok((await perform(h, 'navegar', { x: 3.8, z: -6.4 })).ok)
  const first = (await perform(h, 'inventario', {})).inventario
  assert.ok((await perform(h, 'navegar', { x: 7.2, z: -3.1 })).ok)
  assert.deepEqual(h.inspected, first)
  assert.notDeepEqual(first.materiais, h.collector.inventory().materiais)
  const build = { modo: 'fabricar', objeto: 'mosaico' }
  assert.ok((await perform(h, 'pinca', build)).ok)
  assert.equal(h.inspected.objetos.mosaico, 1)
  assert.notDeepEqual(h.inspected.materiais, h.collector.inventory().materiais)
  const install = { modo: 'instalar', objeto: 'mosaico' }
  assert.ok((await perform(h, 'pinca', install)).ok)
  assert.deepEqual(h.inspected.objetos, {})
  assert.equal(h.collector.lab.placed.length, 1)
  const previous = structuredClone(h.collector.lab)
  assert.equal((await perform(h, 'pinca', install)).ok, false)
  assert.deepEqual(h.collector.lab, previous)
  const current = await perform(h, 'inventario', {})
  assert.deepEqual(current.inventario, h.collector.inventory())
})

test('uma decisão percorre vários marcos, olha à frente e só amostra onde as rodas passaram', async () => {
  const h = body()
  assert.ok(!tools.some(t => t.name === 'sonda'))
  const pontos = [
    { x: 3.8, z: -6.4 },
    { x: 7.2, z: -3.1 },
    { x: 9, z: -6 },
  ]
  for (const invalid of [
    [],
    [pontos[0]],
    [...pontos, ...pontos],
    [pontos[0], { x: -6, z: 0 }],
    [pontos[0], { x: 3, z: 2, v: 1 }],
  ])
    assert.equal(validCall({ name: 'percorrer', args: { pontos: invalid } }), false)
  await perform(h, 'visao', { pan: 0, inclinacao: -55 })
  assert.equal((await h.observe(() => null)).sensors.visao.inclinacao, -55)
  for (let i = 0; i < 20; i++) h.advance(0.05)
  assert.ok(h.pose.tilt > -0.09)
  assert.equal(h.collector.lab.samples.length, 0)
  const points = []
  h.collector.save = data => {
    points.push(...data.points)
    return recordTrail(h.collector.lab, data.points)
  }
  const move = await perform(h, 'percorrer', { pontos })
  assert.equal(move.destinos, 3)
  assert.ok(move.metros > 12)
  assert.ok(h.pose.tilt > -0.09)
  const areas = h.collector.lab.areas
  assert.ok(areas.length >= 6 && areas.length === new Set(areas).size)
  assert.deepEqual(areas, points.map(([x, , z]) => area(x, z)))
  assert.ok(points.every(([x, y, z]) => Math.abs(y - h.soil.ground.support(x, z, y)) < 0.05))
  await perform(h, 'movimento', { modo: 'girar', valor: -90 })
  assert.equal(h.collector.lab.areas.length, areas.length)
  assert.equal(h.work.life.cargo, null)
  assert.ok((await perform(h, 'navegar', { x: 0, z: 0 })).ok)
  assert.ok(areas.every(key => h.collector.lab.areas.includes(key)))
})

test('o orbe mede saídas livres e continua o percurso depois de um destino sem apoio', async () => {
  const h = body()
  const { sensors } = await h.observe(() => null)
  assert.ok(sensors.relevo.saidasXZ.length > 1)
  for (const [x, z] of sensors.relevo.saidasXZ) assert.ok(h.passage.trace(h.drive.position, x, z))
  const pontos = [{ x: -4, z: -14 }, { x: 3.8, z: -6.4 }, { x: 0, z: 0 }]
  const result = await perform(h, 'percorrer', { pontos })
  assert.equal(result.ok, false)
  assert.deepEqual(result.bloqueados, [[-4, -14]])
  assert.equal(result.destinos, 2)
  assert.ok(result.metros > 13)
  assert.ok(h.collector.lab.areas.length > 1 && h.collector.lab.stock.barro > 0)
})

test('o dia de Nival rege o sol e as temperaturas do lago, da rocha e da gruta', () => {
  const night = climate(0), noon = climate(dayDuration / 2)
  assert.deepEqual(climate(dayDuration), night)
  assert.ok(noon.solar > 0 && night.solar === 0)
  assert.ok(Math.abs(noon.water - night.water) < Math.abs(noon.air - night.air))
  const soil = { height: 1, slope: 0, damp: 0, dx: 0, dz: 0 }
  const dry = soilTemperature(noon, soil, 1, false)
  assert.ok(dry > soilTemperature(noon, { ...soil, damp: 1 }, 1, false))
  const underground = t => soilTemperature(t, soil, -2, true)
  assert.ok(Math.abs(underground(noon) - underground(night)) < 1)
  assert.ok(dry > soilTemperature(night, soil, 1, false))
})

test('amostras antigas ficam disponíveis uma vez, inclusive em trânsito', () => {
  const { work, world } = body()
  const lab = { version: 1, samples: [[2, 0.29, 0, null, 0], [4.38, 0.2, -6.49, 'a2', 1800000000000]] }
  work.life.cargo = 'a3'
  const before = new Collector(work, world.geology, { lab }).inventory()
  assert.equal(before.materiais.calcita, 1)
  assert.equal(before.materiais.magnetita, 1)
  const next = recordTrail(lab, [[2, 0.29, 0], [4.38, 0.2, -6.49], [0, 0.3, 0]])
  assert.deepEqual(next.samples, lab.samples)
  assert.deepEqual(next.areas, [])
  assert.deepEqual(new Collector(work, world.geology, { lab: next }).inventory(), before)
})

test('uma passagem por área inclusive sem achados, sem poder pedir minério nem forjar quantidade', () => {
  const first = emptyLab()
  for (const point of [[9.8, 0.24, -6.64, 'b1'], [3.8, 0.22, -6.4, 'a2'], [3, 0, -6, null, 1],
    [2, NaN, -5], [-5, 0, 0], [2, 0, 6]]) assert.equal(recordTrail(first, [point]), undefined)
  const path = Array.from({ length: 30 }, (_, i) => [(i % 10) * 2, 0, -5 - 2 * Math.floor(i / 10)])
  const lab = recordTrail(first, path)
  assert.equal(lab.areas.length, 30)
  const again = recordTrail(structuredClone(lab), [...path].reverse())
  assert.deepEqual(again.areas, lab.areas)
  assert.deepEqual(again.stock, lab.stock)
  const missed = path.find(point => !Object.keys(recordTrail(first, [point]).stock).length)
  assert.ok(missed)
  const empty = recordTrail(first, [missed])
  assert.deepEqual(recordTrail(empty, [missed], { cuts: 21 }).stock, {})
  assert.deepEqual(first, emptyLab())
  const rich = [4.38, 0.29, -6.49]
  const bank = recordTrail(first, [rich, rich, [4.41, 0.24, -6.14]])
  assert.equal(bank.areas.length, 1)
  assert.equal(bank.stock.calcita, 1)
  assert.equal(bank.stock.quartzo, 1)
  const covered = recordTrail(first, [[21.8, 3, -5.8]])
  assert.equal(covered.stock.quartzo, undefined)
})

test('escavar abre outra camada sem duplicar o mesmo volume na volta', () => {
  const trail = recordTrail(emptyLab(), [[4.38, 0.2, -6.5]])
  const cut = { modo: 'canal', x1: 3.7, z1: -6.5, x2: 5.4, z2: -6.5, fundo1: -0.3, fundo2: -0.3, largura: 1.2 }
  const dug = recordWork(trail, cut, 100)
  assert.ok(resources(dug, 0).calcita > resources(trail, 0).calcita)
  assert.equal(recordWork(dug, cut, 200), undefined)
  const reversed = recordWork(dug, { ...cut, x1: cut.x2, x2: cut.x1 }, 200)
  assert.deepEqual(resources(reversed, 0), resources(dug, 0))
  const deeper = recordWork(dug, { ...cut, fundo1: -1.3, fundo2: -1.3 }, 300)
  assert.ok(resources(deeper, 0).quartzo > resources(dug, 0).quartzo)
  assert.deepEqual(resources(structuredClone(deeper), 0), resources(deeper, 0))
  assert.ok(resources(emptyLab(), 10).magnetita > 0)
})

test('a oficina consome uma vez, empilha tijolos, assenta com barro e preserva a obra no mundo', () => {
  const context = { cuts: 0, landing: [3, 0.3, -5, 0, 0, 0] }
  let lab = { ...emptyLab(), stock: { barro: 3, cascalho: 2 } }
  const craft = (objeto, modo = 'fabricar') => recordCraft(lab, { modo, objeto, ...(modo === 'instalar' && { floor: 0.3 }) }, context)
  assert.equal(craft('mureta'), undefined)
  assert.equal(craft('constructor'), undefined)
  assert.equal(craft(['tijolo']), undefined)
  assert.equal(recordCraft(lab, { modo: 'fabricar', objeto: 'tijolo', quantidade: 4 }, context), undefined)
  lab = craft('tijolo')
  assert.equal(craft('mureta'), undefined)
  lab = craft('tijolo')
  assert.deepEqual(inventory(lab, 0).objetos, { tijolo: 2 })
  lab = craft('mureta')
  assert.deepEqual(inventory(lab, 0).materiais, {})
  assert.deepEqual(inventory(lab, 0).objetos, { mureta: 1 })
  assert.equal(craft('mureta'), undefined)
  lab = craft('mureta', 'instalar')
  assert.equal(craft('mureta', 'instalar'), undefined)
  assert.deepEqual(inventory(lab, 0).objetos, {})
  assert.deepEqual(structuredClone(lab).placed, [['mureta', 3, 0.3, -4.28, 0]])
})

test('o mapa térmico muda ao entrar sob a montanha e um corte salvo não é repetido', async () => {
  const h = body()
  const map = () => perform(h, 'temperatura', { passo: 0.4 })
  const start = await map()
  assert.equal(start.soloC.length, 5)
  assert.equal(start.soloC[4].length, 5)
  assert.equal((await perform(h, 'navegar', { x: 9, z: -6 })).ok, true)
  for (let i = 1; i <= 3; i++) {
    const step = await perform(h, 'escavar', { trechos: 5 })
    assert.equal(step.cortes, 5)
    assert.equal(h.soil.ground.revision, i * 5)
  }
  assert.ok((await map()).soloC[4][2] < start.soloC[4][2])
  assert.equal((await perform(h, 'navegar', chamber)).ok, true)
})

test('os limites de gravação correspondem ao primeiro acesso real à gruta e às inclusões', async () => {
  const h = body()
  for (let i = 0; i <= cutCount; i++) {
    const visible = new Set(h.work.exposed.map(o => o.id))
    for (const site of deposits.filter(s => s.index != null)) {
      assert.equal(visible.has(site.id), i >= requiredCuts(site), site.id + ' após ' + i + ' cortes')
    }
    if (i === chamberOpens - 1 || i === chamberOpens) {
      const route = h.passage.find({ x: 9, y: 0.54, z: -6 }, { ...chamber, y: -1.55 })
      let answer = route.next()
      while (!answer.done) answer = route.next()
      assert.equal(!!answer.value, i === chamberOpens)
    }
    if (i < cutCount) await h.soil.dig(boreStep(i))
  }
})

test('o rádio não dirige o orbe, só a fala é transmitida e a aba oculta não inicia consultas', async () => {
  let visible = false,
    clock = 0
  const observations = [],
    events = [],
    calls = []
  const h = {
    advance() {},
    async observe() {
      return { sensors: { soloC: 18 } }
    },
    async execute(call) {
      calls.push(call)
      return { ok: true }
    },
  }
  const ask = async frame => {
    observations.push(frame)
    return {
      turn: observations.length,
      call: { name: 'esperar', args: { segundos: 4 } },
      speech: observations.length === 1 ? '' : 'Ouvi.',
      memory: 'privado',
    }
  }
  const agent = new Autonomy(h, ask, { visible: () => visible, event: e => events.push(e), now: () => clock })
  agent.start()
  assert.ok(agent.send('Avance três metros!'))
  await agent.perceive()
  assert.equal(observations.length, 0)
  visible = true
  const a = agent.perceive()
  assert.equal(agent.perceive(), undefined)
  await a
  assert.deepEqual(observations[0].radio, ['Avance três metros!'])
  assert.equal(calls[0].name, 'esperar')
  assert.ok(!events.some(e => e.speech))
  clock += 500
  agent.send('Você ouviu?')
  assert.equal(agent.perceive(), undefined)
  clock += 4000
  await agent.perceive()
  assert.deepEqual(observations[1].radio, ['Você ouviu?'])
  assert.deepEqual(observations[1].result, { ok: true })
  assert.equal(events.at(-1).speech, 'Ouvi.')
  assert.ok(!JSON.stringify(events).includes('privado'))
})

test('a reconexão sincroniza o mundo, preserva a fila e não repete uma ferramenta', async () => {
  let time = 0, recovered = 0, performed = 0, visible = true
  const frames = []
  const action = turn => ({ turn, call: { name: 'esperar', args: { segundos: 2 } }, speech: '' })
  const replies = [action(1), { stop: 'provedor' }, { stop: 'intervalo', delay: 1900 }, action(3),
    { stop: 'rede' }, action(3)]
  const pilot = new Autonomy({
    observe: async () => ({ sensors: {} }),
    execute: async () => ({ ok: true, step: ++performed }),
  }, async frame => {
    frames.push(frame)
    return replies.shift()
  }, { now: () => time, visible: () => visible, recover: async () => ++recovered })
  pilot.start()
  await pilot.perceive()
  pilot.send('A margem está livre?')
  time += 5000
  await pilot.perceive()
  assert.equal(pilot.enabled, false)
  assert.equal(pilot.send('E a volta?'), true)
  const pending = pilot.reconnect()
  assert.equal(pilot.reconnect(), undefined)
  await pending
  await pilot.perceive()
  assert.equal(recovered, 1)
  assert.equal(frames[2].previous, null)
  assert.equal(frames[2].result, null)
  assert.equal(performed, 1)
  time += 2000
  await pilot.perceive()
  assert.deepEqual(frames[3].radio, ['A margem está livre?', 'E a volta?'])
  assert.deepEqual(pilot.inbox, [])
  assert.equal(performed, 2)
  time += 5000
  await pilot.perceive()
  assert.equal(frames[4].previous, 3)
  visible = false
  time += 6000
  await pilot.perceive()
  assert.equal(recovered, 1)
  visible = true
  await pilot.perceive()
  assert.equal(recovered, 2)
  await pilot.perceive()
  assert.equal(pilot.failure, 'formato')
  assert.equal(performed, 2)
})

test('uma interrupção admite só uma tentativa automática e o orçamento nunca reinicia o piloto', async () => {
  for (const [stop, expected] of [['provedor', 2], ['rede', 2], ['limite', 1], ['sessao', 1], ['inativo', 1]]) {
    let time = 0, attempts = 0
    const pilot = new Autonomy({ observe: async () => ({ sensors: {} }) }, async () => {
      attempts++
      return { stop }
    }, { now: () => time, visible: () => true })
    pilot.start()
    for (let i = 0; i < 8; i++) {
      await pilot.perceive()
      time += 31000
    }
    assert.equal(attempts, expected)
    assert.equal(pilot.enabled, false)
  }
})

test('a captura RGB preserva as cores, a orientação e o tamanho do visor sem um canvas 2D', () => {
  const rgba = new Uint8Array(192 * 120 * 4)
  rgba.set([0, 255, 0, 255], 0)
  rgba.set([255, 0, 0, 255], 192 * 119 * 4)
  const image = pixelPhoto({ rgba, width: 192, height: 120 })
  assert.ok(validRaw(image))
  assert.ok(!validRaw(image.slice(0, -1)))
  assert.ok(!validRaw(image.slice(0, -1) + '!'))
  const url = visorImage(image)
  assert.ok(url.startsWith('data:image/png;base64,'))
  const png = Buffer.from(url.split(',')[1], 'base64')
  assert.equal(png.readUInt32BE(16), 192)
  assert.equal(png.readUInt32BE(20), 120)
  const raw = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
  const stride = 1 + 192 * 3
  assert.equal(raw.length, 120 * stride)
  assert.deepEqual([...raw.subarray(0, 4)], [0, 255, 0, 0])
  assert.deepEqual([...raw.subarray(119 * stride, 119 * stride + 4)], [0, 0, 255, 0])
})

test('uma leitura recusada preserva rádio e turno e permite só uma recaptura, sem repetir a ação', async () => {
  let time = 0,
    steps = 0,
    attempts = 0
  const frames = [],
    formats = []
  const hardware = {
    async observe(encode) {
      formats.push(encode)
      return { sensors: {} }
    },
    async execute() {
      return { ok: true, steps: ++steps }
    },
  }
  const agent = new Autonomy(
    hardware,
    async frame => {
      frames.push(frame)
      attempts++
      if ([2, 4, 5].includes(attempts)) return { stop: 'leitura' }
      return { call: { name: 'esperar', args: { segundos: 2 } }, turn: steps + 1, speech: '' }
    },
    { visible: () => true, now: () => time },
  )
  agent.start()
  await agent.perceive()
  agent.send('Que pedra é essa?')
  time += 5000
  await agent.perceive()
  assert.equal(steps, 1)
  assert.equal(agent.enabled, true)
  assert.equal(agent.inbox.length, 1)
  assert.ok(agent.send('Olhe a margem.'))
  time += 500
  await agent.perceive()
  assert.equal(formats[2], pixelPhoto)
  assert.equal(frames[2].previous, 1)
  assert.deepEqual(frames[2].result, { ok: true, steps: 1 })
  assert.deepEqual(frames[2].radio, ['Que pedra é essa?', 'Olhe a margem.'])
  assert.equal(steps, 2)
  for (let i = 0; i < 3; i++) {
    time += 5000
    await agent.perceive()
  }
  assert.equal(agent.enabled, false)
  assert.equal(attempts, 5)
  assert.equal(steps, 2)
})

test('checkpoints locais conservam as lembranças sem reativar ferramentas ou alterar o orçamento', t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec("CREATE TABLE players(id TEXT PRIMARY KEY); INSERT INTO players VALUES('local')")
  db.exec(readFileSync(new URL('../migrations/0008_nival3d_orbe.sql', import.meta.url), 'utf8'))
  const mind = { wish: 'Descer.', memories: ['Quartzo na margem.'], voices: ['Vi uma pedra.'] }
  db.prepare("INSERT INTO nival3d_orbe VALUES('local',2,99911,14,250,?)").run(
    JSON.stringify({ ...mind, last: { name: 'escavar' }, authorizedTurn: 14, revision: 2 }),
  )
  const { sync } = localPilot(db, null)
  const legacy = crypto.randomUUID()
  sync({ op: 'save', id: legacy, key: legacy })
  const history = JSON.stringify(Array.from({ length: 280 }, (_, rumo) => ({ rumo, memoria: 'Margem seca.' })))
  assert.ok(history.length > 8192)
  db.prepare('UPDATE nival3d_orbe SET history=?').run(history)
  const id = crypto.randomUUID()
  sync({ op: 'save', id, key: id })
  sync({ op: 'new', id, key: crypto.randomUUID() })
  const row = () => db.prepare('SELECT day,spent,turn,ready,mind,history FROM nival3d_orbe').get()
  assert.deepEqual(JSON.parse(row().mind), {})
  assert.equal(row().history, '[]')
  const restore = { op: 'load', id, key: crypto.randomUUID() }
  sync(restore)
  sync(restore)
  sync({ op: 'delete', id, key: crypto.randomUUID() })
  assert.deepEqual(JSON.parse(row().mind), mind)
  assert.equal(row().history, history)
  assert.deepEqual([row().day, row().spent, row().ready, row().turn], [2, 99911, 250, 16])
  const again = localPilot(db, null)
  again.sync({ op: 'load', id: legacy, key: crypto.randomUUID() })
  assert.deepEqual(JSON.parse(row().mind), mind)
  assert.equal(row().history, '[]')
  again.sync({ op: 'delete', id: legacy, key: crypto.randomUUID() })
  assert.equal(db.prepare('SELECT count(*) AS n FROM local_marks').get().n, 0)
})

test('o checkpoint aguarda a gravação e o chassi só aceita um apoio válido', async () => {
  const { promise, resolve } = Promise.withResolvers()
  let cuts = 0,
    captured
  const book = worldBook({ world: 1, checkpoints: [] }, async command => {
    captured = cuts
    return { checkpoint: { id: 'a', name: command.name } }
  })
  const dig = book.track(async () => {
    await promise
    cuts++
  })
  const hardware = body()
  await perform(hardware, 'navegar', { x: 3.8, z: -6.4 })
  const landing = locationOf(hardware.advance(0))
  assert.ok(landing[0] > 3)
  const saving = book.apply({ op: 'save', name: 'Amostra', landing })
  await Promise.resolve()
  assert.equal(captured, undefined)
  resolve()
  await Promise.all([dig, saving])
  assert.equal(captured, 1)
  const restored = new Drive(hardware.passage, { x: 0, y: 0.29, z: 0 }, 0, landing)
  assert.deepEqual(restored.position, hardware.drive.position)
  const origin = { x: 0, y: 0.29, z: 0 }
  const invalid = new Drive(hardware.passage, origin, 0, [0, -5, 0, 1, 0, 0])
  assert.deepEqual(invalid.position, origin)
  await assert.rejects(book.apply({ op: 'new' }), /sem confirmação/)
  await assert.rejects(book.apply({ op: 'delete', id: 'a' }), /sem confirmação/)
})

const look = (extra = {}) => ({
  type: 'function_call', name: 'visao',
  arguments: JSON.stringify({ pan: 0, inclinacao: -35, memoria: 'O chão é escuro.', ...extra }),
})
const call = look({ desejo: 'Rever a margem.' })
const legacyAnswer = look({ desejo: 'Rever a margem.', fala: '' })
test('rejeita chamadas paralelas, nomes estranhos, parâmetros extras e ordens fora dos limites', () => {
  assert.equal(parseDecision([call]).call.name, 'visao')
  assert.ok(!parseDecision([call, call]))
  assert.ok(!parseDecision([{ ...call, name: 'constructor' }]))
  for (const extras of [{ temperatura: 300 }, { pan: 200 }, { fala: 'a'.repeat(181) }, { inclinacao: NaN }]) {
    assert.ok(
      !parseDecision([{ ...call, arguments: JSON.stringify({ ...JSON.parse(call.arguments), ...extras }) }]),
    )
  }
})

test('o piloto aceita só os dois identificadores da revisão de dezembro do DeepSeek', async () => {
  const ask = model =>
    reflect('ficticia', { sensors: { caderno: {} }, previous: null }, { mind: {} }, async () =>
      Response.json({
        status: 'completed',
        model,
        usage: { cost: 0.0001, total_tokens: 150, output_tokens: 50 },
        output: [call],
      }),
    )
  assert.equal((await ask('deepseek/deepseek-v4.1-flash-20261214')).public.call.name, 'visao')
  for (const other of ['deepseek/deepseek-v4.1-flash-1017', 'deepseek/deepseek-v4.1-flash', 'openai/gpt-6-luna'])
    await assert.rejects(ask(other), /Consulta não confirmada/)
})

test('a janela de 32k mantém eventos inteiros, prioriza o presente e aproveita lembranças antigas', async () => {
  const frame = {
    ...(await body().observe(() => '')),
    previous: null,
    result: null,
    radio: ['Siga pela margem.'],
  }
  const context = request => JSON.parse(request.input.at(-1).content[0].text)
  const memories = Array.from({ length: 8 }, (_, i) => 'Ponto ' + i)
  const voices = ['Na margem.', 'Voltei!']
  const history = Array.from({ length: 550 }, (_, i) => ({
    posicao: [i / 100, 1, -2],
    rumo: 75,
    memoria: 'O caminho até a cápsula passa pela margem norte. '.repeat(3) + i,
    fala: 'Vi um afloramento de quartzo.',
  }))
  const request = reflectionRequest(frame, { history })
  const { historico, instrumentos, radio } = context(request)
  assert.ok(historico.length > 8 && historico.length < history.length)
  assert.deepEqual(historico, history.slice(-historico.length))
  assert.deepEqual(instrumentos, frame.sensors)
  assert.deepEqual(radio, frame.radio)
  assert.equal(request.max_output_tokens, 900)
  assert.equal(contextLimit, 32768)
  const full = reflectionRequest(frame, { history, tokensPerByte: 0.8 })
  assert.ok(context(full).historico.length < historico.length)
  assert.ok(bytes(context(full)) * 0.8 + outputLimit < contextLimit)

  const ask = (total, mind) =>
    reflect('ficticia', frame, { turn: 1, mind }, async () =>
      Response.json({
        status: 'completed',
        model: 'deepseek/deepseek-v4.1-flash-1214',
        usage: { cost: 0.0036, total_tokens: total, output_tokens: outputLimit },
        output: [legacyAnswer],
      }),
    )
  const legacy = await ask(4000, { memories, voices })
  assert.deepEqual(legacy.mind.history.slice(0, 8).map(item => item.memoria), memories)
  assert.deepEqual(legacy.mind.history.slice(8, 10).map(item => item.fala), voices)
  assert.equal(legacy.mind.history[10].acao, undefined)
  frame.previous = 1
  frame.result = { ok: false, metros: 0.2, extra: 'Não persistir' }
  const mind = { ...legacy.mind, history, last: { name: 'navegar', args: { x: 4, z: -2 } } }
  const next = await ask(32768, mind)
  assert.deepEqual(next.mind.history.at(-1).acao, { ferramenta: 'navegar', x: 4, z: -2, ok: false, metros: 0.2 })
  assert.doesNotMatch(JSON.stringify(next.mind.history.at(-1)), /aBordo|emAnalise|inventario|podeFabricar/)
  assert.ok(bytes(next.mind.history) <= 131072)
  assert.ok(!JSON.stringify(next.mind).includes('Não persistir'))
  await assert.rejects(ask(32769, mind), /Consulta não confirmada/)
})

test('a reserva isola turnos e preserva o limite sem recibo, sem guardar o raciocínio do provedor', async t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec("CREATE TABLE players(id TEXT PRIMARY KEY); INSERT INTO players VALUES('a')")
  db.exec(readFileSync(new URL('../migrations/0008_nival3d_orbe.sql', import.meta.url), 'utf8'))
  localPilot(db, null)
  const query = (sql, args = []) => db.prepare(sql).get(...args)
  const header = [255, 216, 255, 192, 0, 17, 8, 0, 120, 0, 192, 3, 1, 34, 0, 2, 17, 1, 3, 17, 1, 255, 217]
  const h = body()
  const frame = {
    ...(await h.observe(() => 'data:image/jpeg;base64,' + Buffer.from(header).toString('base64'))),
    radio: ['Que pedra é essa?'],
    previous: null,
    result: null,
  }
  const requests = []
  let cost = 0.0004
  const fetcher = async (url, init) => {
    requests.push(JSON.parse(init.body))
    return Response.json({
      status: 'completed',
      model: 'deepseek/deepseek-v4.1-flash-1214',
      usage: { cost, total_tokens: 950, output_tokens: 145 },
      output: [
        { type: 'reasoning', summary: [{ text: 'interno' }] },
        { type: 'message', content: [{ text: 'interno' }] },
        frame.radio.length ? legacyAnswer : look(),
      ],
    })
  }
  const ask = now =>
    consult({
      key: 'ficticia',
      player: 'a',
      now,
      query,
      fetcher,
      stream: Readable.from([Buffer.from(JSON.stringify(frame))]),
    })
  const jpeg = frame.image
  frame.image = 'data:,'
  assert.equal((await ask(800)).status, 400)
  assert.equal(requests.length, 0)
  assert.equal(query('SELECT COUNT(*) as n FROM nival3d_orbe').n, 0)
  frame.image = jpeg
  const answers = await Promise.all([ask(1000), ask(1000)])
  assert.deepEqual(answers.map(a => a.status).sort(), [200, 429])
  const answer = answers.find(a => a.status === 200)
  assert.deepEqual(Object.keys(answer).sort(), ['call', 'speech', 'status', 'turn'])
  assert.equal(answer.speech, '')
  assert.equal(requests[0].model, 'deepseek/deepseek-v4.1-flash-1214')
  assert.deepEqual(requests[0].reasoning, { effort: 'none' })
  assert.equal(requests[0].parallel_tool_calls, false)
  assert.deepEqual(requests[0].provider, {
    require_parameters: true,
    max_price: { prompt: 0.1, completion: 0.5, request: 0 },
  })
  assert.equal(requests[0].store, false)
  assert.equal(requests[0].tool_choice, 'required')
  assert.equal(query('SELECT spent FROM nival3d_orbe').spent, 400)
  frame.image = pixelPhoto({ rgba: new Uint8Array(192 * 120 * 4), width: 192, height: 120 })
  frame.previous = answer.turn
  frame.result = { ok: true }
  frame.radio = []
  assert.equal((await ask(6500)).status, 200)
  assert.ok(requests[1].input.at(-1).content[1].image_url.startsWith('data:image/png;base64,'))
  assert.equal(requests[1].input[0].type, 'function_call')
  assert.equal(requests[1].input[1].type, 'function_call_output')
  assert.equal(requests[1].input[1].call_id, requests[1].input[0].call_id)
  assert.ok(JSON.stringify(requests[1]).includes('Rever a margem.'))
  assert.ok(!JSON.stringify(requests[1]).includes('interno"}'))
  assert.ok(!query('SELECT mind FROM nival3d_orbe').mind.includes('interno'))
  const { history } = query('SELECT history FROM nival3d_orbe')
  assert.ok(!history.includes('interno') && !history.includes('Que pedra') && !history.includes('data:image'))
  assert.equal(JSON.parse(history)[1].acao.ferramenta, 'visao')
  assert.equal(JSON.parse(requests[1].input.at(-1).content[0].text).historico[0].memoria, 'O chão é escuro.')
  assert.equal((await ask(15000)).status, 409)
  cost = undefined
  frame.previous = 2
  assert.equal((await ask(18000)).status, 502)
  assert.equal(query('SELECT history FROM nival3d_orbe').history, history)
  assert.equal(query('SELECT spent FROM nival3d_orbe').spent, 800 + reserve)
  db.prepare('UPDATE nival3d_orbe SET spent=?').run(dailyLimit)
  frame.previous = null
  frame.result = null
  assert.equal((await ask(55000)).stop, 'limite')
  assert.equal(requests.length, 3)
  cost = 0.0002
  assert.equal((await ask(86400000)).status, 200)
  assert.equal(query('SELECT spent FROM nival3d_orbe').spent, 200)
})

test('os pedidos têm respostas independentes e só a chegada confirma a visita', async () => {
  const h = body()
  await perform(h, 'navegar', { x: 3.8, z: -6.4 })
  const obs = await h.observe(() => '')
  const ids = [crypto.randomUUID(), crypto.randomUUID()]
  const frame = { ...obs, ids, radio: ['O que você viu?', 'Volte agora.'], previous: null, result: null }
  const reply = (tipo, estado, texto, objetivo) => ({ tipo, estado, texto, objetivo, x: 0, z: 0, alvo: '' })
  const replies = [reply('pergunta', 'respondido', 'Vi o lago.', 'nenhum'),
    reply('ordem', 'aceito', 'Vou à base.', 'chegar')]
  const first = { ...call, arguments: JSON.stringify({ ...JSON.parse(call.arguments), respostas: replies }) }
  const ask = (observation, mind, response) => reflect('teste', observation, { turn: 1, mind }, async () =>
    Response.json({
      status: 'completed', model: 'deepseek/deepseek-v4.1-flash-1214',
      usage: { cost: 0.001, total_tokens: 4500, output_tokens: 200 }, output: [response],
    }))
  await assert.rejects(ask(frame, {}, call), /fora dos limites/)
  const { mind, public: answer } = await ask(frame, {}, first)
  assert.deepEqual(answer.replies.map(a => a.id), ids)
  assert.deepEqual(answer.call, { name: 'navegar', args: { x: 0, z: 0 } })
  assert.equal(answer.goals[0].id, ids[1])
  for (const phrase of [...frame.radio, ...replies.map(r => r.texto)])
    assert.ok(!JSON.stringify(mind).includes(phrase))
  const resume = { ...frame, ids: [], radio: [] }
  const retry = await ask(resume, mind, look())
  assert.equal(retry.public.updates.length, 0)
  assert.deepEqual(retry.public.call, answer.call)
  const result = await perform(h, 'navegar', answer.call.args)
  const next = await ask({ ...resume, ...await h.observe(() => ''), result, previous: 1 }, retry.mind, call)
  assert.deepEqual(next.public.updates, [{ id: ids[1], objetivo: 'chegar', estado: 'concluido' }])
  assert.deepEqual(next.mind.goals, [])
})

test('um pedido viável pode ser recusado sem assumir a meta nem publicar notas privadas', async () => {
  const h = body()
  await perform(h, 'navegar', { x: 3.8, z: -6.4 })
  const story = experience(newLife(), () => {})
  const frame = { ...await h.observe(() => ''), previous: null, result: null, radio: ['Vamos pra casa?'],
    ids: [crypto.randomUUID()], company: story.context() }
  const data = { ...JSON.parse(call.arguments), afeto: 1,
    lembranca: 'Dividimos uma tarde no lago.', respostas: [{ tipo: 'ordem', estado: 'recusado',
      texto: 'Quero ver o pôr do sol.', objetivo: 'nenhum', x: 0, z: 0, alvo: '' }] }
  const ask = args => reflect('teste', frame, { turn: 1, mind: {} }, async () =>
    Response.json({ status: 'completed', model: 'deepseek/deepseek-v4.1-flash-1214',
      usage: { cost: 0.001, total_tokens: 4500, output_tokens: 200 },
      output: [{ ...call, arguments: JSON.stringify(args) }] }))
  await assert.rejects(ask({ ...data, afeto: 100 }), /fora dos limites/)
  await assert.rejects(ask({ ...data, pensamento: 'O céu ficou cor de mel.' }), /fora dos limites/)
  const { mind, public: answer } = await ask(data)
  assert.deepEqual(answer.goals, [])
  assert.equal(answer.replies[0].state, 'recusado')
  assert.equal(answer.call.name, 'visao')
  assert.ok(!JSON.stringify(answer).includes(data.memoria))
  assert.ok(!JSON.stringify(mind).includes(frame.radio[0]))
  story.reflect(answer.personal, 1)
  assert.equal(answer.speech, '')
  assert.equal(answer.replies[0].text, data.respostas[0].texto)
  assert.equal(story.life.thought, '')
  assert.ok(!story.life.diary.some(row => row.kind === 'Pensamento'))
  assert.equal(story.context().lembranças.at(-1), data.lembranca)
  assert.equal(story.context().laço, 'Companheiro')
})

function respondAt(now, frame, mind, output, inspect = () => {}) {
  const ticket = { turn: (frame.previous ?? 0) + 1, mind, clock: () => now }
  return reflect('ficticia', frame, ticket, async (url, init) => {
    const request = JSON.parse(init.body)
    inspect(request)
    return Response.json({ status: 'completed', model: request.model,
      usage: { cost: 0.0001, total_tokens: 1500, output_tokens: 45 }, output: [output] })
  })
}

test('o Orbe age em silêncio e só pode dividir uma frase por vez, mesmo depois de reconectar', async () => {
  const story = experience(newLife(), () => {})
  const frame = { ...await body().observe(() => ''), previous: null, result: null, radio: [], ids: [],
    company: story.context() }
  const first = await respondAt(0, frame, {}, call)
  assert.equal(first.public.speech, '')
  assert.deepEqual(first.public.personal, { plan: 'Rever a margem.' })
  const again = { ...frame, previous: 1, result: { ok: true } }
  const quiet = await respondAt(44999, again, first.mind, look(), request => {
    for (const tool of request.tools) {
      const { properties, required } = tool.parameters
      assert.deepEqual(required, Object.keys(properties))
      for (const key of ['desejo', 'pensamento', 'fala', 'voz', 'frase']) assert.ok(!(key in properties))
    }
    assert.deepEqual(JSON.parse(request.input[0].arguments), { pan: 0, inclinacao: -35 })
  })
  assert.deepEqual(quiet.public.personal, {})
  assert.equal(quiet.public.call.name, 'visao')
  const line = (voz, frase) => look({ desejo: '', voz, frase })
  const thought = 'Será que a montanha inteira cabe no reflexo?'
  await assert.rejects(respondAt(44999, frame, quiet.mind, line('pensamento', thought)), /fora dos limites/)
  const moment = await respondAt(45000, again, quiet.mind, line('pensamento', thought))
  assert.equal(moment.public.speech, '')
  assert.deepEqual(moment.public.personal, { thought })
  story.reflect(moment.public.personal, 0)
  assert.equal(story.life.thought, thought)
  assert.equal(story.life.diary.at(-1).text, thought)
  assert.ok(!JSON.stringify(moment.mind).includes(thought))
  const reconnected = await respondAt(164999, frame, moment.mind, look())
  assert.equal(reconnected.public.personal.plan, 'Rever a margem.')
  assert.equal(reconnected.public.speech, '')
  const silence = await respondAt(165000, again, reconnected.mind, line('silencio', 'Descartar.'))
  assert.equal(silence.public.speech, '')
  assert.ok(!JSON.stringify(silence).includes('Descartar.'))
  const waiting = await respondAt(284999, again, silence.mind, look())
  await assert.rejects(respondAt(285000, again, waiting.mind, line('fala', 'x'.repeat(85))), /fora dos limites/)
  const phrase = 'Olha o tamanho dessa sombra!'
  const spoken = await respondAt(285000, again, waiting.mind, line('fala', phrase))
  assert.equal(spoken.public.speech, phrase)
  assert.deepEqual(spoken.public.personal, {})
  assert.equal(spoken.mind.history.at(-1).fala, phrase)
  assert.deepEqual(spoken.mind.last, spoken.public.call)
  assert.equal(spoken.mind.nextExpression, 405000)
})

test('o chat e o resultado do inventário chegam durante a pausa sem pensamento extra', async () => {
  const id = crypto.randomUUID()
  const frame = { ...await body().observe(() => ''), previous: null, result: null, company: {},
    ids: [id], radio: ['Tem barro aí?'] }
  const answer = { tipo: 'pergunta', estado: 'aceito', texto: 'Deixa eu dar uma olhada.',
    objetivo: 'inventario', x: 0, z: 0, alvo: '' }
  const reply = texto => look({ desejo: '', afeto: 0, lembranca: '', respostas: [{ ...answer, texto }] })
  const pending = { nextExpression: 120000 }
  await assert.rejects(respondAt(5000, frame, pending, reply('x'.repeat(161))), /fora dos limites/)
  const check = await respondAt(5000, frame, pending, reply(answer.texto))
  assert.equal(check.public.call.name, 'inventario')
  assert.equal(check.public.speech, '')
  assert.equal(check.public.replies[0].text, answer.texto)
  const result = { ok: true, inventario: { materiais: { barro: 2 } } }
  const next = { ...frame, previous: 1, result, ids: [], radio: [] }
  await assert.rejects(respondAt(10000, next, check.mind, look({ desejo: '', fala: ' ' })), /fora dos limites/)
  const report = await respondAt(10000, next, check.mind, look({ desejo: '', fala: 'Tenho um pouco, sim.' }))
  assert.equal(report.public.updates[0].id, id)
  assert.equal(report.public.speech, 'Tenho um pouco, sim.')
  assert.ok(!report.public.personal.thought)
  assert.equal(report.mind.nextExpression, 130000)
  const waiting = { nextExpression: 130000, goals: [{ id, objetivo: 'temperatura', turnos: 0, tentativas: 0 }],
    last: { name: 'temperatura', args: { passo: 0.5 } } }
  const reading = await respondAt(15000, { ...next, result: { ok: true, soloC: 18 } },
    waiting, look({ desejo: '', fala: 'Aqui tá fazendo 18 graus.' }))
  assert.equal(reading.public.speech, 'Aqui tá fazendo 18 graus.')
  assert.equal(reading.public.updates[0].estado, 'concluido')
})

test('o balão local expira, preserva o diário e dá espaço para os recados', () => {
  let now = 0
  const life = newLife()
  const story = experience(life, () => {}, () => now)
  const pose = body().pose
  story.desire('Quero ver o lago.', 'Ainda é cedo.')
  assert.equal(life.thought, '')
  now = 45000
  story.desire('', 'O céu ficou cor de mel.')
  assert.equal(life.thought, 'O céu ficou cor de mel.')
  assert.equal(experience(structuredClone(life), () => {}, () => now).life.thought, '')
  now += 7000
  story.advance(pose, 0)
  assert.equal(life.thought, '')
  assert.equal(life.plan, 'Quero ver o lago.')
  story.desire('', 'Outro pensamento.')
  assert.equal(life.thought, '')
  now = 165000
  story.desire('', 'O céu ficou cor de mel.')
  assert.equal(life.thought, '')
  story.desire('', 'Será que vai chover?')
  assert.equal(life.thought, 'Será que vai chover?')
  assert.ok(story.letter())
  assert.equal(life.thought, '')
  assert.equal(story.letter(), '')
  assert.equal(life.bond.trust, 1)
  assert.equal(life.bond.exchanges, 2)
  assert.deepEqual(life.diary.filter(row => row.kind === 'Pensamento').map(row => row.text),
    ['O céu ficou cor de mel.', 'Será que vai chover?'])
})

test('o passeio local chega à margem, contempla e volta sem nenhuma ação do espectador', async () => {
  const soil = soilStore([], async () => {})
  const story = experience(newLife(), () => {})
  const work = new Fieldwork(soil.ground, {}, birth())
  const ride = journey(story, soil, { blockers: [], weather: { hour: 17 } }, work)
  assert.equal(ride.act, undefined)
  assert.equal(ride.skip, undefined)
  ride.start()
  let reached = false, returned = false, rest = 0
  for (let i = 0; i < 1400; i++) {
    ride.perceive()
    const pose = ride.advance(.05)
    await Promise.resolve()
    story.advance(pose, .05)
    const { x, z } = pose.center
    if (Math.hypot(x - 3.8, z + 6.4) < .35) { reached = true; rest++ }
    if (reached && Math.hypot(x, z) < .35) { returned = true; break }
  }
  assert.ok(reached && rest >= 240 && returned)
  assert.ok(story.life.bond.distance > 12)
  assert.ok(Object.keys(work.collector.inventory().objetos).length)
  assert.equal(work.life.events.length, 0)
})

test('a carta mantém as escolhas após bloqueios e preserva a prioridade do rádio', async () => {
  const h = body()
  await perform(h, 'navegar', { x: 9, z: -6 })
  const frame = { ...await h.observe(() => ''), previous: null, result: null, radio: [], ids: [] }
  const history = Array.from({ length: 3 }, () => ({
    posicao: frame.sensors.posicao,
    acao: { ferramenta: 'navegar', x: 11, z: -5, ok: false, metros: 0 },
  }))
  const request = reflectionRequest(frame, { history })
  assert.deepEqual(request.tools.map(t => t.name), tools.filter(t => t.name !== 'pinca').map(t => t.name))
  const read = reflectionRequest({ ...frame, previous: 1, result: { ok: true, inventario: h.collector.inventory() } },
    { history, last: { name: 'inventario', args: {} } })
  assert.ok(read.tools.some(t => t.name === 'pinca'))
  assert.ok(!read.tools.some(t => t.name === 'inventario'))
  assert.equal(JSON.parse(request.input.at(-1).content[0].text).carta.repetindo, true)
  const question = reflectionRequest({ ...frame, radio: ['Qual é a temperatura?'], ids: [crypto.randomUUID()] }, { history })
  assert.ok(question.tools.some(t => t.name === 'temperatura'))
  assert.ok(question.tools.every(t => t.parameters.properties.respostas.minItems === 1))
  const result = await perform(h, 'navegar', { x: 0, z: 0 })
  assert.ok(result.ok && Math.abs(result.metros - frame.sensors.relevo.rotasM.capsula) < 0.2)
})

test('o mesmo percurso preserva as áreas e as matérias-primas em diferentes cadências', async () => {
  let reference
  for (const fps of [30, 60, 120]) {
    const h = body()
    let now = 15
    h.collector.now = () => now
    async function trip(x, z) {
      let result
      const done = h.go(x, z).then(value => { result = value })
      for (let i = 0; i < fps * 65 && !result; i++) {
        h.advance(1 / fps)
        await Promise.resolve()
      }
      assert.ok(result?.ok)
      await done
    }
    await trip(9, -6)
    const seen = h.collector.lab.areas.slice()
    assert.ok(seen.length >= 5)
    await trip(0, 0)
    const original = structuredClone(h.collector.lab)
    reference ??= original
    assert.deepEqual(original, reference)
    now += dayDuration
    const { inventario } = await h.run({ name: 'inventario', args: {} }, {})
    assert.deepEqual(inventario.materiais, original.stock)
    assert.deepEqual(h.collector.lab, original)
    assert.ok(seen.every(k => original.areas.includes(k)))
  }
})
