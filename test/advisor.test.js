import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { DecisionBudget } from '../cloud/decision-budget.js'
import { Advisor, advisorView, chooseBranch, connectAdvisor, disconnectAdvisor, setObjective, validateObjective } from '../src/advisor.js'
import { decodeChoices, decisionRequest, MODEL } from '../src/jev-request.js'
import { installFirmware } from '../src/firmware.js'
import { create } from '../src/world.js'
import { progress } from '../public/journey.js'
import { Station } from '../src/station.js'
import { Life } from '../src/life.js'
import { scienceView } from '../src/science.js'
import { UNIT } from '../public/land.js'
import { detail, projection } from '../public/perspective.js'

function expedition(at = 46, seed = 52) {
  const app = new Life({ current() {}, save() {}, start(s) { s.id = 1 }, continuous: true })
  app.create = () => create(seed, 0, 0, true, true)
  app.start()
  app.tick(at)
  connectAdvisor(app.s, true)
  return app
}

function budget() {
  const db = new DatabaseSync(':memory:')
  return new DecisionBudget({
    sql: { exec(sql, ...args) {
      const q = db.prepare(sql)
      return q.columns().length ? q.all(...args) : q.run(...args)
    } },
    transactionSync: (fn) => fn(),
  })
}

const proposal = (body, choices = {}) => {
  const answers = {}
  for (const [id, q] of Object.entries(body.questions))
    answers[id] = { type: 'choice', choice: choices[id] ?? Object.keys(q.criteria)[0] }
  return { model: MODEL + '-20261216', answers, usage: { cost: 0.000034566 } }
}

function pilot(options = {}) {
  return new Advisor({ clock: () => 360000, key: 'teste-local', budget: budget(),
    fetcher: async (_, request) => Response.json(proposal(JSON.parse(request.body), { rota: 'L', bloqueio: 'NE' })),
    ...options })
}

test('a decisão leva um recorte observado, objetivo e medições, sem dados de identidade, chave ou firmware', () => {
  const { s } = expedition()
  s.identity = 'participante-privado'
  s.messages = ['segredo-de-teste']
  installFirmware(s, { source: 'orbe 1\n# codigo-privado\nelse -> wait' }, () => {})
  installFirmware(s, { factory: true }, () => {})
  setObjective(s, { text: '  Examine o leste.  ' })
  const req = decisionRequest(s), context = JSON.parse(req.state[0])
  assert.equal(context.objetivo, 'Examine o leste.')
  assert.ok(context.leituras.length && context.sinais.length)
  assert.equal(Object.keys(req.questions).length, 4)
  assert.deepEqual(req.provider.max_price, { prompt: 0.05, completion: 0, request: 0 })
  assert.match(req.state[1].image_url.url, /^data:image\/png;base64,iVBOR/)
  assert.doesNotMatch(req.state[0], /participante-privado|segredo-de-teste|codigo-privado|seed|worldKey|identity|password|registers/)
  assert.equal(decodeChoices(req, proposal(req, { retorno: 'executar' })), undefined)
  assert.equal(decodeChoices(req, { ...proposal(req), model: MODEL + '0' }), undefined)
  assert.equal(decodeChoices(req, { model: MODEL, answers: {} }), undefined)
  assert.throws(() => validateObjective({ text: 'x'.repeat(241) }))
  assert.throws(() => validateObjective({ text: 'amostra', model: 'outro' }))
  assert.throws(() => validateObjective({ text: 'Bearer segredo-de-teste' }))
})

test('a bifurcação da rota usa uma decisão por ramo e preserva ferramentas e emergência', async () => {
  const { s } = expedition(), a = pilot()
  const result = a.poll(s)
  assert.equal(advisorView(s).status, 'thinking')
  assert.equal(a.poll(s), undefined)
  await result
  assert.equal(advisorView(s).status, 'planned')
  const pick = (phase) => chooseBranch(s, phase, scienceView(s))
  assert.equal(pick('collect'), undefined)
  s.pilot.evacuating = true
  assert.equal(pick('explore'), undefined)
  s.pilot.evacuating = false
  s.pilot.failures = 0
  assert.equal(pick('explore').degrees, 0)
  assert.equal(pick('explore'), undefined)
  s.pilot.failures++
  assert.equal(pick('explore').degrees, -45)
  assert.equal(pick('approach').op, 'approach')
  assert.equal(pick('approach'), undefined)
  disconnectAdvisor(s)
  connectAdvisor(s, true)
  assert.equal(a.poll(s), undefined)
})

test('o motor navega usando o JEV e registra só decisões realmente executadas', async () => {
  const app = expedition()
  const s = app.s
  setObjective(s, { text: 'Siga para leste.' })
  await pilot().poll(s)
  for (let n = 0; n < 14 && !advisorView(s).last; n++) app.tick(1)
  assert.match(advisorView(s).last, /leste|sinal|nordeste/)
  assert.ok(s.distance > 0)
  assert.ok(s.brief.recent.length === 1)
})

test('metas substituídas, distância, tempo, clima, troca de firmware e desconexão invalidam o plano', async () => {
  const app = expedition()
  const s = app.s
  let now = 100000
  const a = pilot({ clock: () => now })
  for (const change of [
    () => setObjective(s, { text: 'Investigue outra região.' }),
    () => { s.t += 25 },
    () => { s.body.x += 13 * UNIT },
    () => { s.weather = 'Vento forte' },
    () => installFirmware(s, { factory: true }, () => {}),
    () => { disconnectAdvisor(s); connectAdvisor(s, true) },
  ]) {
    const original = { x: s.body.x, t: s.t, weather: s.weather }
    const pending = a.poll(s)
    assert.ok(pending)
    change()
    await pending
    assert.equal(chooseBranch(s, 'explore', scienceView(s)), undefined)
    assert.notEqual(advisorView(s).status, 'planned')
    s.body.x = original.x
    s.t = original.t
    s.weather = original.weather
    now += 20000
  }
  s.firmware.version = 1
  assert.equal(a.poll(s), undefined)
  assert.equal(advisorView(s).status, 'firmware')
  s.firmware.version = 0
  disconnectAdvisor(s)
  assert.equal(a.poll(s), undefined)
})

test('a consulta não suspende a simulação e uma falha limita novas chamadas', async () => {
  const app = expedition(), s = app.s
  let fail, sent = 0, now = 800000
  const a = pilot({ clock: () => now, fetcher: async (url, req) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/decisions')
    assert.equal(req.redirect, 'manual')
    assert.equal(req.headers.Authorization, 'Bearer teste-local')
    sent++
    return new Promise((resolve) => { fail = () => resolve(new Response(null, { status: 401 })) })
  } })
  const initial = s.distance
  const request = a.poll(s)
  app.tick(3)
  assert.ok(s.distance > initial)
  fail()
  await request
  assert.equal(advisorView(s).status, 'unavailable')
  now += 61000
  assert.equal(a.poll(s), undefined)
  assert.equal(sent, 1)
})

test('as reservas sobrevivem a reinícios, recibos ausentes, virada do dia e disputa do limite global', () => {
  let ledger = budget()
  const spend = (player) => ledger.storage.sql.exec('SELECT spent FROM decision_cost WHERE player=?', player)[0].spent
  const ticket = ledger.reserve(1, 0)
  assert.ok(ledger.settle(ticket, 0.000034566))
  assert.equal(ledger.settle(ticket, 0), false)
  assert.equal(spend(1), 35)
  const orphan = ledger.reserve(1, 0)
  assert.equal(ledger.settle(orphan, NaN), false)
  for (let i = 0; i < 6; i++) assert.ok(ledger.reserve(1, 0))
  ledger = new DecisionBudget(ledger.storage)
  assert.equal(ledger.reserve(1, 0), undefined)
  assert.equal(spend(1), 98035)
  for (let i = 0; i < 63; i++) assert.ok(ledger.reserve(2 + i % 9, 0))
  const last = ledger.reserve(11, 0)
  assert.ok(last)
  assert.equal(ledger.reserve(12, 0), undefined)
  assert.ok(spend(0) <= 1000000)
  assert.ok(ledger.reserve(12, 86400000))
  ledger.settle(last, 0.00001)
  assert.equal(spend(0), 14000)
  assert.equal(ledger.reserve(8, 0), undefined)
})

test('novo objetivo sai da base, pode voltar pelo JEV e admite outra saída sem trocar o programa', async () => {
  const app = expedition(205, 103), s = app.s
  app.objectives = true
  const radio = app.station = new Station(app)
  assert.ok(s.body.inside && s.pilot.recovery)
  radio.send(s, 'objective', { text: 'Observe o entorno e retorne.' }, 1, 'ida')
  app.tick(7)
  assert.ok(!s.body.inside && !s.pilot.recovery)
  assert.ok(advisorView(s).sortie)
  assert.equal(progress(app.view()).title, 'Nova saída')
  const a = pilot({ fetcher: async (_, request) =>
    Response.json(proposal(JSON.parse(request.body), { retorno: 'voltar' })) })
  await a.poll(s)
  assert.equal(advisorView(s).status, 'planned')
  app.tick(35)
  assert.ok(advisorView(s).home && s.body.inside)
  assert.equal(progress(app.view()).page, 'objective')
  radio.send(s, 'objective', { text: 'Prossiga por uma segunda rota.' }, 2, 'outra')
  app.tick(8)
  assert.ok(!s.body.inside && advisorView(s).sortie)
  assert.ok(app.view().expedition.firmware.factory)
})

test('o visor olha por oito eixos, aproxima objetos e preserva uma silhueta até o horizonte', () => {
  const center = { x: 40, y: 15 }
  const east = projection(center, 390, 6, 290, 480, 2, 310)
  assert.equal(east(center), null)
  assert.equal(east({ x: 12, y: 15 }), null)
  assert.equal(east({ x: 55, y: 15 }).x, 195)
  assert.ok(east({ x: 55, y: 28 }).x > 195)
  assert.equal(detail(150, 2 * UNIT), 3)
  assert.equal(detail(150, 12 * UNIT), 2)
  assert.equal(detail(150, 20 * UNIT), 1)
  assert.equal(detail(150, 37 * UNIT), 0)
  const far = east({ x: 1500, y: 15 })
  assert.ok(far.y > 290 && far.size > 0 && far.size < 1)
  const ne = projection(center, 390, 6, 290, 480, 1, 310)
  assert.ok(Math.abs(ne({ x: 70, y: -15 }).x - 195) < 0.01)
})
