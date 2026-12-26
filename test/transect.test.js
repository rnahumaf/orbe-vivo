import test from 'node:test'
import assert from 'node:assert/strict'
import { firmwareContext } from '../public/firmware.js'
import { Archive } from '../src/archive.js'
import { Life } from '../src/life.js'
import { geologyVersion } from '../src/geoversion.js'
import { observeScience, measureSignal, scienceView, takeSample } from '../src/science.js'
import { instrument, recordTransect } from '../src/transect.js'
import { create, expand } from '../src/world.js'

test('o perfil só muda com o sensor ligado, acompanha a sonda e limita o histórico por orbe', () => {
  const s = create(52, 0, 0, true, false, 2)
  s.body.solar = 1
  observeScience(s)
  assert.equal(scienceView(s).survey, undefined)
  s.body.solar = 9
  observeScience(s)
  const first = scienceView(s).survey
  s.t = 1
  observeScience(s)
  assert.deepEqual(scienceView(s).survey, first)
  s.probe = ['20,21']
  observeScience(s)
  assert.deepEqual(scienceView(s).survey, instrument(s, 164, 172, 1.5))
  delete s.probe
  for (let t = 2; t <= 47; t++) {
    s.t = t
    s.body.x += 8
    recordTransect(s, s.science)
  }
  const science = scienceView(s)
  assert.equal(science.survey.at, 47)
  assert.equal(science.transect.length, 32)
  science.transect[0].grade = -1
  assert.ok(scienceView(s).transect[0].grade >= 0)
})

test('um depósito da geologia 2 não reaparece após extração, descarregamento e reinício', (t) => {
  const archive = new Archive(':memory:')
  t.after(() => archive.close())
  const app = new Life(archive, { docked: false })
  app.create = () => create(52, 0, 0, true, false, 2)
  app.start()
  const s = app.s
  app.join('colega')
  const colleague = s.team[0]
  const land = (orb, x, y) => {
    Object.assign(orb.body, { x, y, solar: 10 })
    expand(orb)
    observeScience(orb)
  }
  land(s, 2001, 107)
  assert.equal(geologyVersion(s, 2001, 107), 2)
  const { id } = s.science.signals[0]
  assert.equal(scienceView(colleague).signals.length, 0)
  assert.equal(scienceView(colleague).survey, undefined)
  assert.equal(measureSignal(s, id, false).survey, undefined)
  s.t++
  const confirmed = measureSignal(s, id, false)
  assert.equal(confirmed.composition, 'Calcopirita · CuFeS₂')
  assert.deepEqual(confirmed.survey, instrument(s, 2001, 107))
  const packet = firmwareContext(app.view())
  assert.equal(packet.report.signals[0].composition, 2)
  assert.doesNotMatch(JSON.stringify(packet), /worldKey|amostra\/52|legacyGeology|extractions|colega/)
  land(colleague, 2001, 107)
  assert.equal(scienceView(colleague).signals[0].composition, undefined)
  takeSample(s, id)
  assert.equal(scienceView(colleague).signals[0].available, true)
  observeScience(colleague)
  assert.equal(scienceView(colleague).signals[0].available, false)
  for (const orb of [s, colleague]) land(orb, 3100, 172)
  app.flush()
  assert.ok(s.inactiveTiles.has('20,1'))
  const resumed = new Life(archive).s
  land(resumed, 2001, 107)
  const signal = scienceView(resumed).signals[0]
  assert.deepEqual(signal.survey, confirmed.survey)
  assert.equal(signal.available, false)
  assert.throws(() => takeSample(resumed, id), /já foi coletada/)
})
