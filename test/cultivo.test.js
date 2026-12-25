import test from 'node:test'
import assert from 'node:assert/strict'
import { act, advance } from '../src/body.js'
import { create, look, object, restoreEnvironment, sense } from '../src/world.js'
import { requestDecision } from '../src/mind.js'
import { workSite } from '../src/field.js'
import { molhar } from '../src/hydrology.js'
import { cell, vivo } from '../public/land.js'
import { moisture } from '../public/soil.js'
import { faseVegetal } from '../public/nature.js'
import { readouts } from '../public/diary.js'

const ignorar = () => {}
function campo(...carga) {
  const s = create(45)
  s.items = []
  s.seen = {}
  s.known = {}
  s.lastLook = null
  s.climateAt = s.recallAt = s.radio.proximo = 1e6
  s.body.items = carga.map((type) => ({ type, id: ++s.serial, born: s.t }))
  return s
}
function passar(s, segundos, emitir = ignorar) {
  for (let i = 0; i < segundos; i += 4) advance(s, Math.min(4, segundos - i), emitir)
}
function canteiro(s, ponto, agua) {
  s.soil[cell(ponto.x, ponto.y)] = 'canteiro'
  molhar(s, ponto, -1)
  molhar(s, ponto, agua)
}

for (const especie of ['grama', 'planta']) {
  test(`Cultivo de ${especie}: escavação, preparo, transporte, maturação e nascimento de uma nova geração`, () => {
    const s = campo('agua', 'agua', 'substrato', 'substrato', 'capsula')
    const matriz = object(s, especie, 145, 172, true)
    object(s, 'estufa', 184, 172)
    const eventos = []
    const emitir = (tipo, dados) => eventos.push({ tipo, dados: structuredClone(dados) })
    function executar(d) {
      act(s, d, emitir)
      passar(s, s.plan.until - s.t, emitir)
      assert.equal(s.plan, null)
    }
    for (const direcao of ['L', 'NE']) {
      executar({ ato: 'cavar', direcao })
      const achado = s.items.find((o) => o.type === 'sucata')
      if (achado) executar({ ato: 'guardar', alvo: 'v' + achado.id })
      executar({ ato: 'preparar', direcao })
      const ponto = workSite(s, direcao)
      assert.equal(s.soil[cell(ponto.x, ponto.y)], 'canteiro')
      assert.ok(moisture(s, ponto.x, ponto.y) > 0.4)
    }
    executar({ ato: 'extrair', alvo: 'v' + matriz.id })
    const broto = s.body.items.find(vivo)
    assert.ok(broto.protegido)
    assert.notEqual(broto.id, matriz.id)
    assert.equal(matriz.vigor, 62)
    assert.equal(broto.especie, especie)
    assert.equal(s.body.items.some((o) => ['agua', 'substrato', 'capsula'].includes(o.type)), false)
    executar({ ato: 'plantar', direcao: 'L', peca: 'v' + broto.id })
    assert.equal(s.body.items.some(vivo), false)
    const muda = s.items.find((o) => o.id === broto.id)
    assert.equal(muda.cultivado, true)
    assert.equal(muda.type, 'broto')
    assert.ok(!muda.extraido)
    passar(s, 100, emitir)
    assert.equal(muda.type, especie)
    assert.equal(s.missao.descendentes.length, 0)
    passar(s, 160, emitir)
    const filha = s.items.find((o) => o.matriz === muda.id)
    assert.equal(filha.especie, especie)
    assert.equal(filha.type, 'broto')
    assert.ok(filha.vigor > 0)
    assert.deepEqual(s.missao, { descobertas: [especie], plantios: 1, descendentes: [filha.id] })
    for (const tipo of ['descoberta', 'extracao', 'plantio', 'maturacao', 'maturacao_observada', 'proliferacao', 'descendente'])
      assert.equal(eventos.filter((e) => e.tipo === tipo).length, 1, tipo)
    assert.equal(eventos.filter((e) => e.tipo === 'canteiro').length, 2)
  })
}

test('Não se consomem recursos em solo intacto, ocupado ou sem todos os insumos', () => {
  const s = campo('agua', 'substrato')
  const p = workSite(s, 'L')
  const chave = cell(p.x, p.y)
  const preparar = () => act(s, { ato: 'preparar', direcao: 'L' }, ignorar)
  preparar()
  assert.equal(s.body.items.length, 2)
  s.soil[chave] = 'terra'
  object(s, 'sucata', p.x, p.y)
  preparar()
  assert.equal(s.body.items.length, 2)
  s.items.pop()
  s.body.items.pop()
  preparar()
  assert.equal(s.body.items[0].type, 'agua')
  assert.equal(s.soil[chave], 'terra')
  assert.equal(requestDecision(s).body.questions.ato.criteria.preparar, undefined)
})

test('Raízes expostas perdem vigor mais rápido em movimento. O broto seco deixa de ser plantável', () => {
  const a = campo(), b = campo()
  for (const s of [a, b]) {
    const o = object(s, 'broto', 148, 171, true)
    act(s, { ato: 'extrair', alvo: 'v' + o.id }, ignorar)
    assert.equal(s.items.length, 0)
    assert.equal(s.body.items[0].id, o.id)
    assert.equal(s.body.items[0].vigor, 56)
    assert.equal(sense(s).corpo.carga[0].protecaoRestanteS, 0)
  }
  act(a, { ato: 'andar', direcao: 'L', metros: 'longa', marcha: 'calma' }, ignorar)
  for (let i = 0; i < 160; i++) {
    advance(a, 0.1, ignorar)
    advance(b, 0.1, ignorar)
  }
  assert.ok(a.body.items[0].vigor < b.body.items[0].vigor)
  passar(a, 20)
  assert.equal(a.body.items[0].type, 'residuo')
  assert.equal(requestDecision(a).body.questions.ato.criteria.plantar, undefined)
  act(a, { ato: 'plantar', direcao: 'N' }, ignorar)
  assert.equal(a.missao.plantios, 0)
})

test('O prazo da cápsula continua correndo no chão e no depósito, inclusive após salvar e retomar', () => {
  for (const onde of ['mala', 'deposito']) {
    const s = campo('capsula')
    const o = object(s, 'broto', 148, 171, true)
    act(s, { ato: 'extrair', alvo: 'v' + o.id }, ignorar)
    assert.equal(sense(s).corpo.carga[0].protecaoRestanteS, 180)
    if (onde === 'mala') act(s, { ato: 'deixar_mala', direcao: 'L' }, ignorar)
    else {
      const abrigo = object(s, 'conteiner', 184, 171)
      act(s, { ato: 'depositar', alvo: 'v' + abrigo.id, peca: 'v' + o.id }, ignorar)
    }
    assert.equal(s.body.items.length, 0)
    passar(s, 108)
    const copia = structuredClone(s)
    restoreEnvironment(copia)
    const broto = (copia.items[0].estoque ?? copia.items[0].items)[0]
    passar(copia, 72)
    assert.equal(broto.vigor, 92)
    passar(copia, 4)
    assert.ok(broto.vigor < 92)
    passar(copia, 68)
    assert.equal(broto.type, 'residuo')
    assert.equal(broto.id, o.id)
    assert.equal(broto.protegido, undefined)
  }
})

test('Uma matriz fraca ou a falta de espaço nas pinças impedem a extração sem ferir a planta', () => {
  const s = campo('fio', 'fio')
  s.body.bagWorn = false
  const o = object(s, 'grama', 171, 171, true)
  const retirar = () => act(s, { ato: 'extrair', alvo: 'v' + o.id }, ignorar)
  assert.equal(requestDecision(s).body.questions.ato.criteria.extrair, undefined)
  retirar()
  assert.equal(o.vigor, 100)
  assert.equal(s.body.items.length, 2)
  s.body.items[0].type = 'capsula'
  o.vigor = 68
  retirar()
  assert.equal(o.vigor, 68)
  assert.equal(s.body.items[0].type, 'capsula')
  o.vigor = 73
  retirar()
  assert.equal(o.vigor, 35)
  assert.equal(s.body.items.length, 2)
  assert.ok(s.body.items.at(-1).protegido)
})

test('O plantio exige umidade, a rega consome uma ampola e um segundo broto não ocupa o mesmo canteiro', () => {
  const s = campo('agua', 'agua')
  const p = workSite(s, 'L')
  canteiro(s, p, 0.2399)
  const o = object(s, 'planta', 148, 171, true)
  const outro = object(s, 'broto', 160, 155, true)
  for (const it of [o, outro]) act(s, { ato: 'extrair', alvo: 'v' + it.id }, ignorar)
  const plantar = () => act(s, { ato: 'plantar', direcao: 'L', peca: 'v' + outro.id }, ignorar)
  plantar()
  const leitura = sense(s)
  assert.equal(leitura.canteirosLembrados[0].umidade, 23.99)
  assert.match(Object.fromEntries(readouts(leitura))['Canteiro 1'], /23,99%/)
  assert.ok(!leitura.soloAoAlcance.plantar.includes('L'))
  assert.equal(s.missao.plantios, 0)
  assert.equal(s.body.items.length, 4)
  act(s, { ato: 'regar', direcao: 'L' }, ignorar)
  assert.equal(moisture(s, p.x, p.y), 0.7199)
  assert.equal(s.body.items.length, 3)
  plantar()
  const muda = s.items.find((it) => it.id === outro.id)
  act(s, { ato: 'plantar', direcao: 'L' }, ignorar)
  assert.equal(s.missao.plantios, 1)
  assert.equal(s.body.items.filter(vivo).length, 1)
  act(s, { ato: 'regar', alvo: 'v' + muda.id }, ignorar)
  assert.equal(muda.vigor, 70)
  assert.equal(moisture(s, p.x, p.y), 1)
  assert.equal(s.body.items.some((it) => it.type === 'agua'), false)
})

test('Estiagem preserva uma colônia silvestre em dormência e pode destruir um cultivo abandonado', () => {
  const s = campo()
  const silvestre = object(s, 'grama', 146, 171, true)
  const cultivo = object(s, 'planta', 173, 171)
  canteiro(s, cultivo, 0.08)
  passar(s, 560)
  assert.equal(silvestre.vigor, 100)
  assert.equal(faseVegetal(silvestre, 0.01), 'Em dormência')
  assert.equal(cultivo.type, 'residuo')
  assert.equal(cultivo.especie, undefined)
  assert.equal(s.missao.descendentes.length, 0)
})

test('O diário só anuncia maturação e perda quando o robô volta a ver o canteiro', () => {
  const s = campo()
  const muda = object(s, 'broto', 172, 172)
  muda.crescimento = 89
  canteiro(s, muda, 0.65)
  object(s, 'estufa', 185, 172)
  const eventos = []
  const emitir = (tipo) => eventos.push(tipo)
  const observar = (x) => {
    s.body.x = x
    look(s, null, emitir)
  }
  observar(160)
  observar(280)
  passar(s, 12, emitir)
  assert.equal(muda.type, muda.especie)
  assert.equal(s.seen[muda.id].type, 'broto')
  assert.ok(!eventos.includes('maturacao_observada'))
  observar(160)
  passar(s, 4, emitir)
  assert.equal(eventos.filter((e) => e === 'maturacao_observada').length, 1)
  observar(280)
  muda.vigor = 0.1
  molhar(s, muda, -1)
  passar(s, 4, emitir)
  assert.equal(muda.type, 'residuo')
  assert.ok(!eventos.includes('perda_observada'))
  observar(160)
  passar(s, 4, emitir)
  assert.equal(eventos.filter((e) => e === 'perda_observada').length, 1)
})

test('A pouca luz suspende o crescimento. Uma estufa protege do vento e reduz o efeito do baixo oxigênio', () => {
  const simular = (estufa, clima, noite = false) => {
    const s = campo()
    if (noite) s.t = s.waterAt = s.cultivoEm = 16 * 3600
    s.weather = clima
    const o = object(s, 'broto', 172, 172)
    o.vigor = 80
    canteiro(s, o, 0.65)
    if (estufa) object(s, 'estufa', 185, 172)
    passar(s, 40)
    return o
  }
  const protegido = simular(true, 'Vento forte'), exposto = simular(false, 'Vento forte')
  assert.ok(protegido.vigor > 80 && exposto.vigor < 80)
  assert.ok(protegido.crescimento > exposto.crescimento)
  assert.equal(simular(true, 'Céu aberto', true).crescimento, 0)
  assert.ok(simular(true, 'Céu aberto').crescimento > simular(false, 'Céu aberto').crescimento)
})

test('Proliferação exige vizinhança livre e úmida. Aurora e o piloto só sabem do nascimento depois de vê-lo', () => {
  const s = campo()
  const matriz = object(s, 'planta', 268, 172)
  matriz.crescimento = 150
  const perto = { x: 276, y: 172 }
  canteiro(s, matriz, 0.7)
  canteiro(s, perto, 0.22)
  canteiro(s, { x: 292, y: 172 }, 0.7)
  passar(s, 8)
  assert.equal(s.items.length, 1)
  molhar(s, perto, 0.4)
  object(s, 'sucata', perto.x, perto.y)
  passar(s, 8)
  assert.equal(s.items.filter(vivo).length, 1)
  s.items.pop()
  const avisos = []
  const emitir = (tipo) => avisos.push(tipo)
  passar(s, 12, emitir)
  assert.equal(s.items.length, 2)
  assert.ok(avisos.includes('proliferacao'))
  assert.ok(!avisos.includes('descendente'))
  assert.equal(sense(s).missao.descendentesObservados, 0)
  assert.equal(sense(s).canteirosLembrados.length, 0)
  s.body.x = 238
  look(s, null, emitir)
  assert.equal(sense(s).missao.descendentesObservados, 1)
  assert.equal(avisos.filter((e) => e === 'descendente').length, 1)
  assert.equal(s.items[1].matriz, matriz.id)
})
