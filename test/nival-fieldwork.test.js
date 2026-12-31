import test from 'node:test'
import assert from 'node:assert/strict'
import { Subsoil, boreStep } from '../nival3d/subsoil.js'
import { Geology } from '../nival3d/geology.js'
import { specimen, species, calciteSaturation, matchSpectrum } from '../nival3d/mineralogy.js'
import { Outcrops, liftStatus, measurement } from '../nival3d/outcrops.js'
import { birth } from '../nival3d/journal.js'
import { Fieldwork, remember } from '../nival3d/fieldwork.js'
import { Expedition } from '../nival3d/expedition.js'
import { soilStore } from '../nival3d/excavation.js'
import { reflect, reflectionRequest } from '../nival3d/reflection.mjs'
import { observedTargets } from '../nival3d/sensors.js'

test('a massa segue o volume das faces e cada mineral conserva o próprio hábito', () => {
  for (const [kind, vertices] of [
    ['quartz', 13],
    ['calcite', 8],
    ['magnetite', 6],
  ]) {
    const first = specimen(kind, 0.04),
      second = specimen(kind, 0.08)
    assert.equal(first.points.length, vertices)
    assert.equal(first.mass, first.volume * species[kind].density)
    assert.ok(Math.abs(second.mass / first.mass - 8) < 1e-9)
    const unmatched = new Set()
    for (let i = 0; i < first.indices.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = first.indices[i + j],
          b = first.indices[i + ((j + 1) % 3)]
        if (!unmatched.delete(b * 100 + a)) unmatched.add(a * 100 + b)
      }
    }
    assert.equal(unmatched.size, 0)
  }
  assert.ok(Math.abs(specimen('magnetite', 0.04).volume - 0.04 ** 3 / 6) < 1e-12)
  assert.equal(liftStatus({ shape: specimen('calcite', 0.04), attached: true }), 'fixed')
  assert.equal(liftStatus({ shape: specimen('calcite', 0.04), attached: false }, 0.47), 'heavy')
  assert.equal(liftStatus({ shape: specimen('calcite', 0.21), attached: false }), 'oversize')
})

test('o corte atravessa sedimento e expõe rocha sem redepositar o solo sobre o novo piso', () => {
  const geology = new Geology()
  const c = geology.at(12.4, -6)
  assert.ok(c.mantle > 0)
  assert.equal(geology.at(17, -6).mantle, 0)
  const soil = geology.material(12.4, c.height, -6)
  const rock = geology.material(12.4, c.height - c.mantle - 0.02, -6)
  assert.notEqual(soil.tint, rock.tint)
  assert.ok(rock.minerals.includes('piroxênio'))
  assert.equal(rock.host, 'basalto')
  assert.equal(rock.cover, 0)
})

test('só os cortes efetivos revelam as inclusões e a nova visita reencontra os mesmos corpos', () => {
  const ground = new Subsoil(),
    field = new Outcrops(ground)
  const buried = () => field.exposed().filter(s => s.id.startsWith('b'))
  assert.equal(buried().length, 0)
  const strokes = Array.from({ length: 21 }, (_, i) => boreStep(i))
  ground.cut(strokes[0])
  assert.deepEqual(
    buried().map(o => o.id),
    ['b1'],
  )
  for (const edit of strokes.slice(1)) ground.cut(edit)
  assert.deepEqual(
    buried().map(o => liftStatus(o)),
    ['loose', 'loose', 'fixed', 'oversize', 'loose', 'fixed'],
  )
  const restored = new Outcrops(new Subsoil(strokes))
  assert.deepEqual(restored.exposed(), field.exposed())
  for (const { attached, shape } of field.exposed()) {
    if (attached) continue
    const feet = shape.points.filter(([, y]) => Math.abs(y - shape.bottom) < 1e-9)
    assert.ok(feet.length >= 3, 'O fragmento deve se apoiar em uma face')
  }
})

test('a sonda admite ambiguidades e o equilíbrio da calcita exige atividades e condições conhecidas', () => {
  assert.equal(matchSpectrum([464]), null)
  assert.equal(matchSpectrum([283, 1085]), 'calcite')
  assert.equal(matchSpectrum([206, 464, 282, 1085]), null)
  assert.equal(matchSpectrum([306, 539, 668]), 'magnetite')
  assert.equal(calciteSaturation(), null)
  const water = { temperatureC: 25, pressureAtm: 1, calciumActivity: 1e-3, carbonateActivity: 10 ** -5.48 }
  assert.equal(calciteSaturation(water).state, 'equilibrium')
  assert.equal(calciteSaturation({ ...water, temperatureC: 0 }), null)
  assert.equal(calciteSaturation({ ...water, carbonateActivity: 1e-7 }).state, 'undersaturated')
  assert.equal(calciteSaturation({ ...water, carbonateActivity: 1e-4 }).state, 'supersaturated')
})

function memory() {
  let life = birth()
  return {
    read: () => structuredClone(life),
    async change(update) {
      const state = structuredClone(life)
      update(state)
      state.revision++
      life = state
      return structuredClone(life)
    },
  }
}
function exposure(id, p) {
  return { origin: { ...p }, targets: [{ id, x: 96, y: 60, rgb: [211, 207, 180], pixels: 5 }] }
}

test('o visor reconhece a espécie e o arquivo antigo não duplica uma peça já guardada', () => {
  const ground = new Subsoil(), life = birth()
  const trip = new Fieldwork(ground, {}, life)
  const p = { x: 3.8, y: ground.support(3.8, -6.4, 0.2), z: -6.4 }
  const frame = exposure('a2', p)
  assert.deepEqual(observedTargets(trip.plan({ origin: p, targets: [] }, {}), trip), [])
  const plan = trip.plan(frame, {})
  const alvos = observedTargets(plan, trip)
  assert.equal(alvos[0].mineral, 'calcita')
  assert.equal(plan.actions, undefined)
  const request = reflectionRequest({ sensors: { visao: { alvos }, caderno: {} }, previous: null, radio: [], image: '' })
  assert.match(JSON.stringify(request.input), /calcita/)
  assert.doesNotMatch(JSON.stringify(request.input), /magnetita|quartzo|carga|massaG/)
  assert.equal(life.events.length, 0)
  const specimen = trip.exposed.find(o => o.id === 'a2')
  remember(life, { action: 'measure', id: 'a2' }, specimen, measurement(specimen))
  remember(life, { action: 'pick', id: 'a2' }, specimen)
  assert.equal(trip.life.cargo, 'a2')
  assert.equal(trip.collection.length, 0)
  assert.deepEqual(observedTargets(plan, trip), [])
  remember(life, { action: 'shelve', id: 'a2' }, specimen)
  const next = new Fieldwork(ground, {}, structuredClone(life))
  assert.equal(next.life.cargo, null)
  assert.equal(next.collection.length, 1)
  assert.notEqual(next.collection[0].x, next.life.findings.a2.origin.x)
  assert.ok(!next.exposed.some(o => o.id === 'a2'))
  const stored = next.collection[0], origin = next.life.findings.a2.origin
  ground.cut({ x: origin.x, y: origin.y - 0.7, z: origin.z })
  assert.ok(!next.field.exposed().some(o => o.id === 'a2'))
  assert.deepEqual(next.collection, [stored])
})

test('um bloco que não cabe permanece onde foi visto e uma decisão inválida não muda o mundo', async () => {
  const ground = new Subsoil(Array.from({ length: 21 }, (_, i) => boreStep(i))),
    journal = memory()
  const trip = new Fieldwork(ground, journal, journal.read())
  const p = { x: 13.4, y: -1.132, z: -6 }
  const observation = exposure('b4', p)
  const plan = trip.plan(observation, { frontCm: 90 })
  assert.equal(observedTargets(plan, trip)[0].mineral, 'magnetita')
  const invalid = async () =>
    Response.json({
      model: 'deepseek/deepseek-v4.1-flash-1214',
      status: 'completed',
      usage: { cost: 0.0001, total_tokens: 150, output_tokens: 50 },
      output: [
        {
          type: 'function_call',
          name: 'movimento',
          arguments: JSON.stringify({ modo: 'avancar', valor: 80, memoria: '', desejo: '', fala: '' }),
        },
      ],
    })
  await assert.rejects(
    reflect('ficticia', { sensors: { caderno: {} }, previous: null }, { mind: {} }, invalid),
    /limites/,
  )
  assert.equal(trip.life.revision, 0)
  const reading = measurement(trip.exposed.find(o => o.id === 'b4'))
  assert.equal(reading.handling, 'oversize')
  assert.equal(reading.strongMagneticResponse, true)
  assert.deepEqual(trip.life.findings, {})
  assert.ok(trip.exposed.some(o => o.id === 'b4'))
})

test('os índices recuperados da conta identificam os cortes com a direção padrão da ferramenta', async () => {
  const cuts = Array.from({ length: 21 }, (_, index) => boreStep(index))
  const soil = soilStore(cuts, async () => assert.fail('Tentativa de repetir um corte salvo'))
  for (const cut of cuts) {
    assert.ok(soil.has(cut))
    assert.equal((await soil.dig(cut)).size, 0)
  }
  assert.equal(soil.ground.revision, 21)
})

test('a gruta pode ser visitada e revisitada sem retirar exemplares nem repetir cortes', async () => {
  const ground = new Subsoil(),
    journal = memory(),
    saved = new Set()
  const soil = {
    ground,
    has: cut => saved.has(cut.x),
    async dig(cut) {
      assert.ok(!saved.has(cut.x))
      saved.add(cut.x)
      return ground.cut(cut)
    },
  }
  async function visit(objective) {
    const orbe = new Fieldwork(ground, journal, journal.read())
    const trip = new Expedition(soil, [], undefined, { objective, life: orbe.life })
    const stops = []
    for (let i = 0; i < 8000 && trip.phase !== 'home'; i++) {
      trip.advance(1 / 30)
      if (trip.phase === 'saving') await trip.pending
      assert.notEqual(trip.drive.state, 'blocked')
      if (trip.phase !== 'sample') continue
      stops.push([trip.station, trip.drive.position.x])
      trip.explore()
    }
    assert.equal(trip.phase, 'home')
    return stops
  }
  assert.deepEqual(await visit('bank'), [['bank', 3.8], ['cavern', 21.2]])
  assert.equal(saved.size, 21)
  assert.deepEqual(await visit('cavern'), [['cavern', 21.2]])
  assert.deepEqual(await visit('tunnel'), [
    ['tunnel', 9.4],
    ['tunnel', 11.4],
    ['tunnel', 13.4],
    ['tunnel', 15.4],
    ['cavern', 21.2],
  ])
  assert.deepEqual(journal.read().collection, [])
  assert.equal(saved.size, 21)
})
