import test from 'node:test'
import assert from 'node:assert/strict'
import { act, advance } from '../src/body.js'
import { create, ecology, look, object, sense } from '../src/world.js'
import { recarregar, reparar, telemetria } from '../src/robo.js'
import { exposure, irradiacao, potencia, sky, surfaceHeat } from '../public/environment.js'
import { render } from '../public/pixels.js'

const ignorar = () => {}
function campo(clima = 'Céu aberto') {
  const s = create(901)
  s.items = []
  s.seen = {}
  s.weather = clima
  s.climateAt = 1e6
  s.recallAt = 1e6
  return s
}

test('A luz move a geração e o aquecimento diurno. A turbina funciona à noite e freia nas rajadas extremas', () => {
  const s = campo()
  const painel = object(s, 'painel_solar', 182, 171)
  const turbina = object(s, 'turbina_eolica', 140, 171)
  s.clock = 12 * 3600
  const meioDia = sky(s)
  assert.ok(irradiacao(meioDia, painel.x, painel.y) > 0)
  assert.ok(potencia(meioDia, painel) > 0)
  for (const hora of [0, 6, 18, 23]) {
    s.clock = hora * 3600
    const noite = sky(s)
    assert.equal(exposure(noite, s.body), 'noite')
    assert.equal(potencia(noite, painel), 0)
    assert.ok(potencia(noite, turbina) > 0)
    assert.ok(surfaceHeat(noite, 172, 180, 'areia') < surfaceHeat(meioDia, 172, 180, 'areia'))
  }
  s.weather = 'Vento forte'
  assert.ok(potencia(sky(s), turbina) > potencia(meioDia, turbina))
  s.weather = 'Tempestade de areia'
  assert.equal(potencia(sky(s), turbina), 0)
})

test('Os acumuladores só geram após a instalação, param no limite e transferem o necessário', () => {
  const s = campo()
  s.t = 3
  const painel = object(s, 'painel_solar', 182, 171)
  const turbina = object(s, 'turbina_eolica', 140, 171)
  advance(s, 1, ignorar)
  assert.equal(painel.carga, potencia(sky(s), painel))
  assert.equal(turbina.carga, potencia(sky(s), turbina))
  advance(s, 3000, ignorar)
  assert.equal(painel.carga, 60)
  assert.equal(turbina.carga, 60)
  s.body.bateria = 74
  const eventos = []
  recarregar(s, painel, (tipo, dados) => eventos.push({ tipo, dados }))
  assert.equal(s.body.bateria, 100)
  assert.equal(painel.carga, 34)
  assert.equal(eventos[0].dados.ganho, 26)
  recarregar(s, turbina, ignorar)
  assert.equal(turbina.carga, 60)
  s.body.bateria = 10
  recarregar(s, turbina, ignorar)
  assert.equal(turbina.carga, 0)
  assert.equal(s.body.bateria, 70)
  assert.ok(s.items.includes(turbina))
})

test('Uma pilha parcialmente carregada pode voltar à mala e se esgota na segunda recarga', () => {
  const s = campo()
  const pilha = object(s, 'pilha', 172, 171)
  const carga = pilha.carga
  s.body.bateria = 95
  const alvo = 'v' + pilha.id
  act(s, { ato: 'recarregar', alvo }, ignorar)
  assert.equal(pilha.carga, carga - 5)
  assert.equal(s.body.bateria, 100)
  act(s, { ato: 'guardar', alvo }, ignorar)
  assert.equal(s.body.items[0].carga, carga - 5)
  assert.equal(s.items.length, 0)
  s.body.bateria = 10
  act(s, { ato: 'recarregar', alvo }, ignorar)
  assert.equal(s.body.items.length, 0)
  assert.equal(s.body.bateria, 10 + carga - 5)
  recarregar(s, pilha, ignorar)
  assert.equal(s.body.bateria, 10 + carga - 5)
})

test('Enquanto desligado o robô não descobre a paisagem. Um painel ao alcance permite reinício autônomo', () => {
  const s = campo()
  const painel = object(s, 'painel_solar', 183, 171)
  s.body.bateria = 0
  advance(s, 0.05, ignorar)
  const planta = object(s, 'planta', 145, 171, true)
  look(s)
  assert.deepEqual(s.missao.descobertas, [])
  assert.deepEqual(sense(s).objetos, [])
  assert.deepEqual(telemetria(s), { motorRPM: 0, ventoinhaRPM: 0 })
  const pixels = render(s, 'objetos', 160, 144).data
  assert.equal(new Set(new Uint32Array(pixels.buffer)).size, 1)
  act(s, { ato: 'andar', direcao: 'L' }, ignorar)
  assert.equal(s.plan, null)
  for (let i = 0; i < 30 && s.body.desligado; i++) advance(s, 4, ignorar)
  assert.equal(s.body.desligado, false)
  assert.ok(s.body.bateria >= 3)
  assert.equal(painel.carga, 0)
  assert.ok(s.seen[planta.id])
  assert.deepEqual(s.missao.descobertas, ['planta'])
})

test('Estar em espera economiza energia. Movimento e trabalho acionam motor, ventilação e desgaste', () => {
  const parado = campo(), esperando = campo(), movendo = campo(), cavando = campo()
  act(esperando, { ato: 'esperar', pausa: 'breve' }, ignorar)
  act(movendo, { ato: 'andar', marcha: 'rapida', direcao: 'L', metros: 'longa' }, ignorar)
  act(cavando, { ato: 'cavar', direcao: 'L' }, ignorar)
  for (const s of [parado, esperando, movendo, cavando])
    for (let i = 0; i < 50; i++) advance(s, 0.1, ignorar)
  assert.ok(esperando.body.bateria < 100 && esperando.body.bateria > parado.body.bateria)
  assert.ok(parado.body.bateria > movendo.body.bateria && movendo.body.bateria > cavando.body.bateria)
  assert.equal(telemetria(parado).motorRPM, 0)
  assert.ok(telemetria(movendo).motorRPM > 0)
  assert.ok(telemetria(cavando).ventoinhaRPM > telemetria(parado).ventoinhaRPM)
  assert.ok(cavando.body.integridade < parado.body.integridade)
  assert.ok(movendo.body.temperatura > parado.body.temperatura)
  const rpm = telemetria(cavando).motorRPM
  advance(cavando, 1, ignorar)
  advance(cavando, 12, ignorar)
  assert.ok(telemetria(cavando).motorRPM < rpm / 2)
})

test('Areia, água e vento danificam o robô exposto. O contêiner isola o chassi e os sensores externos', () => {
  for (const clima of ['Tempestade de areia', 'Tempestade de água', 'Vento forte']) {
    const exposto = campo(clima), protegido = campo(clima)
    const abrigo = object(protegido, 'conteiner', 135, 171)
    const fora = object(protegido, 'broto', 174, 171, true)
    act(protegido, { ato: 'entrar', alvo: 'v' + abrigo.id }, ignorar)
    for (const s of [exposto, protegido])
      for (let i = 0; i < 15; i++) advance(s, 4, ignorar)
    assert.ok(exposto.body.integridade < 100)
    assert.ok(exposto.body.bateria < protegido.body.bateria)
    assert.equal(protegido.body.integridade, 100)
    assert.equal(protegido.body.oxidacao, 0)
    assert.equal(protegido.body.umidade, 0)
    if (clima === 'Tempestade de água') {
      assert.ok(exposto.body.umidade > 30)
      assert.ok(exposto.body.oxidacao > 1)
    }
    const leitura = sense(protegido)
    assert.equal(leitura.luz, 'abrigado')
    assert.deepEqual(leitura.passagensM, {})
    assert.deepEqual(leitura.objetos.map((o) => o.tipo), ['conteiner'])
    assert.ok(!protegido.seen[fora.id])
    act(protegido, { ato: 'sair' }, ignorar)
    assert.equal(protegido.body.inside, null)
    assert.ok(protegido.seen[fora.id])
  }
})

test('O reparo consome uma peça, remove oxidação e recupera a vedação sem ultrapassar os limites', () => {
  const s = campo()
  Object.assign(s.body, { umidade: 80, integridade: 81, oxidacao: 37 })
  assert.match(reparar(s, ignorar), /peça/)
  assert.equal(s.body.integridade, 81)
  s.body.items = [1, 2].map(() => ({ id: ++s.serial, type: 'peca' }))
  act(s, { ato: 'reparar' }, ignorar)
  assert.equal(s.body.integridade, 100)
  assert.equal(s.body.umidade, 20)
  assert.equal(s.body.oxidacao, 0)
  assert.equal(s.body.items.length, 1)
  reparar(s, ignorar)
  assert.equal(s.body.items.length, 1)
})

test('Oxidação e calor acumulados ameaçam a integridade mesmo com os motores parados', () => {
  const s = campo()
  Object.assign(s.body, { temperatura: 70, oxidacao: 95, integridade: 0.11 })
  advance(s, 1, ignorar)
  assert.equal(s.body.integridade, 0)
  assert.equal(s.end, 'falha irreversível do robô')
  assert.deepEqual(telemetria(s), { motorRPM: 0, ventoinhaRPM: 0 })
  const t = s.t
  advance(s, 60, ignorar)
  assert.equal(s.t, t)
})

test('O condensador coleta orvalho à noite e água de tempestade, com três ampolas de capacidade', () => {
  const s = campo()
  const condensador = object(s, 'condensador', 177, 171)
  s.t += 60
  ecology(s)
  assert.equal(condensador.agua, 0)
  s.clock = 0
  s.t += 1100
  ecology(s)
  assert.equal(condensador.agua, 1)
  s.weather = 'Tempestade de água'
  s.t += 144
  ecology(s)
  assert.equal(condensador.agua, 3)
  const alvo = 'v' + condensador.id
  for (let i = 0; i < 4; i++) act(s, { ato: 'coletar', alvo }, ignorar)
  assert.equal(s.body.items.length, 3)
  assert.ok(s.body.items.every((o) => o.type === 'agua'))
  assert.equal(condensador.agua, 0)
})
