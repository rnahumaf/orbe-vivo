import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { Archive } from '../src/archive.js'
import { digest, audit } from '../src/audit.js'
import { Life } from '../src/life.js'
import { act, advance } from '../src/body.js'
import { create, object, sense, expand, restoreEnvironment } from '../src/world.js'
import { visualRecord } from '../src/observation.js'
import { groups } from '../public/pixels.js'
import { readouts } from '../public/diary.js'

const key = 'chave-sintetica-para-teste'
async function setup(t) {
  const base = resolve(tmpdir()),
    folder = mkdtempSync(join(base, 'orbe-teste-'))
  const data = {}
  t.mock.method(globalThis, 'fetch', () => assert.fail('Sem acesso externo durante a simulação'))
  t.after(() => {
    data.db.close()
    if (dirname(folder) === base && folder.startsWith(join(base, 'orbe-teste-')))
      rmSync(folder, { recursive: true, force: true })
  })
  data.open = async () => {
    data.db?.close()
    data.db = new Archive(folder)
    // Estes cenários montam obstáculos na superfície antes do primeiro passo.
    data.life = new Life(data.db, { docked: false })
    return data.life
  }
  await data.open()
  return data
}
function walk(life) {
  act(life.s, { ato: 'andar', direcao: 'L', metros: 'media', marcha: 'rapida' }, life.emit)
}

function read(db, id) {
  const raw = readFileSync(db.path(id), 'utf8')
  assert.equal(raw.includes(key), false)
  const { resumo, eventos } = JSON.parse(raw)
  assert.equal(resumo.run, id)
  assert.equal(resumo.quantidadeEventos, eventos.length)
  let previous = null
  for (const [i, { sha256, ...event }] of eventos.entries()) {
    assert.equal(event.n, i + 1)
    assert.equal(event.anterior, previous)
    assert.equal(event.run, id)
    assert.equal(sha256, digest(event))
    previous = sha256
  }
  assert.equal(resumo.hashFinal, previous)
  return { resumo, eventos }
}

test('A primeira missão tem decisões auditáveis, rota interrompida, falha do robô e arquivo recuperável', async (t) => {
  const run = await setup(t)
  const { life, db } = run
  assert.equal(life.start(), 1)
  life.action(life.s.id, 'firmware', { source: 'orbe 1\nelse -> factory' })
  walk(life)
  assert.equal(life.s.turn, 1)
  const start = life.s.body.x
  for (let n = 0; n < 5; n++) life.tick(0.1)
  assert.equal(life.s.firmware.version, 1)
  assert.ok(life.s.body.x > start)
  life.s.body.integridade = 0.001
  life.s.body.oxidacao = 95
  life.tick(0.1)
  assert.equal(life.s, null)
  assert.equal(db.current(), undefined)
  const { resumo, eventos } = read(db, 1)
  assert.equal(resumo.encerramento, 'falha irreversível do robô')
  assert.equal((await audit(db.path(1))).hashFinal, resumo.hashFinal)
  assert.ok(resumo.fimUTC)
  assert.equal(resumo.decisoes, 1)
  assert.ok(resumo.distanciaMetros > 0 && resumo.distanciaMetros < 3)
  const find = (type) => eventos.find((e) => e.tipo === type).dados
  assert.ok(!eventos.some((e) => e.tipo === 'contexto' || e.tipo === 'uso'))
  assert.ok(eventos.some((e) => e.tipo === 'piloto' && e.dados.texto.includes('v1')))
  assert.equal(find('decisao').consulta, undefined)
  assert.equal(find('decisao').escolha.ato, 'andar')
  assert.equal(find('decisao').escolha.tema, undefined)
  assert.equal(find('percurso_planejado').pontos.at(-1).x, start + 48)
  assert.ok(eventos.filter((e) => e.tipo === 'posicao').length > 2)
  assert.equal(find('fim_percurso').motivo, 'falha irreversível do robô')
  assert.equal(eventos.at(-1).tipo, 'fim')
  assert.throws(() => life.action(1, 'voice', { text: 'Acorde' }))
  unlinkSync(db.path(1))
  const other = await run.open()
  assert.equal(read(run.db, 1).resumo.hashFinal, resumo.hashFinal)
  assert.equal(other.start(), 2)
  assert.equal(other.s.turn, 0)
})

test('O piloto explora sem chave, sem chamadas e sem aceitar contato físico externo', async (t) => {
  const { db } = await setup(t)
  const life = new Life(db, { docked: false })
  life.start()
  assert.ok(!('provider' in life) && !('key' in life))
  for (const op of ['carinho', 'cocegas', 'pilha', 'care', 'place', 'hold', 'drop', 'recarregar'])
    assert.throws(() => life.action(1, op, { x: 10, y: 0, item: 'agua' }))
  for (const op of ['settings', 'connect']) assert.throws(() => life.action(1, op, {}))
  life.s.items = []
  life.s.seen = {}
  life.tick(3)
  assert.ok(life.s.distance > 0)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
  assert.equal(db.budget().used, 0)
  assert.equal(db.budget().held, 0)
  assert.ok(!('joy' in life.s || 'bateria' in life.s.body))
})

test('O piloto da missão anterior executa a aproximação e guarda a própria sucata da região', async (t) => {
  const { life } = await setup(t)
  life.start()
  life.s.items = []
  delete life.s.exoplanet
  const item = object(life.s, 'circuito', 205, 171)
  life.tick(0.05)
  assert.equal(life.s.plan.interaction.id, item.id)
  for (let i = 0; i < 100 && !life.s.body.items.length; i++) life.tick(0.05)
  assert.equal(life.s.body.items[0].id, item.id)
  assert.equal(life.s.body.items[0].pinca, 1)
  assert.ok(!life.s.items.includes(item))
  life.tick(1)
  assert.equal(life.s.body.items[0].pinca, undefined)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})

test('Retomar preserva a vida e o firmware. Zerar preserva o JSON anterior e cria o próximo número', async (t) => {
  const run = await setup(t)
  run.life.start()
  run.life.action(1, 'firmware', { source: 'orbe 1\nelse -> wait' })
  run.life.tick(0.1)
  run.life.action(1, 'pause')
  const snapshot = run.db.current()
  const life = await run.open()
  assert.equal(life.s.pause, true)
  assert.equal(life.s.id, 1)
  assert.deepEqual(life.s.body, snapshot.body)
  assert.deepEqual(life.s.plan, snapshot.plan)
  assert.deepEqual(life.s.firmware, snapshot.firmware)
  assert.equal(life.action(1, 'reset'), 2)
  const old = read(run.db, 1)
  assert.equal(old.resumo.encerramento, 'reinício solicitado')
  assert.equal(run.db.budget().used, 0)
  assert.deepEqual(life.view().expedition.firmware.versions, [])
  assert.equal(snapshot.firmware.version, 1)
  assert.throws(() => life.action(1, 'reset'))
  assert.equal(life.action(2, 'reset'), 3)
  assert.equal(read(run.db, 2).resumo.decisoes, 0)
  assert.deepEqual(read(run.db, 1), old)
  assert.deepEqual(
    run.db.list().map((r) => r.id),
    [3, 2, 1],
  )
})

test('O foco em um broto visível sobrevive à retomada e cessa com a suspensão', async (t) => {
  const run = await setup(t)
  const life = run.life
  const id = life.start()
  life.s.items = []
  life.action(id, 'brake')
  object(life.s, 'broto', 180, 171, true)
  life.tick(0.05)
  life.flush()
  const signal = 'v' + life.s.items[0].id
  assert.equal(life.view().attention.signal, signal)
  const restored = await run.open()
  assert.equal(restored.view().attention.signal, signal)
  assert.equal(sense(restored.s).visao.foco, signal)
  restored.s.t = 16 * 3600
  restored.action(id, 'resume')
  restored.tick(0.05)
  assert.equal(restored.view().attention, null)
  assert.equal(sense(restored.s).visao.foco, undefined)
  assert.equal(restored.s.body.esforco, 0)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})

test('As percepções acompanham as rodas e o prazo das raízes entre duas atualizações do solo', async (t) => {
  const { life } = await setup(t)
  const id = life.start()
  const s = life.s
  s.items = []
  s.body.items.push({ id: ++s.serial, type: 'capsula' })
  const broto = object(s, 'broto', 148, 171, true)
  object(s, 'pilha', 191, 171)
  act(s, { ato: 'extrair', alvo: 'v' + broto.id }, life.emit)
  act(s, { ato: 'andar', direcao: 'L', metros: 'media', marcha: 'rapida' }, life.emit)
  assert.equal(life.view().percepcoes, undefined)
  assert.equal(life.scene().id, id)
  const inicio = life.view(true)
  for (let i = 0; i < 12; i++) life.tick(0.1)
  const agora = life.view(true)
  assert.equal(agora.ambienteEm, inicio.ambienteEm)
  assert.ok(agora.percepcoes.objetos[0].distanciaM < inicio.percepcoes.objetos[0].distanciaM)
  assert.equal(agora.percepcoes.corpo.motorRPM, agora.telemetria.motorRPM)
  assert.ok(agora.telemetria.motorRPM > 0)
  assert.equal(agora.percepcoes.corpo.carga[0].protecaoRestanteS, 178.8)
  const linhas = Object.fromEntries(readouts(agora.percepcoes))
  assert.match(linhas['Transporte v' + broto.id], /Proteção: 179 s/)
  assert.match(linhas.Motor, new RegExp('^' + agora.telemetria.motorRPM + ' rpm'))
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})

test('A primeira conexão de uma vida antiga arquiva a superfície anterior uma só vez e preserva a memória', async (t) => {
  const run = await setup(t)
  const anterior = {
    seed: 201, serial: 42, t: 125, clock: 28925, turn: 16, distance: 20, noteNumber: 31,
    body: { x: 72, y: 95, health: 73, energy: 18, items: [{ id: 42, type: 'fruto' }] },
    items: [{ id: 24, type: 'arvore', x: 124, y: 165 }], tiles: { '1,1': true },
    memory: [{ segundos: 11, texto: 'Uma voz me chamou.' }], messages: [{ at: 124, text: 'Olá' }],
    anchors: [{ segundos: 15, texto: 'Consegui voltar.' }], joy: 0.86, plan: { kind: 'descanso' },
  }
  run.db.start(anterior)
  run.db.save(anterior, [
    ...Array.from({ length: anterior.turn }, (_, i) => ({
      type: 'decisao', at: i * 7, data: { turno: i + 1, escolha: { ato: 'andar', direcao: 'L' } },
    })),
    { type: 'voz', data: { texto: 'Olá' } },
  ])
  const life = await run.open()
  assert.equal(life.s.versaoMundo, 3)
  for (const k of ['seed', 't', 'turn', 'distance', 'id', 'noteNumber', 'memory', 'anchors', 'messages'])
    assert.deepEqual(life.s[k], anterior[k])
  assert.equal(life.s.pause, true)
  assert.equal(life.s.plan, null)
  assert.equal(life.s.body.bateria, undefined)
  assert.equal(life.s.joy, undefined)
  assert.equal(life.s.body.integridade, 100)
  assert.deepEqual(life.s.body.items, [])
  assert.ok(life.s.items.every((o) => o.id > anterior.serial))
  const segunda = await run.open()
  assert.equal(segunda.s.serial, life.s.serial)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
  segunda.end('reinício solicitado')
  const { eventos, resumo } = read(run.db, anterior.id)
  const migracoes = eventos.filter((e) => e.tipo === 'transicao_mundo')
  assert.equal(migracoes.length, 1)
  assert.deepEqual(migracoes[0].dados.estadoAnterior, anterior)
  assert.equal(eventos.filter((e) => e.tipo === 'voz').length, 1)
  assert.equal((await audit(run.db.path(anterior.id))).hashFinal, resumo.hashFinal)
  assert.throws(() => restoreEnvironment({ versaoMundo: 999 }), /incompatível/)
})

test('O percurso preserva os registros originais da célula e uma imagem', () => {
  const s = create(93)
  s.items = []
  // Toda a volta dentro da mesma célula, sem uma transição de terreno.
  Object.assign(s.body, { x: 164, y: 209 })
  act(s, { ato: 'andar', direcao: 'L', metros: 'curta', marcha: 'rapida', forma: 'volta' }, () => {})
  for (let i = 0; i < 150 && s.plan; i++) advance(s, 0.1, () => {})
  const state = visualRecord(s)
  assert.equal(state.length, 2)
  assert.equal(JSON.parse(state[0]).percurso.locais[0].registros.length, 2)
  assert.equal(groups(s.notes).length, 1)
  assert.ok(s.notes[1].at > s.notes[0].at)
  assert.ok(s.distance > 0.9)
})

test('A passagem por areia e trilha inclui os contatos intermediários ordenados mesmo na mesma hora', () => {
  const s = create(93)
  s.items = []
  s.body.x = 163
  s.wear = { '20,21': 850, '19,21': 850 }
  act(s, { ato: 'andar', direcao: 'L', metros: 'curta', marcha: 'rapida', forma: 'volta' }, () => {})
  for (let i = 0; i < 150 && s.plan; i++) advance(s, 0.1, () => {})
  const leg = JSON.parse(visualRecord(s)[0]).percurso
  const records = leg.locais.flatMap((place) => place.registros).sort((a, b) => a[1] - b[1])
  assert.equal(leg.locais.length, 2)
  assert.deepEqual(
    records.map((row) => row[2]),
    ['Início do movimento', 'Contato com areia', 'Contato com trilha', 'Destino alcançado'],
  )
  assert.deepEqual(
    records.map((row) => row[1]),
    [1, 2, 3, 4],
  )
  assert.notEqual(records[0][0], records[1][0])
})

test('O mundo oculto não aparece nas percepções. O orbe só retoma a operação com sol', () => {
  const s = create(77)
  s.items = []
  object(s, 'carcaca', 175, 171)
  const hidden = object(s, 'peca', 195, 171)
  const far = object(s, 'ruina', 260, 186)
  assert.equal(sense(s).objetos.length, 1)
  const before = visualRecord(s)
  hidden.type = 'sucata'
  far.type = 'conteiner'
  assert.deepEqual(visualRecord(s), before)
  assert.equal(before[0].includes('"seed"'), false)
  s.t = 16 * 3600
  advance(s, 0.1, () => {})
  assert.equal(s.body.desligado, true)
  const pilha = object(s, 'pilha', 146, 171)
  const carga = pilha.carga
  advance(s, 60, () => {})
  assert.equal(s.body.solar, 0)
  assert.equal(s.body.desligado, true)
  s.t = 24 * 3600
  advance(s, 1, () => {})
  assert.equal(s.body.desligado, false)
  assert.equal(pilha.carga, carga)
  assert.ok(s.items.includes(pilha))
})

test('O relatório recusa uma cadeia alterada e o banco mantém as páginas em ordem', async (t) => {
  const { life, db } = await setup(t)
  life.start()
  const last = db.history(1, undefined, 2)
  assert.equal(db.history(1, last[0].n).at(-1).n, last[0].n - 1)
  db.db.prepare("UPDATE events SET entry=json_set(entry,'$.dados.versao',100) WHERE run=1 AND seq=1").run()
  assert.throws(() => Array.from(db.report(1)), /Divergência/)
})

test('O verificador sinaliza edições do arquivo em disco inclusive no resumo', async (t) => {
  const { life, db } = await setup(t)
  life.start()
  life.action(1, 'reset')
  const path = db.path(1),
    original = readFileSync(path, 'utf8')
  writeFileSync(path, original.replace('reinício solicitado', 'falha de vedação'))
  await assert.rejects(audit(path), /Resumo alterado/)
  writeFileSync(path, original.replace('Primeira conexão', 'Segunda conexão'))
  await assert.rejects(audit(path), /Divergência/)
  writeFileSync(path, original.slice(0, -4))
  await assert.rejects(audit(path), /incompleto/)
})

test('Uma colisão aciona um desvio local sem repetir a consulta nem pausar a vida', async (t) => {
  const { life } = await setup(t)
  life.start()
  life.s.items = []
  object(life.s, 'carcaca', 172, 171)
  walk(life)
  const energia = life.s.body.energiaUsadaJ ?? 0
  life.tick(0.05)
  assert.equal(life.s.plan.reflex.cause, 'contato com superfície firme')
  for (let i = 0; i < 150 && life.s.plan; i++) life.tick(0.05)
  assert.equal(life.s.plan, null)
  assert.equal(life.s.wake, 'Fim do desvio por reflexo')
  assert.ok(life.s.body.energiaUsadaJ > energia)
  assert.equal(life.s.pause, false)
  assert.ok(Math.abs(life.s.distance - 1) < 0.001)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
  assert.equal(life.s.turn, 1)
  life.flush()
  assert.equal(life.archive.history(1).filter((e) => e.tipo === 'reflexo_motor').length, 1)
  assert.equal(sense(life.s).corpo.ecoMotor.direcao, 'L')
  assert.equal(Math.abs(sense(life.s).corpo.ecoMotor.desvio.baixoM), 1)
})

test('Mesmo após três bloqueios totais o relógio avança e a frequência de consultas fica limitada', async (t) => {
  const { life } = await setup(t)
  life.start()
  life.s.items = []
  for (const [dx, dy] of [
    [0, 12],
    [0, -12],
    [12, 0],
    [-12, 0],
  ])
    object(life.s, 'carcaca', 160 + dx, 171 + dy)
  for (let attempt = 1; attempt <= 3; attempt++) {
    walk(life)
    const start = life.s.t
    for (let j = 0; j < 500 && life.s.plan; j++) life.tick(0.05)
    assert.equal(life.s.plan, null)
    assert.equal(life.s.wake, 'Nova tentativa após contato')
    assert.ok(life.s.t - start >= 5 * 2 ** (attempt - 1))
    assert.equal(life.s.pause, false)
    assert.equal(globalThis.fetch.mock.callCount(), 0)
  }
  assert.equal(life.s.distance, 0)
  life.s.items.pop()
  walk(life)
  for (let i = 0; i < 160 && life.s.plan; i++) life.tick(0.05)
  assert.ok(life.s.distance > 0.5)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})

test('Ao retomar um percurso salvo com destino coincidente, o corpo desperta sem andar nem repetir a decisão', async (t) => {
  const run = await setup(t)
  const { life } = run
  life.start()
  walk(life)
  const { plan, turn, body } = life.s
  const start = { x: body.x, y: body.y }
  plan.points = [start, start]
  life.action(1, 'pause')
  const again = await run.open()
  again.action(1, 'resume')
  again.tick(0.05)
  assert.equal(again.s.plan, null)
  assert.equal(again.s.wake, 'Destino alcançado')
  assert.equal(again.s.distance, 0)
  assert.equal(again.s.turn, turn)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
  again.flush()
  const ends = again.archive.history(1).filter((e) => e.tipo === 'fim_percurso')
  assert.equal(ends.length, 1)
  assert.equal(ends[0].dados.metros, 0)
  again.tick(0.05)
  assert.equal(again.s.turn, turn + 1)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})

test('A retomada de uma vida já parada junto a uma carcaça resolve o contato sem nova decisão', async (t) => {
  const run = await setup(t)
  const { life } = run
  life.start()
  const s = life.s
  s.items = []
  object(s, 'carcaca', 151, 179)
  Object.assign(s.body, { x: 160, y: 171 })
  s.turn = 23
  s.lastAction = { ato: 'andar', direcao: 'S' }
  s.legs = [{ id: s.turn }]
  s.wake = 'contato com superfície firme'
  s.feedback = { direcao: 'S', deslocamentoM: 0, contato: s.wake }
  s.pause = true
  life.flush()
  const other = await run.open()
  other.action(1, 'resume')
  assert.ok(other.s.plan.recovered)
  other.tick(0.05)
  other.action(1, 'pause')
  const again = await run.open()
  assert.ok(again.s.plan.reflex)
  again.action(1, 'resume')
  for (let i = 0; i < 150 && again.s.plan; i++) again.tick(0.05)
  assert.ok(again.s.body.x > 169 && again.s.body.y > 180)
  assert.equal(again.s.turn, 23)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
  assert.equal(again.s.pause, false)
  again.flush()
  assert.equal(again.archive.history(1).filter((e) => e.tipo === 'fim_reflexo').length, 1)
})

test('Regiões descarregadas preservam a coleta e as observações após reabrir o banco sem modelo', async (t) => {
  const run = await setup(t)
  const { life } = run
  life.start()
  const s = life.s
  const item = s.items.find((o) => o.type === 'pilha' && o.x === 175)
  const known = structuredClone(s.known)
  const where = { x: s.body.x, y: s.body.y }
  act(s, { ato: 'guardar', alvo: 'v' + item.id }, life.emit)
  Object.assign(s.body, { x: 2400, y: 1600 })
  expand(s, false, life.emit)
  life.flush()
  assert.equal(s.tiles['1,1'], undefined)
  assert.ok(run.db.db.prepare('SELECT COUNT(*) n FROM regions WHERE run=1').get().n >= 1)
  const again = await run.open()
  Object.assign(again.s.body, where)
  expand(again.s)
  assert.ok(again.s.tiles['1,1'])
  assert.ok(again.s.body.items.some((o) => o.id === item.id))
  assert.ok(!again.s.items.some((o) => o.id === item.id))
  for (const [key, record] of Object.entries(known)) assert.deepEqual(again.s.known[key], record)
  again.flush()
  assert.equal(run.db.budget().used, 0)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})

test('A paginação separa vozes e reflexões, decisões e percepções em históricos independentes', async (t) => {
  const { life } = await setup(t)
  life.start()
  for (let i = 0; i < 110; i++) {
    life.emit('refletir', { texto: 'registro ' + i })
    life.emit('decisao', { escolha: { ato: 'andar' } })
    life.emit('percepcao', { label: 'contato ' + i })
  }
  life.action(1, 'voice', { text: 'teste' })
  const chat = life.journal(1, undefined, 'conversa')
  assert.equal(chat.rows.length, 90)
  assert.equal(chat.rows.at(-1).texto, 'teste')
  assert.ok(chat.rows.every((o) => ['voz', 'refletir'].includes(o.tipo)))
  const older = life.journal(1, chat.before, 'conversa')
  assert.equal(older.rows.length, 22)
  assert.equal(older.before, 0)
  assert.equal(older.rows[0].tipo, 'piloto')
  assert.equal(older.rows[1].texto, 'registro 0')
  assert.ok(life.journal(1, undefined, 'decisoes').rows.every((o) => o.tipo === 'decisao'))
  assert.ok(life.journal(1, undefined, 'percepcoes').rows.every((o) => o.tipo === 'percepcao'))
  assert.throws(() => life.journal(1, undefined, 'contexto'), /inválida/)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})
