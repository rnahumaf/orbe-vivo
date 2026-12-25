import test from 'node:test'
import assert from 'node:assert/strict'
import { BAG_LIMIT, activeItems } from '../public/land.js'
import { MeshBatch, VERTEX_STRIDE, buildWorldMeshes } from '../public/mesh3d.js'
import { create, sense } from '../src/world.js'
import { act, advance } from '../src/body.js'
import { requestDecision } from '../src/mind.js'
import { availableMeals, bagSummary, discoverRecipes, makeElementTraits } from '../src/crafting.js'
import { FLOOR_HEIGHT, ensureInterior } from '../src/interior.js'

const emitOf = (list) => (type, data) => list.push({ type, ...data })
const world = (seed) => {
  const s = create(seed)
  s.items = []
  s.fauna = []
  s.climateAt = 1e6
  s.organicAt = 1e6
  return s
}

function makeItem(s, type, x, y, extra = {}) {
  const item = { id: ++s.serial, type, x, y, born: s.t, ...extra }
  const traits = makeElementTraits(type)
  if (traits && !item.traits) item.traits = traits
  return item
}

test('A bolsa suporta até 100 objetos, permite descartar itens para abrir espaço e resume o inventário', () => {
  assert.equal(BAG_LIMIT, 100)
  const s = world(91)
  s.body.items = []
  for (let i = 0; i < 100; i++) {
    s.body.items.push(makeItem(s, i % 2 === 0 ? 'bloco_pedra' : 'tabua_madeira', s.body.x, s.body.y))
  }
  assert.equal(s.body.items.length, 100)

  // Tenta pegar um 101º objeto ao alcance -> deve recusar sem apagar do mundo
  const extra = makeItem(s, 'quartzo', s.body.x + 4, s.body.y)
  s.items.push(extra)
  const obsFull = sense(s)
  const sig = obsFull.objetos.find((o) => o.sinal === 'v' + extra.id)?.sinal
  assert.ok(sig, 'quartzo próximo deve estar visível')
  const events = []
  act(s, { ato: 'guardar', alvo: sig }, emitOf(events))
  assert.equal(s.body.items.length, 100)
  assert.ok(s.items.some((o) => o.id === extra.id), 'objeto não deve sumir se bolsa estiver cheia')

  // Remove 1 item da bolsa para abrir espaço e guarda o quartzo
  act(s, { ato: 'soltar', bolsa: 'primeiro', direcao: 'L' }, emitOf(events))
  assert.equal(s.body.items.length, 99)

  const obsSpace = sense(s)
  const sig2 = obsSpace.objetos.find((o) => o.sinal === 'v' + extra.id)?.sinal
  act(s, { ato: 'guardar', alvo: sig2 }, emitOf(events))
  assert.equal(s.body.items.length, 100)
  assert.ok(s.body.items.some((o) => o.type === 'quartzo'))
  assert.ok(!s.items.some((o) => o.id === extra.id))

  const resumo = bagSummary(s.body.items)
  assert.equal(resumo.bloco_pedra, 49)
  assert.equal(resumo.tabua_madeira, 50)
  assert.equal(resumo.quartzo, 1)
})

test('Desmontar objetos físicos modifica o mundo real, gera elementos fundamentais e ensina novas receitas', () => {
  const s = world(92)
  const events = []
  const stone = makeItem(s, 'pedra', s.body.x + 8, s.body.y, { size: 7, composition: 2 })
  const log = makeItem(s, 'tronco', s.body.x - 8, s.body.y)
  s.items.push(stone, log)

  // Desmonta pedra -> inicia trabalho de 4s e ao concluir remove a pedra e gera elementos básicos
  let obs = sense(s)
  const stoneSig = obs.objetos.find((o) => o.sinal === 'v' + stone.id)?.sinal
  assert.ok(stoneSig)
  act(s, { ato: 'desmontar', alvo: stoneSig }, emitOf(events))
  assert.equal(s.plan?.kind, 'desmontagem')
  for (let i = 0; i < 6; i++) advance(s, 1, emitOf(events))
  assert.ok(!s.items.some((o) => o.id === stone.id), 'pedra desmontada deve sair do mundo físico')
  const yieldedStone = [
    ...s.body.items,
    ...s.items.filter((o) => ['bloco_pedra', 'quartzo', 'argila'].includes(o.type)),
  ]
  assert.ok(yieldedStone.some((o) => o.type === 'bloco_pedra'), 'desmontar pedra deve render bloco_pedra')
  assert.ok(events.some((e) => e.type === 'desconstrucao'))

  // Desmonta tronco -> gera tábua de madeira e graveto e desbloqueia receitas estruturais/mobília
  obs = sense(s)
  const logSig = obs.objetos.find((o) => o.sinal === 'v' + log.id)?.sinal
  assert.ok(logSig)
  act(s, { ato: 'desmontar', alvo: logSig }, emitOf(events))
  for (let i = 0; i < 6; i++) advance(s, 1, emitOf(events))
  assert.ok(!s.items.some((o) => o.id === log.id), 'tronco desmontado deve sair do mundo')
  assert.ok(
    s.body.items.some((o) => o.type === 'tabua_madeira') || s.items.some((o) => o.type === 'tabua_madeira'),
    'desmontar tronco deve gerar tábuas de madeira',
  )
  assert.ok(s.recipes.includes('parede'), 'deve aprender receita de parede')
  assert.ok(s.recipes.includes('mesa') || s.recipes.includes('cadeira'), 'deve aprender mobília com madeira')
})

test('O organismo aprende receitas com elementos variados e constrói paredes, teto, cômodo e mobília no mundo real', () => {
  const s = world(93)
  const events = []
  s.body.items = [
    makeItem(s, 'bloco_pedra', 0, 0),
    makeItem(s, 'bloco_pedra', 0, 0),
    makeItem(s, 'bloco_pedra', 0, 0),
    makeItem(s, 'tabua_madeira', 0, 0),
    makeItem(s, 'tabua_madeira', 0, 0),
    makeItem(s, 'tabua_madeira', 0, 0),
    makeItem(s, 'tabua_madeira', 0, 0),
    makeItem(s, 'tabua_madeira', 0, 0),
    makeItem(s, 'fibra_vegetal', 0, 0),
    makeItem(s, 'fibra_vegetal', 0, 0),
    makeItem(s, 'ferro', 0, 0),
    makeItem(s, 'quartzo', 0, 0),
  ]
  const learned = discoverRecipes(s)
  for (const r of ['parede', 'teto', 'comodo', 'cabana', 'mesa', 'cama', 'armario', 'fogao', 'luminaria', 'escultura']) {
    assert.ok(s.recipes.includes(r), `deveria aprender receita ${r}`)
  }
  assert.ok(learned.length >= 10)

  // Constrói parede 3D a Leste
  act(s, { ato: 'construir', obra: 'parede', direcao: 'L' }, emitOf(events))
  assert.ok(s.items.some((o) => o.type === 'parede'), 'parede construída deve existir no mundo')

  // Constrói teto 3D a Norte (cria sombra/proteção em s.roofs)
  const roofsBefore = s.roofs.length
  act(s, { ato: 'construir', obra: 'teto', direcao: 'N' }, emitOf(events))
  assert.ok(s.items.some((o) => o.type === 'teto'), 'teto construído deve existir no mundo')
  assert.ok(s.roofs.length > roofsBefore, 'teto deve registrar proteção contra sol e chuva')

  // Constrói cômodo fechado a Sul e entra dentro dele!
  // Garante espaço livre ao sul para o cômodo
  s.items = s.items.filter((o) => Math.hypot(o.x - s.body.x, o.y - (s.body.y + 22)) > 24)
  act(s, { ato: 'construir', obra: 'comodo', direcao: 'S' }, emitOf(events))
  const comodo = s.items.find((o) => o.type === 'comodo')
  assert.ok(comodo, 'cômodo construído deve existir no mundo')

  // O Orbe caminha até a porta do próprio cômodo construído e entra nele!
  s.body.x = comodo.x
  s.body.y = comodo.y + 8
  const obs = sense(s)
  const comodoSig = obs.objetos.find((o) => o.sinal === 'v' + comodo.id)?.sinal
  assert.ok(comodoSig, 'cômodo recém-construído deve ser percebido')
  act(s, { ato: 'entrar', alvo: comodoSig }, emitOf(events))
  assert.equal(s.body.inside?.buildingId, comodo.id)
})

test('Culinária combina frutas e ingredientes em refeições (com bônus de fogão) que nutrem e alegram o Orbe', () => {
  const s = world(94)
  const events = []
  s.body.energy = 45
  s.body.reserve = 40
  s.body.items = [
    makeItem(s, 'fruto', 0, 0, { species: 0 }),
    makeItem(s, 'farinha', 0, 0),
    makeItem(s, 'mel', 0, 0),
  ]
  const dishes = availableMeals(s.body.items)
  const pie = dishes.find((d) => d.id === 'torta_frutas')
  assert.ok(pie, 'deve reconhecer Torta artesanal de frutas')

  // Coloca fogão por perto para bônus térmico culinário (+20% nutrição)
  s.items.push(makeItem(s, 'fogao', s.body.x + 8, s.body.y))
  act(s, { ato: 'cozinhar', receita: 'torta_frutas' }, emitOf(events))
  const meal = s.body.items.find((o) => o.type === 'refeicao')
  assert.ok(meal, 'refeição preparada deve entrar na bolsa')
  assert.equal(meal.mealId, 'torta_frutas')
  assert.ok(meal.food > pie.food, 'fogão próximo deve aumentar nutrição da refeição')
  assert.ok(events.some((e) => e.type === 'culinaria'))

  const reserveBefore = s.body.reserve
  const joyBefore = s.joy
  act(s, { ato: 'comer', bolsa: 'ultimo', alimento: true }, emitOf(events))
  assert.ok(s.body.reserve > reserveBefore + 30, 'refeição cozida deve nutrir bastante a reserva')
  assert.ok(s.joy > joyBefore, 'refeição saborosa deve elevar alegria')
})

test('Orbe entra em prédio multi-andar, sobe e desce escadas, entra em armário/cama, isola percepção e sai para a rua', () => {
  const s = world(95)
  const events = []
  // Coloca prédio multi-andar logo ao lado do Orbe
  const bldg = makeItem(s, 'predio', s.body.x, s.body.y - 24, { variant: 2, scale: 1 })
  s.items.push(bldg)
  const streetFruit = makeItem(s, 'fruto', s.body.x + 12, s.body.y + 4, { species: 1 })
  s.items.push(streetFruit)

  let obs = sense(s)
  const bldgSig = obs.objetos.find((o) => o.sinal === 'v' + bldg.id)?.sinal
  assert.ok(bldgSig, 'prédio próximo deve aparecer na percepção')
  const streetReq = requestDecision(s)
  assert.ok(Object.hasOwn(streetReq.body.questions.ato.criteria, 'entrar'), 'Jev deve oferecer ação entrar')
  for (const [qid, q] of Object.entries(streetReq.body.questions)) {
    if (q.type === 'choice') assert.ok(Object.keys(q.criteria).length >= 2, `choice ${qid} precisa de >= 2 opções`)
  }

  // Entra no prédio
  act(s, { ato: 'entrar', alvo: bldgSig }, emitOf(events))
  assert.equal(s.body.inside?.buildingId, bldg.id)
  assert.equal(s.body.inside?.floor, 0)
  assert.equal(s.body.z, 0)

  // Isolamento sensorial estrito: fruto da rua NÃO aparece dentro do prédio
  obs = sense(s)
  assert.ok(!obs.objetos.some((o) => o.sinal === 'v' + streetFruit.id), 'objetos da rua não devem vazar no interior')
  assert.equal(obs.ambiente?.local, 'interior', 'percepção deve informar contexto do interior')
  assert.equal(obs.ambiente.andar, 1)
  assert.ok(obs.ambiente.totalAndares >= 3)

  // Vai até a escada e sobe para o 2º andar
  const floor0Items = activeItems(s)
  const stairs = floor0Items.find((o) => o.type === 'escada_interior')
  assert.ok(stairs, 'prédio multi-andar deve ter escada interna')
  s.body.x = stairs.x
  s.body.y = stairs.y + 5
  const indoorReq = requestDecision(s)
  assert.ok(Object.hasOwn(indoorReq.body.questions.ato.criteria, 'escada'), 'Jev deve oferecer ação escada junto aos degraus')
  for (const [qid, q] of Object.entries(indoorReq.body.questions)) {
    if (q.type === 'choice') assert.ok(Object.keys(q.criteria).length >= 2, `choice ${qid} precisa de >= 2 opções`)
  }

  act(s, { ato: 'escada', lance: 'subir' }, emitOf(events))
  assert.equal(s.body.inside.floor, 1)
  assert.equal(s.body.z, FLOOR_HEIGHT)

  // Entra em um móvel do 2º andar (armário ou cama) e sai do móvel
  const floor1Items = activeItems(s)
  const furn = floor1Items.find((o) => o.type === 'armario' || o.type === 'cama' || o.type === 'bau')
  assert.ok(furn, '2º andar deve ter mobília entrável')
  s.body.x = furn.x
  s.body.y = furn.y + 6
  const obsFloor1 = sense(s)
  const furnSig = obsFloor1.objetos.find((o) => o.sinal === 'v' + furn.id)?.sinal
  assert.ok(furnSig)
  act(s, { ato: 'entrar', alvo: furnSig }, emitOf(events))
  assert.equal(s.body.inFurniture?.id, furn.id)

  // Sair do móvel mantém o Orbe no mesmo andar
  act(s, { ato: 'sair' }, emitOf(events))
  assert.equal(s.body.inFurniture, null)
  assert.equal(s.body.inside?.floor, 1)

  // Desce de volta ao térreo e sai para a rua
  const stairs1 = activeItems(s).find((o) => o.type === 'escada_interior')
  s.body.x = stairs1.x
  s.body.y = stairs1.y + 5
  act(s, { ato: 'escada', lance: 'descer' }, emitOf(events))
  assert.equal(s.body.inside.floor, 0)
  assert.equal(s.body.z, 0)

  const door = activeItems(s).find((o) => o.type === 'porta_saida')
  s.body.x = door.x
  s.body.y = door.y - 4
  act(s, { ato: 'sair' }, emitOf(events))
  assert.equal(s.body.inside, null)
  assert.equal(s.body.z, 0)
})

test('Motor de geometria 3D buildWorldMeshes gera malhas válidas para exteriores, corte 360°, escadas e mobília', () => {
  const s = world(96)
  const house = makeItem(s, 'casa', 0, 0, { variant: 4, scale: 1 })
  const bldg = makeItem(s, 'predio', 70, 0, { variant: 2, scale: 1 })
  const wall = makeItem(s, 'parede', -40, 10)
  const roof = makeItem(s, 'teto', -40, 26)
  const meal = makeItem(s, 'refeicao', -20, 10)
  const interior = ensureInterior(s, bldg)
  const items = [house, bldg, wall, roof, meal]
  const batch = new MeshBatch(60000)

  // 1) Exterior completo
  const extVerts = buildWorldMeshes(batch, items, { interiors: { [bldg.id]: interior }, camAngle: 0 })
  assert.ok(extVerts > 500, 'exterior 3D deve gerar centenas de vértices')
  assert.equal(extVerts % 3, 0, 'vértices devem formar triângulos completos')
  for (let i = 0; i < extVerts * VERTEX_STRIDE; i++) {
    assert.ok(Number.isFinite(batch.data[i]), `vértice ${i} deve ser finito`)
  }

  // 2) Corte arquitetônico 3D em 4 ângulos de câmera e 2º andar com móvel aberto
  const armario = interior.floors[1].items.find((o) => o.type === 'armario')
  for (const ang of [0, Math.PI / 4, Math.PI / 2, Math.PI]) {
    const cutVerts = buildWorldMeshes(batch, items, {
      inside: { buildingId: bldg.id, floor: 1 },
      inFurniture: armario ? { id: armario.id, type: armario.type } : null,
      interiors: { [bldg.id]: interior },
      camAngle: ang,
    })
    assert.ok(cutVerts > 400, `corte 3D no ângulo ${ang.toFixed(2)} deve gerar geometria completa`)
    assert.equal(cutVerts % 3, 0)
  }
})
