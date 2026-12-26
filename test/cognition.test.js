import test from 'node:test'
import assert from 'node:assert/strict'
import { Archive } from '../src/archive.js'
import { ambiguity, choices, reply } from '../src/cognition.js'
import { attach, newOrb } from '../src/crew.js'
import { encosta, oficina } from '../src/demonstracao.js'
import { Life } from '../src/life.js'
import { expression, interpret, requestAssessment, requestDecision, requestLanguage } from '../src/mind.js'
import { policy } from '../src/pilot.js'
import { measure, witness } from '../src/telemetry.js'
import { restoreEnvironment } from '../src/world.js'

const noop = () => {}
const ask = (s, options = {}, suggestion) => requestLanguage(s, 'simulado', policy, suggestion, { mode: 'chat', ...options })
const input = (request) => JSON.parse(request.body.input)

test('Cada orbe usa o próprio diálogo, percurso, telemetria e imagem. Só o sinal público atravessa a equipe', () => {
  const s = encosta()
  const guest = attach(s, newOrb(2, s.body.x, s.body.y))
  s.team.push(guest)
  s.messages = [{ text: 'privado do anfitrião' }]
  guest.identity = 'privado da sessão'
  guest.messages = [{ text: 'pergunta local' }]
  witness(s, 'ensaio', { texto: 'privado da pinça' })
  witness(guest, 'ensaio', { orbe: 1, texto: 'privado do ensaio' })
  assert.equal(guest.episodes, undefined)
  guest.episodes = [...s.episodes]
  guest.dialogue = [{ orbe: 1, at: 0, pergunta: 'privado do diálogo' }]
  guest.records = [{ ...measure(s), event: 'privado do sensor' }]
  guest.recalled = { orbe: 1, agora: { voz: ['privado do banco'] } }
  guest.transmission = { queue: [{ args: { text: 'privado em trânsito' } }] }
  s.beacons = [{ type: 'platina', x: s.body.x, y: s.body.y, at: 0, player: 1 }]
  const chat = ask(guest)
  const decision = requestDecision(guest)
  assert.equal(decision.body.state.length, 2)
  assert.doesNotMatch(JSON.stringify([chat, decision, requestAssessment(guest)]), /privado|worldKey|identity|transmission/)
  assert.deepEqual(input(chat).observacoes.voz, ['pergunta local'])
  assert.equal(input(chat).observacoes.sinaisDaEquipe[0].tipo, 'platina')
  assert.throws(() => reply(s, { request: chat, mode: 'chat' }, { texto: 'Minha resposta' }, noop), /outro orbe/)
  assert.equal(s.dialogue, undefined)
})

test('A consulta visual usa só o quadro atual. A hipótese expira com a leitura e nunca vira manobra', () => {
  const s = oficina()
  s.messages = [{ text: 'minha conversa' }]
  s.legs = [{ id: s.turn, path: [{}, {}], notes: [{ label: 'percurso anterior' }] }]
  const assessment = requestAssessment(s)
  assert.doesNotMatch(assessment.body.state[0], /minha conversa|percurso anterior|mechanical|spring/)
  const answers = { funcao: { choice: 'suporte' }, risco: { noul: 0.6 }, observar: { noul: 0.8 } }
  const estimativa = interpret(assessment, answers)
  const key = ambiguity(s)
  assert.ok(key)
  s.assessment = { key, at: s.t, estimativa }
  assert.equal(ambiguity(s), undefined)
  const valid = input(ask(s, {}, estimativa))
  assert.deepEqual(valid.hipoteseJEV, { at: 0, estimativa })
  assert.equal(valid.sugestaoDeManobra, undefined)
  assert.equal(valid.podePedirJEV, false)
  const joint = s.items.find((o) => o.mechanical)
  joint.geometry.offset = 0.25
  assert.equal(input(ask(s)).hipoteseJEV, undefined)
  joint.geometry.offset = 0
  s.t += 120
  assert.equal(ambiguity(s), key)
  assert.equal(input(ask(s, {}, estimativa)).hipoteseJEV, undefined)
  s.assessment.at = s.t
  s.body.x += 200
  const moved = input(ask(s, { asked: true }, estimativa))
  assert.equal(moved.hipoteseJEV, undefined)
  assert.equal(moved.sugestaoDeManobra, undefined)
  assert.equal(moved.podePedirJEV, false)
  assert.throws(() => interpret(assessment, { ...answers, risco: { noul: -1 } }), /Probabilidade/)
})

test('A memória retém uma passagem anterior e só registra interpretações apoiadas no pedido original', () => {
  const s = encosta()
  const x = s.body.x
  witness(s, 'entrada', { texto: 'Primeiro registro' })
  s.t++
  witness(s, 'ensaio', { texto: 'Deslocamento da guia', variacao: 0.17, unidade: 'm' })
  s.body.x += 120
  for (let i = 0; i < 22; i++) {
    s.t++
    s.turn++
    s.distance++
    witness(s, 'alerta', { texto: 'Leitura ' + i })
  }
  s.body.x = x
  const request = ask(s)
  assert.equal(request.endpoint, 'responses')
  assert.equal(request.body.store, false)
  assert.equal(request.body.max_output_tokens, 600)
  const { episodios } = input(request)
  assert.equal(episodios.length, 14)
  assert.equal(episodios.at(-1).distance, 22)
  const past = episodios.find((e) => e.id === 2)
  assert.equal(past.distanciaAtualM, 0)
  assert.deepEqual(past.measurement, { value: 0.17, unit: 'm' })
  const ref = { mode: 'chat', request }
  const resposta = { texto: 'Posso comparar os deslocamentos.', objetivo: 'Mudar a rota', acao: 'restaurar' }
  witness(s, 'saida', { texto: 'Depois do pedido' })
  reply(s, ref, { ...resposta, personalidade: { texto: 'Sem evidência', evidencias: [25] } }, noop)
  assert.equal(s.character, undefined)
  const personalidade = { texto: 'Prefiro conferir as medidas da guia.', evidencias: [2] }
  reply(s, ref, { ...resposta, personalidade }, noop)
  assert.equal(s.goal, '')
  assert.equal(s.memory.at(-1).origem, 'modelo')
  const restored = JSON.parse(JSON.stringify(s))
  restoreEnvironment(restored)
  const later = input(ask(restored))
  assert.equal(later.personalidadeInferida.texto, personalidade.texto)
  assert.equal(later.observacoes.lembrancas.length, 0)
  assert.ok(later.episodios.every((e) => e.text !== personalidade.texto))
  for (let i = 0; i < 48; i++) witness(restored, 'alerta', { texto: 'Alerta' })
  assert.equal(restored.episodes.length, 48)
  assert.equal(input(ask(restored)).personalidadeInferida, undefined)
})

test('A amostra cobre o intervalo sem revelar o terreno sob o abrigo nem leituras com o sensor desligado', () => {
  const s = encosta()
  s.t = 90
  s.records = Array.from({ length: 80 }, (_, at) => ({ ...measure(s), at, event: 'Alerta', shelter: true,
    off: at === 12, wet: 98, soil: 'solo oculto' }))
  const { telemetria } = input(ask(s, { range: { start: 12, end: 70 } }))
  assert.equal(telemetria.length, 24)
  assert.equal(telemetria[0].at, 13)
  assert.equal(telemetria.at(-1).at, 70)
  assert.ok(telemetria.every((p) => !('wet' in p) && !('soil' in p)))
  assert.equal(s.records[13].wet, 98)
})

test('Um plano inválido não muda o piloto, a meta nem a memória. O próximo plano válido pode prosseguir', () => {
  const s = encosta()
  const options = { mode: 'plan', actions: choices(s) }
  const ref = { options, mode: options.mode, request: ask(s, options) }
  const plan = { texto: 'Vou explorar.', objetivo: 'Procurar água', acao: 'manter', passos: [options.actions[0].code] }
  assert.throws(() => reply(s, ref, { ...plan, passos: ['inexistente'] }, noop), /não observada/)
  assert.throws(() => reply(s, ref, { ...plan, acao: 'ajustar', ajustes: { velocidade: 160 } }, noop), /limites/)
  assert.equal(s.goal, '')
  assert.equal(s.pilot.profile.velocidade, 100)
  assert.equal(s.dialogue, undefined)
  reply(s, ref, plan, noop)
  assert.deepEqual(s.strategy, plan.passos)
  reply(s, ref, { texto: 'Sigo com a busca.', acao: 'manter' }, noop)
  assert.equal(s.goal, plan.objetivo)
  assert.equal(input(ask(s)).observacoes.intencao, plan.objetivo)
  assert.throws(() => expression({ status: 'failed', output: [] }), /incompleta/)
})

test('O arquivo recupera o quadro do autor mesmo quando o primeiro pedido foi de outro jogador', (t) => {
  const archive = new Archive(':memory:')
  t.after(() => archive.close())
  const s = encosta()
  archive.start(s)
  const guest = attach(s, newOrb(2, s.body.x, s.body.y))
  s.team.push(guest)
  for (const orb of [guest, s]) {
    orb.messages = [{ text: 'Pedido do orbe ' + orb.player }]
    const { endpoint, body } = requestDecision(orb)
    archive.save(s, [{ type: 'contexto', data: { orbe: orb.player, endpoint, entrada: body } }])
  }
  s.recalled = archive.sensory(s.id, true)
  assert.deepEqual(s.recalled.agora.voz, ['Pedido do orbe 1'])
  assert.equal(archive.sensory(s.id, true, 0, 3), null)
  guest.recalled = archive.sensory(s.id, true, 0, guest.player)
  const restored = requestDecision(guest).body.state
  assert.deepEqual(JSON.parse(restored[2]).registroAnterior.agora.voz, ['Pedido do orbe 2'])
})

test('Após falha visual, a LLM recebe a pergunta uma vez. Sem custo confirmado, a reserva fica pendente', async (t) => {
  const archive = new Archive(':memory:')
  t.after(() => archive.close())
  const requests = []
  const provider = async (request) => {
    requests.push(request)
    if (request.assessment) return { usage: { cost: requests.length === 1 ? 0.001 : undefined }, answers: {} }
    const text = JSON.stringify({ texto: 'Não consegui identificar a junta.', acao: 'manter', jev: true })
    return { usage: { cost: 0.002 }, output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }
  }
  const life = new Life(archive, provider, 'simulado')
  life.create = oficina
  await life.connect()
  const id = life.start()
  const step = async () => {
    await life.flight.promise
    life.tick(0)
  }
  life.action(id, 'voice', { mode: 'plan', text: 'Como a junta se move?' })
  await step()
  await step()
  assert.equal(life.flight, null)
  assert.deepEqual(requests.map((q) => q.endpoint), ['decisions', 'responses'])
  const fallback = input(requests[1])
  assert.deepEqual(fallback.observacoes.voz, ['Como a junta se move?'])
  assert.equal(fallback.jevIndisponivel, true)
  assert.equal(fallback.podePedirJEV, false)
  assert.equal(fallback.hipoteseJEV, undefined)
  assert.equal(archive.budget().used, 0.003)
  life.action(id, 'voice', { mode: 'plan', text: 'Vale medir de novo?' })
  await step()
  assert.equal(life.flight, null)
  assert.equal(requests.length, 3)
  assert.equal(archive.budget().held, 0.006)
  assert.equal(life.s.dialogue.length, 1)
  assert.equal(life.s.pause, false)
})
