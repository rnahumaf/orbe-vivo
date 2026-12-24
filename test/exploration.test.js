import test from 'node:test'
import assert from 'node:assert/strict'
import { act, advance, interrupt } from '../src/body.js'
import { requestDecision, selectDecision } from '../src/mind.js'
import { create, ecology, look, object, restoreEnvironment, sense } from '../src/world.js'
import { hollowGround, order, price } from '../src/field.js'
import { blocked, cell, dist, UNIT } from '../public/land.js'

function field() {
  const s = create(83)
  s.items = []
  s.fauna = []
  s.seen = {}
  s.known = {}
  s.body.y = 202
  s.lastLook = null
  s.recallAt = 10000
  look(s)
  return s
}
const noop = () => {}
const walk = {
  ato: 'andar',
  direcao: 'L',
  metros: 'media',
  forma: 'reta',
  marcha: 'rapida',
  acordar: 'cheiro',
}
function finish(s, emit = noop, each = noop) {
  for (let i = 0; i < 3000 && s.plan; i++) {
    advance(s, 0.1, emit)
    each()
  }
  assert.equal(s.plan, null)
}
function decide(s, overrides, compact = true) {
  const req = requestDecision(s, compact)
  const answers = {}
  for (const [key, q] of Object.entries(req.body.questions)) {
    if (q.type === 'choice') {
      const keys = Object.keys(q.criteria)
      assert.ok(keys.length >= 2, key)
      answers[key] = { choice: overrides[key] ?? keys[0] }
    } else answers[key] = { noul: 0.1 }
  }
  return selectDecision(req, answers)
}
test('O Jev compartilha condições, distingue alvos e não pede aproximação de algo já ao alcance', () => {
  const s = field()
  const close = object(s, 'fruto', 166, 211)
  const other = object(s, 'fruto', 202, 211)
  close.species = other.species = 2
  const tree = object(s, 'arvore', 125, 202)
  const req = requestDecision(s, true)
  const q = req.body.questions
  assert.ok(q.distante)
  assert.equal(q.alvo_aproximar.criteria['v' + close.id], undefined)
  assert.equal(q.alvo_guardar.criteria['v' + tree.id], undefined)
  assert.equal(q.ato.criteria.trocar, undefined)
  assert.equal(q.ato.criteria.soltar, undefined)
  assert.equal(q.ato.criteria.plantar, undefined)
  assert.equal(q.ato.criteria.construir, undefined)
  assert.equal(Object.keys(q).filter((name) => name.startsWith('reconhecer_')).length, 2)
  assert.equal(
    Object.keys(requestDecision(s, false).body.questions).filter((name) => name.startsWith('reconhecer_'))
      .length,
    3,
  )
  assert.ok(!Object.keys(q).some((name) => /^(empurrar|mover|guardar|tratar|comer|trocar)_v/.test(name)))
  const d = decide(s, {
    ato: 'guardar',
    alvo_guardar: 'v' + other.id,
    distante: 'ir',
    acordar: 'nada',
    marcha: 'normal',
  })
  assert.equal(d.alvo, 'v' + other.id)
  assert.equal(d.hipotese, 'alimento')
  assert.equal(d.foraDeAlcance, 'ir')
  assert.equal(d.intencao, undefined)
  const near = decide(s, { ato: 'comer', alvo_comer: 'v' + close.id })
  assert.equal(near.foraDeAlcance, undefined)
  assert.equal(near.acordar, undefined)
})
test('Escolher uma interação distante permite chegar e agir uma única vez, inclusive após recarregar', () => {
  const s = field(),
    events = []
  const emit = (type, data) => events.push({ type, data })
  const o = object(s, 'fruto', 210, 202)
  const d = decide(s, { ato: 'guardar', distante: 'ir', acordar: 'cheiro' })
  assert.equal(d.alvo, 'v' + o.id)
  act(s, d, emit)
  assert.equal(s.body.items.length, 0)
  advance(s, 0.1, emit)
  const restored = JSON.parse(JSON.stringify(s))
  restoreEnvironment(restored)
  finish(restored, emit)
  assert.equal(restored.turn, 1)
  assert.ok(restored.distance > 1.8)
  assert.equal(events.filter((e) => e.type === 'interacao').length, 1)
  assert.equal(events.filter((e) => e.type === 'decisao').length, 1)
  assert.equal(restored.body.items[0].id, o.id)
  assert.equal(
    restored.items.some((i) => i.id === o.id),
    false,
  )
})
test('A chegada não consome um fruto alterado, substituído ou abandonado após ouvir a voz', () => {
  for (const mode of ['alterado', 'trocado', 'voz', 'desvio']) {
    const s = field()
    const o = object(s, 'fruto', 206, 202)
    const d = decide(s, { ato: 'comer', distante: 'ir', acordar: 'nada' })
    const events = []
    const emit = (type) => events.push(type)
    act(s, d, emit)
    if (mode === 'alterado') o.rot = true
    if (mode === 'trocado') {
      s.items = []
      object(s, 'fruto', 206, 202)
    }
    if (mode === 'voz') interrupt(s, emit, 'Voz percebida')
    if (mode === 'desvio') object(s, 'arvore', 178, 202)
    finish(s, emit)
    assert.equal(events.includes('interacao'), false)
    assert.equal(s.items.filter((o) => o.type === 'fruto').length, 1)
    assert.equal(s.body.ill, false)
  }
})
test('O mesmo aroma na borda do alcance só desperta uma vez. Um aroma diferente pode interromper', () => {
  const s = field(),
    notes = []
  object(s, 'fruto', 182, 202).species = 0
  function move(direcao, metros = 'curta') {
    const record = (type, data) => {
      if (type === 'percepcao') notes.push(data.label)
    }
    act(s, { ...walk, direcao, metros }, record)
    finish(s, record)
  }
  move('L')
  assert.equal(s.wake, 'Mudança de cheiro')
  assert.match(sense(s).odor, /doce/)
  move('O')
  assert.equal(s.wake, 'Destino alcançado')
  move('L', 'media')
  assert.equal(s.wake, 'Destino alcançado')
  assert.ok(notes.filter((label) => label.startsWith('Olfato')).length >= 3)
  object(s, 'fruto', Math.round(s.body.x + 26), 202).species = 2
  move('L', 'media')
  assert.equal(s.wake, 'Mudança de cheiro')
  assert.match(sense(s).odor, /cítrico/)
})
test('Um contato sucessivo pode contornar uma barreira, com trajetória, tempo e energia físicos', () => {
  const s = field()
  s.feedback = { desvio: { baixoM: 1 }, deslocamentoM: 1 }
  const log = []
  const emit = (type, data) => log.push({ type, data })
  object(s, 'arvore', 171, 202)
  act(s, { ...walk, acordar: 'nada' }, emit)
  const start = { ...s.body }
  finish(s, emit, () => assert.equal(blocked(s, s.body), null))
  assert.equal(s.wake, 'Fim do desvio por reflexo')
  assert.ok(s.distance > 2 && s.distance <= 3.001)
  assert.ok(dist(start, s.body) > UNIT)
  assert.ok(s.t > 6 && s.body.energy < 100)
  assert.ok(log.some((e) => e.type === 'trecho_planejado'))
  assert.equal(log.filter((e) => e.type === 'decisao').length, 1)
})
test('Uma exploração tem um só turno e uma imagem, e desvia sem atravessar objetos', () => {
  const s = field()
  object(s, 'arvore', 190, 202)
  const events = []
  const emit = (type) => events.push(type)
  act(s, decide(s, { ato: 'explorar', rumo: 'L', trecho: 'media', marcha: 'normal', acordar: 'nada' }), emit)
  finish(s, emit, () => assert.equal(blocked(s, s.body), null))
  assert.equal(s.wake, 'Destino alcançado')
  assert.ok(Math.abs(s.distance - 8) < 0.01)
  assert.ok(s.t > 20)
  assert.equal(s.turn, 1)
  assert.equal(events.filter((e) => e === 'trecho_planejado').length, 7)
  const state = requestDecision(s).body.state
  assert.equal(state.length, 2)
  assert.ok(JSON.parse(state[0]).percurso.locais.length >= 2)
})
test('Um balcão só desperta ao entrar em vista. O registro continua disponível sem atualizar o mundo oculto', () => {
  const s = field()
  const shop = object(s, 'loja', 241, 202)
  assert.equal(sense(s).marcosLembrados.length, 0)
  act(s, { ...walk, acordar: 'marco' }, noop)
  finish(s)
  assert.equal(s.wake, 'Ponto de referência à vista')
  assert.ok(dist(s.body, shop) <= 66)
  s.body.x = 140
  look(s)
  const obs = sense(s)
  assert.equal(obs.objetos.length, 0)
  assert.equal(obs.marcosLembrados.length, 1)
  s.items = []
  assert.deepEqual(sense(s).marcosLembrados, obs.marcosLembrados)
  assert.equal(requestDecision(s).body.questions.ato.criteria.trocar, undefined)
})
test('Solo oco rende um único material, mesmo quando a trilha cobre a escavação. É possível vender a peça', () => {
  const s = field()
  let key
  for (let x = 160; x < 240 && !key; x++) {
    s.body.x = x
    key = hollowGround(s)[0]
  }
  assert.ok(key)
  const events = []
  const emit = (type, data) => events.push({ type, data })
  const dig = () => {
    act(s, { ato: 'cavar', direcao: key }, emit)
    advance(s, 6, emit)
  }
  dig()
  const o = s.items[0]
  assert.ok(o.traits.build)
  act(s, decide(s, { ato: 'guardar' }), emit)
  assert.equal(s.body.items.length, 1)
  s.soil[cell(o.x, o.y)] = 'caminho'
  dig()
  assert.equal(events.filter((e) => e.type === 'achado').length, 1)
  object(s, 'loja', s.body.x + 24, s.body.y)
  act(s, decide(s, { ato: 'trocar' }), emit)
  assert.equal(s.body.coins, 3)
  assert.equal(s.body.items.length, 0)
  assert.equal(events.filter((e) => e.type === 'venda').length, 1)
})
test('O plantio conserva a espécie. A encomenda observada muda com o dia e não vale para fruto estragado', () => {
  const s = field()
  s.soil[cell(169, 202)] = 'terra'
  s.body.items.push({ id: ++s.serial, type: 'fruto', species: 2, born: 0 })
  const d = decide(s, { ato: 'plantar', canteiro: 'L' })
  act(s, d, noop)
  const plant = s.items[0]
  assert.equal(plant.species, 2)
  assert.equal(plant.type, 'broto')
  assert.equal(s.body.items.length, 0)
  for (let i = 1; i <= 120 && plant.type === 'broto'; i++) {
    s.t = i * 60
    ecology(s, noop)
  }
  assert.equal(plant.type, 'arvore')
  assert.equal(plant.species, 2)
  const shop = object(s, 'loja', 130, 202)
  const fruit = { type: 'fruto', species: order(shop, s.clock) }
  assert.equal(price(fruit, shop, s.clock), 5)
  assert.equal(price(fruit, shop, s.clock + 86400), 2)
  assert.equal(price({ ...fruit, rot: true }, shop, s.clock), 0)
})
