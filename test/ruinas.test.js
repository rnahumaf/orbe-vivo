import test from 'node:test'
import assert from 'node:assert/strict'
import { create, expand, look, object, restoreEnvironment, sense } from '../src/world.js'
import { act, advance, interrupt } from '../src/body.js'
import { compact, layer } from '../src/piles.js'
import { heightAt } from '../public/relief.js'
import { requestDecision } from '../src/mind.js'
import { alturaMonte, aoAlcance, blocked, catalogo, cell, dist, radius, SIGHT, tile, vivo } from '../public/land.js'
import { render } from '../public/pixels.js'
import { molhar } from '../src/hydrology.js'

const ignorar = () => {}
function patio() {
  const s = create(157)
  s.items = []
  s.seen = {}
  s.known = {}
  s.lastLook = null
  return s
}

function agrupar(s, x, y) {
  for (const [i, type] of ['chapa', 'circuito', 'fio', 'pilha'].entries())
    object(s, type, x + (i % 2 ? 3 : -3), y + (i < 2 ? 3 : -3))
  return compact(s)[0]
}

test('O pátio começa seco, com ruínas, energia e abrigo. A vegetação é rara e fica fora da primeira leitura', () => {
  for (const semente of [6, 40, 122, 9001]) {
    const s = create(semente)
    assert.equal(s.versaoMundo, 3)
    assert.equal(s.oxigenio, 4.2)
    assert.equal(s.clock, 8 * 3600)
    assert.equal(blocked(s, s.body), null)
    assert.deepEqual(s.missao, { descobertas: [], plantios: 0, descendentes: [] })
    const inicial = sense(s)
    assert.ok(inicial.objetos.some((o) => o.tipo === 'conteiner'))
    assert.ok(inicial.objetos.some((o) => o.tipo === 'pilha'))
    for (const pile of s.items.filter((o) => o.type === 'monte')) {
      assert.ok(pile.members.length >= 4)
      assert.equal(pile.camadas, pile.members.length)
      assert.ok(!s.seen[pile.id]?.members)
    }
    assert.equal(inicial.objetos.some((o) => o.vigor != null), false)
    const plantas = s.items.filter(vivo)
    assert.equal(plantas.length, 0)
    assert.ok(plantas.every((o) => dist(o, s.body) > SIGHT && o.silvestre))
    assert.ok(plantas.length < s.items.length * 0.06)
    assert.ok(s.items.filter((o) => o.type === 'agua').length < s.items.length * 0.05)
    assert.equal(new Set(s.items.filter((o) => o.type === 'ruina').map((o) => o.variante)).size, 4)
  }
})

test('As regiões geradas são reproduzíveis, sem sobreposições e sem reposição ao voltar', () => {
  const a = create(733), b = create(733)
  for (const s of [a, b]) {
    Object.assign(s.body, { x: -55, y: 370 })
    const regioes = expand(s, false, ignorar)
    assert.ok(regioes.includes('-2,4'))
    assert.equal(s.frontiers, undefined)
    assert.deepEqual(expand(s, false, ignorar), [])
    assert.equal(s.frontiers, undefined)
    assert.equal(new Set(s.items.map((o) => o.id)).size, s.items.length)
    for (const [i, o] of s.items.entries()) {
      assert.ok(Object.hasOwn(catalogo, o.type))
      assert.ok(s.tiles[tile(o.x, o.y)])
      for (const outro of s.items.slice(i + 1))
        assert.ok(dist(o, outro) >= radius(o) + radius(outro), `${o.type} e ${outro.type}`)
    }
  }
  assert.deepEqual(a.items, b.items)
  assert.deepEqual(a.moisture, b.moisture)
  const retirado = a.items.pop()
  restoreEnvironment(a)
  expand(a)
  assert.ok(!a.items.includes(retirado))
  assert.equal(a.serial, b.serial)
  assert.equal(a.items.length, b.items.length - 1)
})

test('As rodas sobem o morro e a escavação reduz a altura, camada por camada, até esgotar o depósito', () => {
  const s = patio()
  const monte = agrupar(s, 176, 171)
  const n = monte.camadas, eventos = []
  const outcomes = Array.from({ length: n }, (_, i) => layer(monte, n - i).type).filter(Boolean)
  const emitir = (tipo, dados) => eventos.push([tipo, structuredClone(dados)])
  assert.equal(blocked(s, monte), null)
  assert.equal(alturaMonte(monte, radius(monte)), 0)
  act(s, { ato: 'andar', direcao: 'L', metros: 'curta', marcha: 'rapida', forma: 'reta' }, emitir)
  for (let i = 0; i < 250 && s.plan; i++) advance(s, 0.1, emitir)
  assert.equal(dist(s.body, monte), 0)
  assert.equal(s.body.z, heightAt(s, monte))
  const acao = { ato: 'vasculhar', alvo: 'v' + monte.id }
  for (let i = 0; i < n; i++) {
    const antes = s.body.z
    act(s, acao, emitir)
    advance(s, 5.9, emitir)
    assert.equal(monte.camadas, n - i)
    advance(s, 0.1, emitir)
    assert.equal(monte.camadas, n - i - 1)
    assert.ok(s.body.z < antes)
    assert.equal(s.body.z, heightAt(s, s.body))
    assert.ok(!s.plan)
  }
  assert.equal(s.body.z, heightAt(s, s.body))
  assert.ok(!s.items.includes(monte))
  assert.deepEqual(s.items.map((o) => o.type), outcomes)
  for (const [i, o] of s.items.entries()) {
    assert.ok(aoAlcance(s.body, o))
    assert.ok(dist(o, s.body) >= radius(o) + 6)
    for (const outro of s.items.slice(i + 1)) assert.ok(dist(o, outro) >= radius(o) + radius(outro))
  }
  assert.equal(requestDecision(s).body.questions.ato.criteria.vasculhar, undefined)
  act(s, acao, emitir)
  advance(s, 6, emitir)
  assert.equal(eventos.filter(([tipo]) => tipo === 'achado').length, outcomes.length)
  assert.equal(eventos.filter(([tipo]) => tipo === 'escavacao').length, n)
  assert.deepEqual(s.items.map((o) => o.type), outcomes)
})

test('Sem espaço para o achado as pinças preservam a camada até que o robô libere o chão', () => {
  const s = patio()
  const monte = agrupar(s, s.body.x, s.body.y)
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * i / 6
    object(s, 'sucata', s.body.x + 15 * Math.cos(a), s.body.y + 15 * Math.sin(a))
  }
  const antes = monte.camadas, serial = s.serial
  const escavar = () => {
    act(s, { ato: 'vasculhar', alvo: 'v' + monte.id }, ignorar)
    advance(s, 6, ignorar)
  }
  escavar()
  assert.match(s.lastTouch, /liberar espaço/)
  assert.equal(s.serial, serial)
  assert.equal(monte.camadas, antes)
  act(s, { ato: 'guardar', alvo: 'v' + s.items[1].id }, ignorar)
  escavar()
  assert.equal(monte.camadas, antes - 1)
  assert.equal(s.serial, serial)
  assert.ok(aoAlcance(s.body, s.items.at(-1)))
})

test('Observar de longe e interromper o trabalho preservam os achados do morro', () => {
  const s = patio()
  expand(s, false, ignorar, { x: 218, y: 171 })
  s.items = []
  const monte = agrupar(s, 218, 171)
  const n = monte.camadas, d = { ato: 'vasculhar', alvo: 'v' + monte.id }
  act(s, { ...d, foraDeAlcance: 'parar' }, ignorar)
  assert.equal(s.plan.kind, 'observação')
  advance(s, 8, ignorar)
  assert.equal(s.distance, 0)
  act(s, { ...d, foraDeAlcance: 'ir' }, ignorar)
  for (let i = 0; i < 250 && s.plan?.kind === 'deslocamento'; i++) advance(s, 0.1, ignorar)
  assert.equal(s.plan.kind, 'escavação')
  advance(s, 5, ignorar)
  interrupt(s, ignorar, 'Voz percebida')
  advance(s, 5, ignorar)
  assert.equal(monte.camadas, n)
  assert.equal(s.items.length, 1)
})

test('Uma barreira esconde o cultivo em todas as camadas. Tempestades reduzem o alcance visual', () => {
  const s = patio()
  const parede = object(s, 'ruina', 188, 171)
  look(s)
  const camadas = () => ['terreno', 'termica', 'objetos'].map((k) => render(s, k, 160, 144).data)
  const antes = requestDecision(s), pixels = camadas()
  const broto = object(s, 'broto', 216, 171)
  s.soil[cell(broto.x, broto.y)] = 'canteiro'
  molhar(s, broto, 0.5)
  s.lastLook = null
  look(s)
  assert.deepEqual(camadas(), pixels)
  assert.deepEqual(requestDecision(s), antes)
  assert.ok(!s.seen[broto.id])
  s.items.splice(s.items.indexOf(parede), 1)
  s.weather = 'Tempestade de areia'
  assert.equal(sense(s).objetos.length, 0)
  s.weather = 'Céu aberto'
  s.lastLook = null
  look(s)
  assert.equal(sense(s).objetos[0].tipo, 'broto')
  assert.equal(sense(s).canteirosLembrados.length, 1)
  assert.ok(s.seen[broto.id])
  s.body.x -= 50
  look(s)
  const memoria = sense(s)
  s.items.length = 0
  molhar(s, broto, -1)
  delete s.soil[cell(broto.x, broto.y)]
  assert.deepEqual(sense(s), memoria)
})

test('O clima obedece à semente e pode interromper a exploração por risco', () => {
  const a = patio(), b = patio(), eventos = []
  for (const s of [a, b]) {
    s.climateAt = 1
    act(s, { ato: 'esperar', pausa: 'longa', acordar: 'tempo' }, ignorar)
    advance(s, 1, (tipo) => eventos.push(tipo))
  }
  assert.equal(a.weather, b.weather)
  assert.equal(a.weather, 'Tempestade de areia')
  assert.equal(a.climateAt, b.climateAt)
  assert.ok(a.climateAt > a.t)
  assert.equal(eventos.filter((t) => t === 'clima').length, 2)
  assert.equal(a.wake, 'Mudança no clima')
})
