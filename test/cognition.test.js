import test from 'node:test'
import assert from 'node:assert/strict'
import { Archive } from '../src/archive.js'
import { history } from '../src/memory-context.js'
import { visualRecord } from '../src/observation.js'
import { attach, newOrb } from '../src/crew.js'
import { encosta } from '../src/demonstracao.js'
import { measure, witness } from '../src/telemetry.js'
import { sense, restoreEnvironment } from '../src/world.js'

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
  const decision = visualRecord(guest)
  assert.equal(decision.length, 2)
  assert.doesNotMatch(JSON.stringify([history(guest), decision]), /privado|worldKey|identity|transmission/)
  assert.deepEqual(sense(guest).voz, ['pergunta local'])
  assert.equal(sense(guest).sinaisDaEquipe[0].tipo, 'platina')
  assert.equal(s.dialogue, undefined)
})

test('A memória retém uma passagem anterior sem perder a medição original', () => {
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
  const { episodios } = history(s)
  assert.equal(episodios.length, 14)
  assert.equal(episodios.at(-1).distance, 22)
  const past = episodios.find((e) => e.id === 2)
  assert.equal(past.distanciaAtualM, 0)
  assert.deepEqual(past.measurement, { value: 0.17, unit: 'm' })
  const restored = JSON.parse(JSON.stringify(s))
  restoreEnvironment(restored)
  assert.deepEqual(history(restored).episodios, episodios)
  for (let i = 0; i < 48; i++) witness(restored, 'alerta', { texto: 'Alerta' })
  assert.equal(restored.episodes.length, 48)
  assert.equal(restored.episodes[0].text, 'Primeiro registro')
})

test('A amostra cobre o intervalo sem revelar o terreno sob o abrigo nem leituras com o sensor desligado', () => {
  const s = encosta()
  s.t = 90
  s.records = Array.from({ length: 80 }, (_, at) => ({ ...measure(s), at, event: 'Alerta', shelter: true,
    off: at === 12, wet: 98, soil: 'solo oculto' }))
  const { telemetria } = history(s, { start: 12, end: 70 })
  assert.equal(telemetria.length, 24)
  assert.equal(telemetria[0].at, 13)
  assert.equal(telemetria.at(-1).at, 70)
  assert.ok(telemetria.every((p) => !('wet' in p) && !('soil' in p)))
  assert.equal(s.records[13].wet, 98)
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
    const endpoint = 'decisions', body = { state: visualRecord(orb) }
    archive.save(s, [{ type: 'contexto', data: { orbe: orb.player, endpoint, entrada: body } }])
  }
  s.recalled = archive.sensory(s.id, true)
  assert.deepEqual(s.recalled.agora.voz, ['Pedido do orbe 1'])
  assert.equal(archive.sensory(s.id, true, 0, 3), null)
  guest.recalled = archive.sensory(s.id, true, 0, guest.player)
  const restored = visualRecord(guest)
  assert.deepEqual(JSON.parse(restored[2]).registroAnterior.agora.voz, ['Pedido do orbe 2'])
})
