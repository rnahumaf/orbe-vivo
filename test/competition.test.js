import test from 'node:test'
import assert from 'node:assert/strict'
import { addOrb, attach, newOrb } from '../src/crew.js'
import { create } from '../src/world.js'
import { measureSignal, observeScience, scienceView, takeSample } from '../src/science.js'
import { competitionView, progressCompetition, registerEvidence } from '../src/competition.js'
import { fabricate, storeSample, useProbe } from '../src/engineering.js'

const silent = () => {}
function rivals() {
  const a = attach({ ...newOrb(1), exoplanet: 1, team: [], serial: 1, t: 2,
    items: [{ id: 1, type: 'conteiner', x: 100, y: 180 }] })
  const b = attach(a, newOrb(2))
  a.team.push(b)
  for (const s of [a, b]) {
    s.body.solar = 12
    s.science = { signals: [] }
    s.engineering = { chargeJ: 40 }
  }
  return [a, b]
}

function reading(s, id = 'sinal-privado', composition = 'matriz alfa') {
  const signal = { id, composition, stage: 'confirmada', density: 3, hardness: 5, conductivity: 100,
    evidence: [{ instrument: 'densímetro', at: s.t - 1 }, { instrument: 'espectrômetro', at: s.t }] }
  s.science.signals.push(signal)
  return signal
}

test('um registro exige duas medidas próprias independentes. A estação só publica o feito', () => {
  const [a, b] = rivals(), signal = reading(a)
  registerEvidence(b, signal, silent)
  const initial = competitionView(b)
  assert.equal(initial.firsts, 0)
  for (const changes of [
    { stage: 'suspeita' }, { stage: 'hipótese' }, { density: null }, { conductivity: 0 },
    { evidence: [signal.evidence[0], { instrument: 'densímetro', at: 2 }] },
    { evidence: [signal.evidence[0], { instrument: 'espectrômetro', at: 3 }] },
    { evidence: [{ instrument: 'densímetro', at: 1.05 }, signal.evidence[1]] },
  ]) {
    a.science.signals = [{ ...signal, ...changes }]
    registerEvidence(a, signal, silent)
    assert.deepEqual(competitionView(a), initial)
  }
  a.science.signals = [signal]
  let events = 0
  for (let i = 0; i < 100; i++) registerEvidence(a, signal, () => events++)
  assert.equal(events, 1)
  const rival = competitionView(b)
  assert.equal(rival.confirmed, 0)
  assert.deepEqual(rival.records, [{ kind: 'mineral', title: 'Confirmação mineral', at: 2, players: [1] }])
  rival.records[0].players.push(2)
  assert.equal(competitionView(b).firsts, 0)
  assert.ok(competitionView(a).records[0].title.includes(signal.composition))
})

test('empates independem da ordem do passo. Uma nova jazida da mesma composição não multiplica crédito', () => {
  const [a, b] = rivals()
  for (const s of [b, a]) registerEvidence(s, reading(s), silent)
  a.t = 5
  registerEvidence(a, reading(a, 'outra jazida'), silent)
  assert.deepEqual(competitionView(a), competitionView(b))
  assert.deepEqual(competitionView(a).records[0].players, [1, 2])
  assert.equal(competitionView(a).confirmed, 1)
  registerEvidence(b, reading(b, 'outro sinal', 'matriz beta'), silent)
  assert.equal(competitionView(b).firsts, 2)
  assert.equal(competitionView(a).firsts, 1)
  assert.ok(!JSON.stringify(competitionView(a)).includes('matriz beta'))
  const recovered = attach(JSON.parse(JSON.stringify(a)))
  attach(recovered, recovered.team[0])
  assert.deepEqual(competitionView(recovered.team[0]), competitionView(b))
})

function complete(s, donor = s) {
  const signal = reading(s)
  registerEvidence(s, signal, silent)
  const item = storeSample(donor, () => signal, silent)
  if (donor !== s) {
    donor.body.items.splice(donor.body.items.indexOf(item), 1)
    s.body.items.push(item)
  }
  s.t += 2
  fabricate(s, silent)
  progressCompetition(s, silent)
  s.t += 2
  Object.assign(signal, { advanced: true, thermal: 4, strength: 115 })
  signal.evidence.push({ instrument: 'microssonda', at: s.t })
  registerEvidence(s, signal, silent)
  assert.equal(competitionView(s).advanced, 0)
  useProbe(s, () => signal, silent)
  registerEvidence(s, signal, silent)
  assert.equal(competitionView(s).advanced, 1)
  return signal
}

test('quem chega depois pode vencer em energia. Repetir a análise ou esperar não altera a marca', () => {
  const [a, b] = rivals()
  a.body.energiaUsadaJ = 30
  complete(a)
  const first = Math.round(a.body.energiaUsadaJ)
  assert.equal(competitionView(a).firsts, 3)
  assert.deepEqual(competitionView(b).efficiency, { players: [1], joules: first, mine: null })
  b.t = 100
  const last = complete(b)
  const best = Math.round(b.body.energiaUsadaJ)
  assert.ok(first > best)
  assert.equal(competitionView(b).firsts, 0)
  b.body.energiaUsadaJ += 200
  registerEvidence(b, last, silent)
  b.t += 300
  progressCompetition(b, silent)
  assert.deepEqual(competitionView(a).efficiency, { players: [2], joules: best, mine: first })
  assert.deepEqual(competitionView(b).efficiency, { players: [2], joules: best, mine: best })
})

test('a amostra de outro orbe permite construir e pesquisar, mas não encurta a prova individual', () => {
  const [a, b] = rivals()
  complete(b, a)
  assert.equal(competitionView(b).built, true)
  assert.equal(competitionView(b).efficiency, null)
  assert.equal(competitionView(a).built, false)
})

test('a confirmação pode ser conjunta, mas a mesma porção física só sai do afloramento uma vez', () => {
  const a = create(52, 0, 0, true), b = addOrb(a, 'concorrente')
  for (const s of [a, b]) {
    Object.assign(s.body, { x: 245, y: s === a ? 170 : 182, solar: 12 })
    observeScience(s)
  }
  const { id } = scienceView(a).signals[0]
  for (const at of [1, 2]) {
    a.t = at
    for (const s of [b, a]) registerEvidence(s, measureSignal(s, id, false), silent)
    assert.equal(competitionView(a).firsts, at - 1)
  }
  assert.deepEqual(competitionView(b).records[0].players, [1, 2])
  storeSample(b, () => takeSample(b, id), silent)
  assert.throws(() => storeSample(a, () => takeSample(a, id), silent), /já foi coletada/)
  assert.equal(a.body.items.length, 0)
  assert.equal(b.body.items.length, 1)
  assert.equal(competitionView(a).confirmed, 1)
  assert.equal(competitionView(b).confirmed, 1)
})
