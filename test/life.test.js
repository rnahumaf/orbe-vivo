import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { Archive } from '../src/archive.js'
import { digest, audit } from '../src/audit.js'
import { Life } from '../src/life.js'
import { act, advance } from '../src/body.js'
import { create, object, sense, expand } from '../src/world.js'
import { openRouter, openRouterKey, requestDecision } from '../src/mind.js'
import { groups } from '../public/pixels.js'

const key = 'chave-sintetica-para-teste'
const usage = { cost: 0.00011, input_tokens: 3900, output_tokens: 0 }
function response(request, override = {}) {
  if (request.endpoint === 'responses')
    return {
      usage,
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Eu ouvi uma voz.' }] }],
    }
  const answers = {}
  for (const [name, q] of Object.entries(request.body.questions)) {
    const choice =
      override[name] ??
      { ato: 'andar', direcao: 'L', metros: 'media', marcha: 'rapida', acordar: 'nada' }[name] ??
      Object.keys(q.criteria ?? {})[0]
    answers[name] = q.type === 'choice' ? { type: 'choice', choice } : { type: 'noul', noul: 0.08 }
  }
  return { usage, answers }
}
async function setup(t, provider = (r) => response(r)) {
  const base = resolve(tmpdir()),
    folder = mkdtempSync(join(base, 'orbe-teste-'))
  const data = { requests: [] }
  t.after(() => {
    data.db.close()
    if (dirname(folder) === base && folder.startsWith(join(base, 'orbe-teste-')))
      rmSync(folder, { recursive: true, force: true })
  })
  data.open = async () => {
    data.db?.close()
    data.db = new Archive(folder)
    data.life = new Life(
      data.db,
      (r) => {
        data.requests.push(r)
        return provider(r)
      },
      key,
    )
    await data.life.connect()
    return data.life
  }
  await data.open()
  return data
}
async function step(life) {
  life.tick(0.1)
  assert.ok(life.flight)
  await life.flight.promise
  for (let i = 0; life.flight && i < 100; i++) life.tick(0.1)
  assert.ok(!life.flight)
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

test('A primeira vida tem contexto auditável, rota interrompida, morte e arquivo recuperável', async (t) => {
  const run = await setup(t)
  const { life, db, requests } = run
  assert.equal(life.start(), 1)
  await step(life)
  assert.equal(life.s.turn, 1)
  const start = life.s.body.x
  for (let n = 0; n < 30; n++) life.tick(0.1)
  assert.equal(requests.length, 1)
  assert.ok(life.s.body.x > start)
  life.s.body.reserve = 0
  life.s.body.health = 0.001
  life.tick(0.1)
  assert.equal(life.s, null)
  assert.equal(db.current(), undefined)
  const { resumo, eventos } = read(db, 1)
  assert.equal(resumo.encerramento, 'inanição')
  assert.equal((await audit(db.path(1))).hashFinal, resumo.hashFinal)
  assert.ok(resumo.fimUTC)
  assert.equal(resumo.decisoes, 1)
  assert.ok(resumo.distanciaMetros > 0 && resumo.distanciaMetros < 3)
  const find = (type) => eventos.find((e) => e.tipo === type).dados
  const context = find('contexto')
  assert.deepEqual(context.entrada, JSON.parse(JSON.stringify(requests[0].body)))
  assert.equal(context.endpoint, 'decisions')
  assert.equal(context.id, find('uso').id)
  assert.equal(context.id, find('decisao').consulta)
  assert.ok(context.entrada.state[1].image_url.url.startsWith('data:image/png;base64,iVBOR'))
  assert.equal(find('decisao').escolha.ato, 'andar')
  assert.equal(find('decisao').escolha.tema, undefined)
  assert.equal(find('percurso_planejado').pontos.at(-1).x, start + 48)
  assert.ok(eventos.filter((e) => e.tipo === 'posicao').length > 2)
  assert.equal(find('fim_percurso').motivo, 'inanição')
  assert.equal(eventos.at(-1).tipo, 'fim')
  assert.throws(() => life.action(1, 'voice', { text: 'Acorde' }))
  unlinkSync(db.path(1))
  const other = await run.open()
  assert.equal(read(run.db, 1).resumo.hashFinal, resumo.hashFinal)
  assert.equal(other.start(), 2)
  assert.equal(other.s.turn, 0)
})

test('Explorar, colher e esperar até concluir a interação custa só uma leitura para cada intenção', async (t) => {
  let next = 'explorar'
  const { life, requests, db } = await setup(t, (r) =>
    response(r, { ato: next, rumo: 'L', trecho: 'curta', acordar: 'nada', distante: 'ir' }),
  )
  life.start()
  const s = life.s
  s.items = []
  s.body.y = 185
  await step(life)
  assert.equal(life.view().usageRevision, 2)
  for (let j = 0; j < 500 && s.plan; j++) life.tick(0.1)
  assert.equal(s.wake, 'Destino alcançado')
  assert.equal(requests.length, 1)
  assert.ok(Math.abs(s.distance - 4) < 0.01)
  const item = object(s, 'fruto', s.body.x + 38, s.body.y)
  next = 'guardar'
  await step(life)
  assert.equal(s.lastAction.alvo, 'v' + item.id)
  for (let j = 0; j < 500 && s.plan; j++) life.tick(0.1)
  assert.equal(s.wake, 'Fim de observação')
  assert.equal(s.body.items[0].id, item.id)
  assert.equal(s.turn, 2)
  assert.equal(requests.length, 2)
  assert.equal(db.budget().used, usage.cost * 2)
  assert.equal(life.view().usageRevision, 4)
  assert.equal(life.view().sequence, db.list()[0].seq)
  assert.equal(db.history(1).filter((e) => e.tipo === 'interacao').length, 1)
})

test('O ritmo de gasto compartilha hipóteses sem remover ações ou expor o orçamento ao Jev', async (t) => {
  const { life, requests } = await setup(t, (r) => response(r, { ato: 'descansar', pausa: 'breve' }))
  life.start()
  const s = life.s
  s.items = []
  object(s, 'fruto', 172, 169).species = 0
  object(s, 'fruto', 170, 174).species = 0
  for (let i = 0; i < 7; i++) {
    await step(life)
    if (i < 6) for (let j = 0; j <= 305 && s.plan; j++) life.tick(0.1)
  }
  const classify = (r) => Object.keys(r.body.questions).filter((k) => k.startsWith('reconhecer_')).length
  assert.equal(classify(requests[0]), 2)
  assert.equal(classify(requests[6]), 1)
  const before = requests[0].body.questions,
    after = requests[6].body.questions
  assert.deepEqual(after.ato.criteria, before.ato.criteria)
  assert.deepEqual(after.alvo_comer.criteria, before.alvo_comer.criteria)
  assert.doesNotMatch(
    requests[6].body.state[0] + JSON.stringify(after),
    /orçamento|usageRevision|USD|OPENROUTER_API_KEY/i,
  )
})

test('Retomar preserva a vida e o orçamento. Zerar preserva o JSON anterior e cria o próximo número', async (t) => {
  const run = await setup(t)
  run.life.start()
  await step(run.life)
  run.life.tick(0.1)
  run.life.action(1, 'pause')
  const snapshot = run.db.current()
  const life = await run.open()
  assert.equal(life.s.pause, true)
  assert.equal(life.s.id, 1)
  assert.deepEqual(life.s.body, snapshot.body)
  assert.deepEqual(life.s.plan, snapshot.plan)
  assert.equal(life.action(1, 'reset'), 2)
  const old = read(run.db, 1)
  assert.equal(old.resumo.encerramento, 'reinício solicitado')
  assert.equal(run.db.budget().used, usage.cost)
  assert.throws(() => life.action(1, 'reset'))
  assert.equal(life.action(2, 'reset'), 3)
  assert.equal(read(run.db, 2).resumo.decisoes, 0)
  assert.deepEqual(read(run.db, 1), old)
  assert.deepEqual(
    run.db.list().map((r) => r.id),
    [3, 2, 1],
  )
})

test('O olhar para um fruto visível sobrevive à retomada e cessa com a suspensão', async (t) => {
  const run = await setup(t)
  const life = run.life
  const id = life.start()
  life.s.items = []
  life.action(id, 'place', { item: 'fruto', x: 180, y: 171 })
  const signal = 'v' + life.s.items[0].id
  assert.equal(life.view().attention.signal, signal)
  const restored = await run.open()
  assert.equal(restored.view().attention.signal, signal)
  assert.equal(sense(restored.s).visao.foco, signal)
  restored.action(id, 'hold')
  assert.equal(restored.view().attention, null)
  restored.action(id, 'drop', { x: 144, y: 171 })
  assert.equal(sense(restored.s).visao.foco, undefined)
  assert.equal(restored.s.body.effort, 0)
  assert.equal(run.requests.length, 0)
})

test('Só o Jev pode iniciar fala. A próxima voz fica na fila durante a consulta', async (t) => {
  const { life, requests, db } = await setup(t, (r) => response(r, { ato: 'falar' }))
  life.start()
  life.action(1, 'voice', { text: 'Oi!' })
  life.tick(0.1)
  life.action(1, 'voice', { text: 'Segunda mensagem' })
  await life.flight.promise
  while (life.flight) life.tick(0.1)
  assert.deepEqual(
    requests.map((r) => r.endpoint),
    ['decisions'],
  )
  assert.deepEqual(life.s.pending.context.voz, ['Oi!'])
  await step(life)
  assert.equal(requests[1].endpoint, 'responses')
  assert.equal(requests[1].body.tools, undefined)
  assert.equal(requests[1].body.input.includes('Segunda mensagem'), false)
  assert.equal(life.s.messages[0].text, 'Segunda mensagem')
  assert.ok(life.journal(1).rows.some((e) => e.texto === 'Eu ouvi uma voz.'))
  assert.equal(db.budget().used, usage.cost * 2)
  assert.throws(() => life.action(1, 'voice', { text: key }))
})

test('Uma falha de autenticação pausa sem penalidade nem repetição automática', async (t) => {
  const { life, db, requests } = await setup(t, () => {
    throw Object.assign(new Error('Chave recusada (401)'), { http: 401 })
  })
  life.verified = false
  assert.throws(() => life.start())
  assert.equal(db.list().length, 0)
  await life.connect()
  life.start()
  await step(life)
  assert.equal(life.verified, false)
  assert.equal(life.s.pause, true)
  assert.equal(db.budget().held, 0)
  const now = life.s.t
  life.tick(3600)
  assert.equal(life.s.t, now)
  assert.equal(requests.length, 1)
})

test('Reserva excedente bloqueia a próxima consulta e uma cobrança incerta continua reservada', async (t) => {
  const { life, db, requests } = await setup(t, (r) => ({ ...response(r), usage: { input_tokens: 32 } }))
  life.config(0.01, 'openai/gpt-6-luna')
  life.start()
  await step(life)
  assert.ok(life.s.pause)
  assert.equal(db.budget().held, 0.006)
  life.action(1, 'reset')
  const body = structuredClone(life.s.body)
  life.tick(0.1)
  assert.equal(requests.length, 1)
  assert.match(life.s.reason, /Orçamento/)
  assert.deepEqual(life.s.body, body)
  assert.equal(read(db, 1).resumo.uso[0].pendentes, 1)
})

test('O percurso usa uma imagem e a consulta voluntária recupera a original sem alterar o diário', async (t) => {
  const { life, db, requests } = await setup(t, (r) => response(r, { ato: 'consultar', memoria: 'inicio' }))
  life.start()
  await step(life)
  assert.equal(life.s.recalled.picture.image_url.url, requests[0].body.state[1].image_url.url)
  assert.equal(requestDecision(life.s).body.state[3].image_url.url, requests[0].body.state[1].image_url.url)
  assert.equal(db.sensory(1, true).agora.hora, '08:00:00')
  const s = create(93)
  s.items = []
  // Toda a volta dentro da mesma célula de grama, sem uma transição de terreno.
  Object.assign(s.body, { x: 164, y: 209 })
  act(s, { ato: 'andar', direcao: 'L', metros: 'curta', marcha: 'rapida', forma: 'volta' }, () => {})
  for (let i = 0; i < 150 && s.plan; i++) advance(s, 0.1, () => {})
  const state = requestDecision(s).body.state
  assert.equal(state.length, 2)
  assert.equal(JSON.parse(state[0]).percurso.locais[0].registros.length, 2)
  assert.equal(groups(s.notes).length, 1)
  assert.ok(s.notes[1].at > s.notes[0].at)
  assert.ok(s.distance > 0.9)
})

test('A passagem por grama e trilha inclui os contatos intermediários ordenados mesmo na mesma hora', () => {
  const s = create(93)
  s.items = []
  s.body.x = 163
  s.wear = { '20,21': 850, '19,21': 850 }
  act(s, { ato: 'andar', direcao: 'L', metros: 'curta', marcha: 'rapida', forma: 'volta' }, () => {})
  for (let i = 0; i < 150 && s.plan; i++) advance(s, 0.1, () => {})
  const leg = JSON.parse(requestDecision(s).body.state[0]).percurso
  const records = leg.locais.flatMap((place) => place.registros).sort((a, b) => a[1] - b[1])
  assert.equal(leg.locais.length, 2)
  assert.deepEqual(
    records.map((row) => row[2]),
    ['Início do movimento', 'Contato com grama', 'Contato com trilha', 'Destino alcançado'],
  )
  assert.deepEqual(
    records.map((row) => row[1]),
    [1, 2, 3, 4],
  )
  assert.notEqual(records[0][0], records[1][0])
})

test('O mundo fora de vista não aparece nas percepções. O desmaio dura quatro horas e usa reservas', () => {
  const s = create(77)
  s.items = []
  object(s, 'pedra', 175, 171)
  const hidden = object(s, 'fruto', 195, 171)
  const far = object(s, 'loja', 260, 186)
  assert.equal(sense(s).objetos.length, 1)
  const before = requestDecision(s).body.state
  hidden.type = 'erva'
  far.type = 'farmacia'
  assert.deepEqual(requestDecision(s).body.state, before)
  assert.equal(before[0].includes('"seed"'), false)
  const reserve = s.body.reserve
  s.body.energy = 0
  advance(s, 0.1, () => {})
  const wake = s.body.sleepUntil
  assert.equal(wake - s.t, 14400)
  advance(s, 14399, () => {})
  assert.equal(s.body.sleepUntil, wake)
  advance(s, 1, () => {})
  assert.equal(s.body.sleepUntil, 0)
  assert.equal(s.body.energy, 100)
  assert.ok(s.body.reserve < reserve)
})

test('Pausar durante uma consulta liquida o gasto uma só vez e permite reiniciar', async (t) => {
  const { life, db } = await setup(t)
  life.start()
  life.tick(0.1)
  life.action(1, 'pause')
  await life.flight.promise
  life.tick(0.1)
  assert.equal(life.s.t, 0)
  assert.equal(db.budget().held, 0)
  assert.equal(db.budget().used, usage.cost)
  assert.equal(life.action(1, 'reset'), 2)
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
  writeFileSync(path, original.replace('reinício solicitado', 'inanição'))
  await assert.rejects(audit(path), /Resumo alterado/)
  writeFileSync(path, original.replace('Primeiro despertar', 'Segundo despertar'))
  await assert.rejects(audit(path), /Divergência/)
  writeFileSync(path, original.slice(0, -4))
  await assert.rejects(audit(path), /incompleto/)
})

test('Aprendizagem por experiência permite o hábito de comer em movimento sem uma nova chamada', () => {
  const s = create(23),
    events = []
  const emit = (type, data) => events.push({ type, data })
  s.items = []
  for (let n = 0; n < 3; n++) {
    const fruit = object(s, 'fruto', 168, 171)
    act(s, { ato: 'comer', alvo: 'v' + fruit.id }, emit)
  }
  assert.ok(s.learned.sweet > 0.7)
  s.body.reserve = 15
  const near = object(s, 'fruto', 170, 171)
  act(s, { ato: 'andar', direcao: 'L', metros: 'media', marcha: 'rapida', forma: 'reta' }, emit)
  advance(s, 0.1, emit)
  assert.equal(events.find((e) => e.type === 'habito').data.objeto, near.id)
  assert.equal(s.plan, null)
  assert.ok(s.body.reserve > 40)
  assert.equal(s.turn, 4)
})

test('Uma colisão aciona um desvio local sem repetir a consulta nem pausar a vida', async (t) => {
  const { life, requests } = await setup(t)
  life.start()
  life.s.items = []
  object(life.s, 'pedra', 171, 171)
  await step(life)
  const energy = life.s.body.energy
  life.tick(0.1)
  assert.equal(life.s.plan.reflex.cause, 'contato com superfície firme')
  for (let i = 0; i < 150 && life.s.plan; i++) life.tick(0.1)
  assert.equal(life.s.plan, null)
  assert.equal(life.s.wake, 'Fim do desvio por reflexo')
  assert.ok(life.s.body.energy < energy)
  assert.equal(life.s.pause, false)
  assert.ok(Math.abs(life.s.distance - 1) < 0.001)
  assert.equal(requests.length, 1)
  assert.equal(life.s.turn, 1)
  assert.equal(life.archive.history(1).filter((e) => e.tipo === 'reflexo_motor').length, 1)
  assert.equal(sense(life.s).corpo.ecoMotor.direcao, 'L')
  assert.equal(Math.abs(sense(life.s).corpo.ecoMotor.desvio.baixoM), 1)
})

test('Mesmo após três bloqueios totais o relógio avança e a frequência de consultas fica limitada', async (t) => {
  const { life, requests } = await setup(t)
  life.start()
  life.s.items = []
  for (const [dx, dy] of [
    [0, 11],
    [0, -11],
    [11, 0],
    [-11, 0],
  ])
    object(life.s, 'pedra', 160 + dx, 171 + dy)
  for (let attempt = 1; attempt <= 3; attempt++) {
    await step(life)
    const start = life.s.t
    for (let j = 0; j < 300 && life.s.plan; j++) life.tick(0.1)
    assert.equal(life.s.plan, null)
    assert.equal(life.s.wake, 'Nova tentativa após contato')
    assert.ok(life.s.t - start >= 5 * 2 ** (attempt - 1))
    assert.equal(life.s.pause, false)
    assert.equal(requests.length, attempt)
  }
  assert.equal(life.s.distance, 0)
  life.s.items.pop()
  await step(life)
  for (let i = 0; i < 160 && life.s.plan; i++) life.tick(0.1)
  assert.ok(life.s.distance > 0.5)
  assert.equal(requests.length, 4)
})

test('Ao retomar um percurso salvo com destino coincidente, o corpo desperta sem andar nem repetir a decisão', async (t) => {
  const run = await setup(t)
  const { life } = run
  life.start()
  await step(life)
  const { plan, turn, body } = life.s
  const start = { x: body.x, y: body.y }
  plan.points = [start, start]
  life.action(1, 'pause')
  const again = await run.open()
  again.action(1, 'resume')
  again.tick(0.1)
  assert.equal(again.s.plan, null)
  assert.equal(again.s.wake, 'Destino alcançado')
  assert.equal(again.s.distance, 0)
  assert.equal(again.s.turn, turn)
  assert.equal(run.requests.length, 1)
  const ends = again.archive.history(1).filter((e) => e.tipo === 'fim_percurso')
  assert.equal(ends.length, 1)
  assert.equal(ends[0].dados.metros, 0)
  await step(again)
  assert.equal(again.s.turn, turn + 1)
  assert.equal(run.requests.length, 2)
})

test('A retomada de uma vida já parada junto a uma árvore resolve o contato sem nova decisão', async (t) => {
  const run = await setup(t)
  const { life } = run
  life.start()
  const s = life.s
  s.items = []
  object(s, 'arvore', 152, 179)
  Object.assign(s.body, { x: 160, y: 171.44 })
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
  other.tick(0.1)
  other.action(1, 'pause')
  const again = await run.open()
  assert.ok(again.s.plan.reflex)
  again.action(1, 'resume')
  for (let i = 0; i < 150 && again.s.plan; i++) again.tick(0.1)
  assert.ok(again.s.body.x > 169 && again.s.body.y > 180)
  assert.equal(again.s.turn, 23)
  assert.equal(run.requests.length, 0)
  assert.equal(again.s.pause, false)
  assert.equal(again.archive.history(1).filter((e) => e.tipo === 'fim_reflexo').length, 1)
})

function newArea(life) {
  life.start()
  life.s.messages = [{ text: 'voz reservada' }]
  life.s.memory = [{ segundos: 0, texto: 'lembrança reservada' }]
  Object.assign(life.s.body, { x: -5, y: 169 })
  const tiles = expand(life.s, false, life.emit)
  assert.ok(tiles.length > 0)
  assert.deepEqual(expand(life.s, false, life.emit), [])
  assert.equal(life.s.frontiers.length, 1)
  life.s.wake = ''
  life.s.plan = { kind: 'descanso', until: 90 }
  return life.s.frontiers[0].ids
}

test('Cada expansão tem uma única consulta isolada e auditável sem despertar o Jev', async (t) => {
  const run = await setup(t, (req) => {
    const profiles = {}
    for (const type of Object.keys(JSON.parse(req.body.input).tipos)) {
      profiles[type] = ['folha seca', 'fibra', 280, 50, true, type === 'material' ? 'abrigo' : 'nenhuma']
    }
    return {
      usage,
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(profiles) }] }],
    }
  })
  const { life, requests, db } = run
  const ids = newArea(life)
  life.tick(0.1)
  assert.equal(db.budget().held, 0.004)
  const work = life.worldFlight
  await work.promise
  for (let i = 0; i < 25; i++) life.tick(0.1)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].endpoint, 'responses')
  assert.doesNotMatch(JSON.stringify(requests), /reservada|chave-sintetica|mensagens|memoria/)
  assert.equal(life.s.turn, 0)
  assert.equal(life.s.plan.kind, 'descanso')
  assert.equal(db.budget().used, usage.cost)
  assert.equal(db.budget().held, 0)
  assert.equal(db.budget().groups[0].cause, 'Expansão do mundo')
  const created = life.s.items.filter((o) => ids.includes(o.id))
  assert.equal(created.length, ids.length)
  assert.ok(created.every((o) => o.traits?.grams > 0))
  assert.ok(created.some((o) => o.traits.build === 'abrigo'))
  assert.ok(new Set(created.map((o) => o.traits.grams)).size > 1)
  assert.ok(db.history(1).some((e) => e.tipo === 'propriedades'))
  life.action(1, 'pause')
  const again = await run.open()
  assert.deepEqual(
    again.s.items.filter((o) => ids.includes(o.id)),
    created,
  )
  assert.equal(again.s.frontiers.length, 0)
  again.action(1, 'reset')
  assert.equal(read(db, 1).resumo.uso[0].chamadas, 1)
})

test('Áreas pendentes no mesmo clima são agrupadas e uma fila sem objetos não gera cobrança', async (t) => {
  const { life, requests, db } = await setup(t, () => ({ usage, output: [] }))
  newArea(life)
  const s = life.s
  s.body.x -= 96
  const extra = expand(s, false, life.emit)
  assert.ok(extra.length)
  assert.equal(s.frontiers.length, 2)
  const combined = s.frontiers.flatMap((j) => j.regions)
  s.frontiers.push({ ids: [], weather: 'Chuva', regions: ['0,0'] })
  life.tick(0.1)
  await life.worldFlight.promise
  life.tick(0.1)
  assert.equal(requests.length, 1)
  assert.equal(s.frontiers.length, 0)
  assert.deepEqual(JSON.parse(requests[0].body.input).regioes, combined)
  assert.equal(db.budget().held, 0)
  assert.equal(db.budget().used, usage.cost)
  assert.ok(db.history(1).some((e) => e.tipo === 'expansao_vazia'))
})

test('Resposta malformada da expansão preserva o terreno, não paralisa o corpo nem gera nova cobrança', async (t) => {
  const { life, requests, db } = await setup(t, () => ({
    usage,
    output: [{ type: 'message', content: [{ type: 'output_text', text: '{}' }] }],
  }))
  const ids = newArea(life)
  life.s.items = life.s.items.filter((o) => ids.includes(o.id))
  act(life.s, { ato: 'andar', direcao: 'L', marcha: 'normal', metros: 'curta', forma: 'reta' }, life.emit)
  const from = life.s.body.x
  life.tick(0.1)
  await life.worldFlight.promise
  for (let i = 0; i < 12; i++) life.tick(0.1)
  assert.ok(life.s.body.x > from)
  assert.equal(requests.length, 1)
  assert.equal(db.budget().used, usage.cost)
  assert.ok(db.history(1).some((e) => e.tipo === 'expansao_incompleta'))
  assert.equal(life.s.pause, false)
  assert.equal(life.s.items.length, ids.length)
})
test('A reserva de uma decisão tem prioridade sobre gerar características', async (t) => {
  const { life, requests, db } = await setup(t)
  life.config(0.01, 'openai/gpt-6-luna')
  life.start()
  await step(life)
  Object.assign(life.s.body, { x: -5, y: 169 })
  expand(life.s, false, life.emit)
  life.tick(0.1)
  assert.equal(life.worldFlight, null)
  assert.equal(requests.length, 1)
  assert.equal(life.s.frontiers.length, 1)
  assert.equal(db.budget().held, 0)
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
  assert.equal(older.rows.length, 21)
  assert.equal(older.before, 0)
  assert.equal(older.rows[0].texto, 'registro 0')
  assert.ok(life.journal(1, undefined, 'decisoes').rows.every((o) => o.tipo === 'decisao'))
  assert.ok(life.journal(1, undefined, 'percepcoes').rows.every((o) => o.tipo === 'percepcao'))
  assert.throws(() => life.journal(1, undefined, 'contexto'), /inválida/)
})

test('O servidor prioriza a chave do bichinho e usa a geral apenas se a específica estiver ausente ou vazia', () => {
  const env = { OPENROUTER_API_KEY: ' geral ', OPENROUTER_API_KEY_bichinho_virtual: ' ' + key + ' ' }
  assert.equal(openRouterKey(env), key)
  assert.equal(openRouterKey({ ...env, OPENROUTER_API_KEY_bichinho_virtual: '  ' }), 'geral')
  assert.equal(openRouterKey({ OPENROUTER_API_KEY: ' geral ' }), 'geral')
  assert.equal(openRouterKey({}), '')
})

test('O transporte usa somente as três rotas do OpenRouter e exclui a credencial de todos os corpos', async (t) => {
  const { db } = await setup(t)
  const paths = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + key)
    assert.equal(new URL(url).origin, 'https://openrouter.ai')
    const endpoint = new URL(url).pathname.slice(8)
    paths.push(endpoint)
    if (endpoint === 'key') return Response.json({ data: {} })
    assert.equal(options.body.includes(key), false)
    return Response.json(response({ endpoint, body: JSON.parse(options.body) }, { ato: 'falar' }))
  })
  const life = new Life(db, undefined, key)
  await life.connect()
  life.start()
  await step(life)
  await step(life)
  assert.deepEqual(paths, ['key', 'decisions', 'responses'])
  assert.equal(life.s.pause, false)
  assert.ok(!Array.from(db.report(1)).join('').includes(key))
})

test('Uma recusa do Jev identifica modelo, status e campo sem divulgar o texto do provedor', async (t) => {
  const { db } = await setup(t)
  const privateValue = 'mensagem-nao-publicavel'
  let denied = true
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.endsWith('/key')) return Response.json({ data: {} })
    if (denied)
      return Response.json(
        {
          error: {
            message: 'Provider returned error',
            metadata: { raw: 'image width too small ' + privateValue },
          },
        },
        { status: 400 },
      )
    return Response.json(response({ endpoint: 'decisions', body: JSON.parse(opts.body) }))
  })
  const life = new Life(db, openRouter, key)
  await life.connect()
  life.start()
  await step(life)
  assert.equal(life.s.pause, true)
  assert.match(life.s.reason, /jev-1\.16.*400.*imagem/)
  assert.equal(life.s.turn, 0)
  assert.equal(life.verified, true)
  assert.equal(db.budget().held, 0)
  assert.equal(db.history(1).find((e) => e.tipo === 'uso').dados.http, 400)
  assert.equal(Array.from(db.report(1)).join('').includes(privateValue), false)
  denied = false
  life.action(1, 'resume')
  await step(life)
  assert.equal(life.s.turn, 1)
  assert.equal(life.s.id, 1)
  assert.equal(db.budget().used, usage.cost)
})
