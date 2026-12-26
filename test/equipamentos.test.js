import test from 'node:test'
import assert from 'node:assert/strict'
import { act, advance, interrupt } from '../src/body.js'
import { create, look, object, restoreEnvironment, sense } from '../src/world.js'
import { selecionarInsumos, disponiveis, rendimento, receitas } from '../src/crafting.js'
import { requestDecision, selectDecision } from '../src/mind.js'
import {
  aoAlcance, bagLoad, canCarryMore, cell, dist, HAND_MAX_ITEMS, LIMITE_DEPOSITO, position, radius,
} from '../public/land.js'

const ignorar = () => {}
function oficina(...tipos) {
  const s = create(63)
  s.items = []
  s.seen = {}
  s.known = {}
  s.lastLook = null
  s.body.items = tipos.map((type) => ({ type, id: ++s.serial, born: 0 }))
  return s
}
function escolher(s, respostas) {
  const pedido = requestDecision(s)
  const resposta = {}
  for (const [nome, q] of Object.entries(pedido.body.questions)) {
    if (q.type === 'choice') {
      assert.ok(Object.keys(q.criteria).length >= 2)
      resposta[nome] = { choice: respostas[nome] ?? Object.keys(q.criteria)[0] }
    } else resposta[nome] = { noul: 0.1 }
  }
  return selectDecision(pedido, resposta)
}

test('A mala distingue peso e volume. As pinças têm limites próprios e não removem raízes', () => {
  const chapas = Array.from({ length: 16 }, () => ({ type: 'chapa' }))
  const sucata = Array.from({ length: 7 }, () => ({ type: 'sucata' }))
  assert.match(canCarryMore(chapas, chapas[0]).reason, /Peso/)
  assert.match(canCarryMore(sucata, sucata[0]).reason, /Volume/)
  assert.equal(canCarryMore([], { type: 'broto' }).ok, false)
  assert.equal(canCarryMore([], { type: 'broto', extraido: true }).ok, true)
  assert.equal(canCarryMore([], { type: 'conteiner' }).ok, false)
  assert.equal(canCarryMore([sucata[0]], sucata[1], false).ok, false)
  assert.equal(canCarryMore(chapas.slice(0, HAND_MAX_ITEMS), { type: 'fio' }, false).ok, false)
  assert.equal(canCarryMore([chapas[0]], { type: 'fio' }, false).ok, true)
  assert.ok(bagLoad(chapas).energyMult > bagLoad([]).energyMult)
  assert.ok(bagLoad(sucata).speedMult < bagLoad([]).speedMult)
})

test('Uma carga pesada reduz a distância percorrida e exige mais energia no mesmo intervalo', () => {
  const leve = oficina(), pesado = oficina(...Array(12).fill('chapa'))
  for (const s of [leve, pesado]) {
    act(s, { ato: 'andar', direcao: 'L', marcha: 'rapida', metros: 'longa' }, ignorar)
    for (let i = 0; i < 15; i++) advance(s, 0.1, ignorar)
  }
  assert.ok(pesado.distance < leve.distance)
  assert.ok(pesado.body.energiaUsadaJ > leve.body.energiaUsadaJ)
  assert.ok(pesado.body.integridade < leve.body.integridade)
})

test('Mover, guardar e soltar mantêm a identidade da peça e respeitam colisões e canteiros', () => {
  const s = oficina()
  const fio = object(s, 'fio', 165, 171)
  const alvo = 'v' + fio.id
  act(s, { ato: 'mover', alvo, direcao: 'L' }, ignorar)
  assert.ok(fio.vx > 0 && fio.vy === 0)
  advance(s, 1, ignorar)
  assert.ok(fio.x > 165 && fio.x <= 176)
  assert.equal(fio.vx, undefined)
  act(s, { ato: 'guardar', alvo }, ignorar)
  assert.equal(s.body.items[0].id, fio.id)
  assert.equal(s.body.items[0].x, undefined)
  assert.equal(s.items.length, 0)
  object(s, 'carcaca', 177, 171)
  s.soil[cell(160, 161)] = 'canteiro'
  for (const direcao of ['L', 'N', 'O']) act(s, { ato: 'soltar', peca: alvo, direcao }, ignorar)
  assert.equal(s.body.items.length, 0)
  assert.deepEqual(position(s.items[1]), { x: 150, y: 171 })
  assert.equal(s.items[1].id, fio.id)
})

test('Desacoplar e retomar a mala preserva todos os conteúdos e rejeita a fusão se não houver espaço', () => {
  const s = oficina(...Array(16).fill('chapa'))
  const ids = s.body.items.map((o) => o.id)
  act(s, { ato: 'deixar_mala', direcao: 'L' }, ignorar)
  assert.equal(s.body.bagWorn, false)
  const mala = s.items[0]
  assert.deepEqual(mala.items.map((o) => o.id), ids)
  assert.equal(sense(s).corpo.capacidadeItens, HAND_MAX_ITEMS)
  assert.ok(!s.seen[mala.id].items)
  const extra = object(s, 'chapa', 148, 171)
  act(s, { ato: 'guardar', alvo: 'v' + extra.id }, ignorar)
  const recuperar = escolher(s, { ato: 'pegar_mala' })
  act(s, recuperar, ignorar)
  assert.equal(s.items[0], mala)
  assert.equal(s.body.items.length, 1)
  assert.equal(s.body.bagWorn, false)
  act(s, { ato: 'soltar', peca: 'v' + extra.id, direcao: 'O' }, ignorar)
  act(s, recuperar, ignorar)
  assert.equal(s.body.bagWorn, true)
  assert.deepEqual(s.body.items.map((o) => o.id), ids)
  assert.ok(!s.body.droppedBag)
  assert.equal(s.items.length, 1)
  assert.equal(s.items[0].id, extra.id)
})

test('A desmontagem leva quatro segundos. Interromper não duplica nem consome a sucata', () => {
  const s = oficina('sucata')
  const acao = escolher(s, { ato: 'desmontar' })
  act(s, acao, ignorar)
  advance(s, 3.95, ignorar)
  assert.equal(s.body.items[0].type, 'sucata')
  interrupt(s, ignorar, 'Voz percebida')
  advance(s, 4, ignorar)
  assert.equal(s.body.items.length, 1)
  act(s, acao, ignorar)
  advance(s, 4, ignorar)
  assert.deepEqual(s.body.items.map((o) => o.type), ['chapa', 'fio'])
  assert.ok(s.body.items.every((o) => 'v' + o.id !== acao.alvo))
  assert.equal(s.items.length, 0)
})

test('A carcaça rende peças, os excedentes caem no chão e os identificadores permanecem únicos', () => {
  const s = oficina()
  s.body.bagWorn = false
  s.soil[cell(172, 171)] = 'canteiro'
  const carcaca = object(s, 'carcaca', 180, 171)
  const antes = s.serial
  act(s, escolher(s, { ato: 'desmontar' }), ignorar)
  advance(s, 4, ignorar)
  const produtos = [...s.body.items, ...s.items]
  assert.equal(s.body.items.length, 2)
  assert.equal(s.items.length, 2)
  assert.deepEqual(produtos.map((o) => o.type), rendimento(carcaca))
  assert.deepEqual(produtos.map((o) => o.id), [1, 2, 3, 4].map((n) => antes + n))
  assert.ok(s.recipes.includes('peca'))
  for (const o of s.items) {
    assert.ok(aoAlcance(s.body, o))
    assert.ok(dist(o, s.body) >= radius(o) + 6)
    assert.notEqual(s.soil[cell(o.x, o.y)], 'canteiro')
  }
  assert.ok(dist(...s.items) >= radius(s.items[0]) + radius(s.items[1]))
})

test('Cada receita usa componentes distintos e sua montagem é possível a partir do inventário mínimo', () => {
  for (const [obra, receita] of Object.entries(receitas)) {
    const s = oficina(...receita.insumos)
    const indices = selecionarInsumos(s.body.items, obra)
    assert.equal(new Set(indices).size, receita.insumos.length, obra)
    assert.equal(selecionarInsumos(s.body.items.slice(1), obra), null)
    assert.ok(disponiveis(s.body.items).includes(obra))
    const antes = s.serial
    const escolha = escolher(s, { ato: 'construir', obra, direcao: 'L' })
    act(s, escolha, ignorar)
    const produto = (receita.portatil ? s.body.items : s.items)[0]
    assert.equal(produto.type, obra)
    assert.equal(produto.id, antes + 1)
    assert.equal(s.body.items.length + s.items.length, 1)
    assert.ok(s.body.solar > 0 && !s.body.desligado)
    if (obra === 'conteiner') assert.deepEqual(produto.estoque, [])
    if (['painel_solar', 'turbina_eolica'].includes(obra)) assert.equal(produto.carga, 0)
    if (obra === 'condensador') assert.equal(produto.agua, 0)
  }
})

test('Uma construção bloqueada por um canteiro ou uma estrutura preserva os insumos e o número de série', () => {
  const s = oficina('chapa', 'chapa', 'fio', 'peca')
  s.soil[cell(175, 171)] = 'canteiro'
  object(s, 'ruina', 134, 171)
  const antes = structuredClone(s.body.items), serial = s.serial
  for (const direcao of ['L', 'O']) act(s, { ato: 'construir', obra: 'turbina_eolica', direcao }, ignorar)
  assert.equal(s.serial, serial)
  assert.deepEqual(s.body.items, antes)
  assert.equal(s.items.length, 1)
  assert.equal(s.body.energiaUsadaJ ?? 0, 0)
})

test('Um depósito distante não revela o estoque, nem indiretamente pela ação de desmontar', () => {
  const s = oficina()
  const abrigo = object(s, 'conteiner', 80, 180)
  look(s)
  const vazio = requestDecision(s)
  abrigo.estoque.push({ id: ++s.serial, type: 'agua', born: 0 })
  assert.deepEqual(requestDecision(s), vazio)
  assert.ok(!s.seen[abrigo.id].estoque && !s.seen[abrigo.id].quantidade)
  s.body.x -= 24
  look(s)
  assert.ok(sense(s).objetos[0].deposito[0].tipo === 'agua')
  assert.equal(s.seen[abrigo.id].quantidade, 1)
  assert.equal(requestDecision(s).body.questions.ato.criteria.desmontar, undefined)
  act(s, { ato: 'desmontar', alvo: 'v' + abrigo.id }, ignorar)
  advance(s, 4, ignorar)
  assert.equal(s.items[0], abrigo)
  assert.equal(abrigo.estoque.length, 1)
})

test('O contêiner permite armazenar, retomar, desmontar carga e montar componentes com a porta fechada', () => {
  const s = oficina('sucata', 'circuito')
  const abrigo = object(s, 'conteiner', 100, 180)
  const saida = position(s.body), circuito = s.body.items[1]
  act(s, escolher(s, { ato: 'entrar' }), ignorar)
  assert.equal(s.plan.kind, 'passagem')
  advance(s, 6, ignorar)
  assert.equal(s.body.inside.id, abrigo.id)
  act(s, escolher(s, { ato: 'depositar', item_depositar: 'v' + circuito.id }), ignorar)
  assert.equal(abrigo.estoque[0].id, circuito.id)
  const copia = JSON.parse(JSON.stringify(s))
  restoreEnvironment(copia)
  const menu = requestDecision(copia).body.questions.ato.criteria
  for (const proibida of ['andar', 'entrar', 'cavar', 'explorar', 'vasculhar', 'soltar', 'deixar_mala', 'guardar'])
    assert.equal(menu[proibida], undefined, proibida)
  act(copia, escolher(copia, { ato: 'desmontar' }), ignorar)
  advance(copia, 4, ignorar)
  act(copia, escolher(copia, { ato: 'retirar' }), ignorar)
  assert.equal(copia.items[0].estoque.length, 0)
  assert.deepEqual(copia.body.items.map((o) => o.type), ['chapa', 'fio', 'circuito'])
  assert.deepEqual(disponiveis(copia.body.items, true).sort(), ['controlador', 'peca'])
  act(copia, escolher(copia, { ato: 'construir', obra: 'peca' }), ignorar)
  assert.deepEqual(copia.body.items.map((o) => o.type), ['fio', 'peca'])
  act(copia, escolher(copia, { ato: 'sair' }), ignorar)
  advance(copia, 6, ignorar)
  assert.deepEqual(position(copia.body), saida)
  assert.equal(copia.body.inside, null)
  assert.equal(copia.items.length, 1)
})

test('O depósito cheio e a retirada acima da capacidade das pinças mantêm o item na origem', () => {
  const s = oficina('fio', 'chapa')
  const abrigo = object(s, 'conteiner', 100, 180)
  abrigo.estoque = Array.from({ length: LIMITE_DEPOSITO }, () => ({ type: 'fio', id: ++s.serial }))
  const alvo = 'v' + abrigo.id
  s.body.bagWorn = false
  const anterior = structuredClone([s.body.items, abrigo.estoque])
  act(s, { ato: 'depositar', alvo, peca: 'v' + s.body.items[0].id }, ignorar)
  act(s, { ato: 'retirar', alvo, peca: 'v' + abrigo.estoque[0].id }, ignorar)
  assert.deepEqual([s.body.items, abrigo.estoque], anterior)
})
