import test from 'node:test'
import assert from 'node:assert/strict'
import { act, advance, interrupt } from '../src/body.js'
import { requestDecision, selectDecision } from '../src/mind.js'
import { create, look, object, restoreEnvironment, sense } from '../src/world.js'
import { locaisDeTrabalho } from '../src/field.js'
import { door, blocked, cell, dist, UNIT } from '../public/land.js'

function field() {
  const s = create(83)
  s.items = []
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
  acordar: 'vida',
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
  const close = object(s, 'chapa', 166, 211, false, 2)
  const other = object(s, 'chapa', 202, 211, false, 2)
  const estrutura = object(s, 'ruina', 125, 202)
  const req = requestDecision(s, true)
  const q = req.body.questions
  assert.ok(q.distante)
  assert.equal(q.alvo_aproximar.criteria['v' + close.id], undefined)
  assert.equal(q.alvo_guardar.criteria['v' + estrutura.id], undefined)
  assert.equal(q.ato.criteria.entrar, undefined)
  assert.equal(q.ato.criteria.soltar, undefined)
  assert.equal(q.ato.criteria.plantar, undefined)
  assert.equal(q.ato.criteria.construir, undefined)
  assert.equal(Object.keys(q).filter((name) => name.startsWith('reconhecer_')).length, 2)
  assert.equal(
    Object.keys(requestDecision(s, false).body.questions).filter((name) => name.startsWith('reconhecer_'))
      .length,
    3,
  )
  assert.ok(!Object.keys(q).some((name) => /^(mover|guardar|vasculhar|recarregar)_v/.test(name)))
  const d = decide(s, {
    ato: 'guardar',
    alvo_guardar: 'v' + other.id,
    ['reconhecer_v' + close.id]: 'recurso',
    distante: 'ir',
    acordar: 'nada',
    marcha: 'normal',
  })
  assert.equal(d.alvo, 'v' + other.id)
  assert.equal(d.hipotese, 'recurso')
  assert.equal(d.foraDeAlcance, 'ir')
  assert.equal(d.intencao, undefined)
  const near = decide(s, { ato: 'mover', alvo_mover: 'v' + close.id })
  assert.equal(near.foraDeAlcance, undefined)
  assert.equal(near.acordar, undefined)
})
test('Escolher uma interação distante permite chegar e agir uma única vez, inclusive após recarregar', () => {
  const s = field(),
    events = []
  const emit = (type, data) => events.push({ type, data })
  const o = object(s, 'peca', 210, 202)
  const d = decide(s, { ato: 'guardar', distante: 'ir', acordar: 'vida' })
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
test('A chegada não recolhe um recurso alterado, substituído ou abandonado após ouvir a voz', () => {
  for (const mode of ['alterado', 'trocado', 'voz', 'desvio']) {
    const s = field()
    const o = object(s, 'pilha', 206, 202)
    const d = decide(s, { ato: 'guardar', distante: 'ir', acordar: 'nada' })
    const events = []
    const emit = (type) => events.push(type)
    act(s, d, emit)
    if (mode === 'alterado') o.type = 'sucata'
    if (mode === 'trocado') {
      s.items = []
      object(s, 'pilha', 206, 202)
    }
    if (mode === 'voz') interrupt(s, emit, 'Voz percebida')
    if (mode === 'desvio') object(s, 'carcaca', 178, 202)
    finish(s, emit)
    assert.equal(events.includes('interacao'), false)
    assert.equal(s.items.filter((o) => ['pilha', 'sucata'].includes(o.type)).length, 1)
    assert.equal(s.body.items.length, 0)
  }
})
test('Um broto que entra no alcance visual desperta o piloto uma única vez por aproximação', () => {
  const s = field(),
    notes = []
  const o = object(s, 'broto', 234, 202, true)
  function move(direcao, metros = 'curta') {
    const record = (type, data) => {
      if (type === 'percepcao') notes.push(data.label)
    }
    act(s, { ...walk, direcao, metros }, record)
    finish(s, record)
  }
  assert.equal(s.missao.descobertas.length, 0)
  move('L', 'media')
  assert.equal(s.wake, 'Sinal de vida à vista')
  assert.deepEqual(s.missao.descobertas, [o.especie])
  assert.ok(notes.some((label) => label.includes('À vista')))
  move('L')
  assert.equal(s.wake, 'Destino alcançado')
  assert.deepEqual(s.missao.descobertas, [o.especie])
})
test('Um contato sucessivo pode contornar uma barreira, com trajetória, tempo e energia físicos', () => {
  const s = field()
  s.feedback = { desvio: { baixoM: 1 }, deslocamentoM: 1 }
  const log = []
  const emit = (type, data) => log.push({ type, data })
  object(s, 'carcaca', 172, 202)
  act(s, { ...walk, acordar: 'nada' }, emit)
  const start = { ...s.body }
  finish(s, emit, () => assert.equal(blocked(s, s.body), null))
  assert.equal(s.wake, 'Fim do desvio por reflexo')
  assert.ok(s.distance > 2 && s.distance <= 3.001)
  assert.ok(dist(start, s.body) > UNIT)
  assert.ok(s.t > 1 && s.t < 6 && s.body.energiaUsadaJ > 0)
  assert.ok(log.some((e) => e.type === 'trecho_planejado'))
  assert.equal(log.filter((e) => e.type === 'decisao').length, 1)
})
test('Uma exploração tem um só turno e uma imagem, e desvia sem atravessar objetos', () => {
  const s = field()
  object(s, 'ruina', 190, 202)
  const events = []
  const emit = (type) => events.push(type)
  act(s, decide(s, { ato: 'explorar', rumo: 'L', trecho: 'media', marcha: 'normal', acordar: 'nada' }), emit)
  finish(s, emit, () => assert.equal(blocked(s, s.body), null))
  assert.equal(s.wake, 'Destino alcançado')
  assert.ok(Math.abs(s.distance - 8) < 0.01)
  assert.ok(s.t >= 8 / 3 && s.t < 20)
  assert.equal(s.turn, 1)
  assert.equal(events.filter((e) => e === 'trecho_planejado').length, 7)
  const state = requestDecision(s).body.state
  assert.equal(state.length, 2)
  assert.ok(JSON.parse(state[0]).percurso.locais.length >= 2)
})
test('Um contêiner só desperta ao entrar em vista. A memória não atualiza o mundo oculto', () => {
  const s = field()
  const abrigo = object(s, 'conteiner', 32, 211)
  assert.equal(sense(s).marcosLembrados.length, 0)
  act(s, { ...walk, direcao: 'O', acordar: 'marco' }, noop)
  finish(s)
  assert.equal(s.wake, 'Ponto de referência à vista')
  assert.ok(dist(s.body, door(abrigo)) <= 66)
  s.body.x = 180
  look(s)
  const obs = sense(s)
  assert.equal(obs.objetos.length, 0)
  assert.equal(obs.marcosLembrados.length, 1)
  s.items = []
  assert.deepEqual(sense(s).marcosLembrados, obs.marcosLembrados)
  assert.equal(requestDecision(s).body.questions.ato.criteria.entrar, undefined)
})
test('Solo oco rende um único material. É possível guardá-lo em um contêiner', () => {
  const s = field()
  let key
  for (let x = 160; x < 240 && !key; x++) {
    s.body.x = x
    key = locaisDeTrabalho(s).oco[0]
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
  assert.ok(['agua', 'substrato', 'peca', 'sucata'].includes(o.type))
  act(s, decide(s, { ato: 'guardar' }), emit)
  assert.equal(s.body.items.length, 1)
  delete s.soil[cell(o.x, o.y)]
  dig()
  assert.equal(events.filter((e) => e.type === 'achado').length, 1)
  const abrigo = object(s, 'conteiner', s.body.x - 60, s.body.y + 9)
  act(s, decide(s, { ato: 'depositar' }), emit)
  assert.equal(abrigo.estoque[0].id, o.id)
  assert.equal(s.body.items.length, 0)
  assert.equal(events.filter((e) => e.type === 'estoque').length, 1)
})
test('A decisão de plantio exige broto vivo e canteiro úmido. O plantio conserva a espécie', () => {
  const s = field()
  const matriz = object(s, 'grama', 149, 202, true)
  s.body.items.push(...['agua', 'substrato'].map((type) => ({ id: ++s.serial, type })))
  assert.equal(requestDecision(s).body.questions.ato.criteria.plantar, undefined)
  s.soil[cell(170, 202)] = 'terra'
  act(s, decide(s, { ato: 'preparar', preparo: 'L' }), noop)
  assert.equal(requestDecision(s).body.questions.ato.criteria.plantar, undefined)
  act(s, decide(s, { ato: 'extrair' }), noop)
  assert.ok(s.body.items[0].vigor < matriz.vigor)
  act(s, decide(s, { ato: 'plantar', canteiro: 'L' }), noop)
  assert.equal(s.items[1].especie, matriz.especie)
  assert.equal(s.items[1].type, 'broto')
  assert.equal(s.body.items.length, 0)
})
