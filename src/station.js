import { message } from './mind.js'
import { round } from '../public/land.js'
import { instruments } from './weather.js'
import { measure, observe, series } from './telemetry.js'
import { atlas } from './atlas.js'

export const C = 299792.458
export const DISTANCE = 4500000
export const radioOps = new Set(['auto', 'brake', 'pulse', 'tool', 'voice'])
const clone = (data) => JSON.parse(JSON.stringify(data))
const flight = (s) => s.root.distanceKm / C
const stateOf = (s) => s.transmission ??= { queue: [], receipts: [], cursor: 0 }

function channel(s) {
  const p = s.body, air = instruments(s)
  const attenuation = (p.inside ? 0.28 : 0) + p.dust * 0.55 + (p.solar < 3 ? 0.25 : 0) +
    (s.weather === 'Poeira em suspensão' ? 0.3 : 0) + (air.critical ? p.inside ? 0.37 : 1 : 0) +
    (100 - p.integridade) / 180
  if (p.desligado || p.solar < 0.25 || attenuation >= 1) return 0
  return attenuation >= 0.25 ? 1 : 2
}

// As duas pontas só trocam pacotes. Posições, telas alternativas e confirmações
// usam a mesma captura imutável. A estação não pode adiantar o cursor.
export class Station {
  constructor(app, distanceKm = DISTANCE, codec) {
    this.codec = codec
    if (!Number.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 12000000)
      throw new Error('Distância da estação inválida.')
    this.app = app
    this.distanceKm = distanceKm
    this.frames = new WeakMap()
    this.initialBudget = app.archive.budget()
    this.costs = this.initialBudget
    this.revision = app.archive.usageRevision
    if (app.s) this.start(app.s)
  }
  start(root) {
    root.distanceKm ??= this.distanceKm
    const saved = this.codec && this.app.archive.takeRadio?.()
    for (const s of [root, ...root.team]) {
      const record = saved?.find((r) => r.player === s.player && r.identity === s.identity && r.id === s.id)
      this.add(s, record?.packets)
    }
  }
  add(s, packets = []) {
    stateOf(s)
    // Até a última imagem recebida passa pela mesma barreira de chegada.
    const pending = packets.map((packet) => ({ ...packet, budget: this.costs }))
    this.frames.set(s, { pending, received: [], next: s.t, activeUntil: s.t + 3 })
    this.capture(s)
  }
  checkpoint() {
    if (!this.codec || !this.app.s) return
    const root = this.app.s
    return [root, ...root.team].map((s) => {
      const f = this.frames.get(s)
      // Guarde a próxima a chegar. Trocar pela mais nova a cada alarme
      // poderia adiar para sempre uma viagem maior que o intervalo entre eles.
      return { id: s.id, identity: s.identity, player: s.player, packets: [f.last, f.pending[0]].filter(Boolean) }
    })
  }
  send(s, op, args, id, nonce, backlog = 0) {
    const tx = stateOf(s)
    if (!radioOps.has(op) || !Number.isSafeInteger(id) || id <= 0) throw new Error('Identificador de transmissão inválido.')
    if (id <= tx.cursor) {
      if (nonce && tx.receipts.find((r) => r.id === id)?.nonce !== nonce)
        throw new Error('Comando de outra aba já registrado. Confira a estação.')
      return
    }
    if (id !== tx.cursor + 1 || tx.queue.length >= 32) throw new Error('Fila de transmissão indisponível. Atualize a estação.')
    const key = this.app.radio(s).key
    if (op === 'voice') {
      const text = message(args.text)
      if (key && text.includes(key)) throw new Error('Não envie uma chave pelo rádio.')
      args = { text, mode: args.mode === 'plan' ? 'plan' : 'chat', range: args.range }
    } else if (op === 'pulse') args = { left: args.left, right: args.right }
    else if (op === 'tool') args = { code: args.code, program: args.program }
    else args = {}
    this.frames.get(s).activeUntil = s.t + flight(s) + 3
    tx.cursor = id
    // Um comando que chegou durante a recuperação pertence ao presente.
    const sent = s.t + backlog
    const packet = { id, op, args, sent, due: sent + flight(s) }
    tx.queue.push(packet)
    tx.receipts.push({ id, op, sent, nonce })
    if (tx.receipts.length > 64) tx.receipts.shift()
    this.app.flush()
  }
  receive(s) {
    const tx = stateOf(s), item = tx.queue[0]
    if (!item || item.due > s.t || (tx.nextTx ?? 0) > s.t) return
    const strength = channel(s)
    if (!strength) {
      tx.nextTx = s.t + 1
      return
    }
    if (item.op === 'voice' && this.app.radio(s).flight) return
    // Consuma antes da execução para que até a gravação interna do
    // planejamento registre a entrada e o recibo uma única vez.
    tx.queue.shift()
    this.app.archive.delivered?.()
    const receipt = tx.receipts.find((o) => o.id === item.id)
    receipt.at = s.t
    tx.nextTx = s.t + (strength === 1 ? 1 : 0.1)
    try {
      this.app.action(s.id, item.op, item.args, s)
    } catch (error) {
      receipt.error = error.message
      const emit = this.app.emitter(s)
      if (item.op === 'voice') emit('voz', { texto: item.args.text })
      emit('aviso', { texto: 'Transmissão ' + item.id + ' · ' + receipt.error })
      this.app.flush()
    }
  }
  capture(s) {
    observe(s)
    const f = this.frames.get(s)
    if (!f) return
    while (f.pending.length && f.pending[0].arrival <= s.t) {
      const next = f.pending.shift()
      const packet = this.codec ? this.codec.decode(next.data) : next.data
      if (this.codec) f.last = next
      packet.memory = next.memory
      packet.budget = next.budget
      f.received.push(packet)
      // No WebSocket, estado e mapa saem no mesmo envio. Só o cliente
      // HTTP precisa voltar a um quadro anterior ao buscar o mapa.
      if (f.received.length > (this.codec ? 1 : 8)) f.received.shift()
    }
    if (s.t < f.next) return
    const strength = channel(s)
    // O enlace ruim diminui a frequência e exige mais tempo para codificar
    // o lote. Nunca mude o tempo de propagação de um pacote.
    const idle = this.idle || s.t > f.activeUntil
    f.next = round(s.t + (strength === 2 ? idle ? 1 : 0.2 : 1.25))
    if (!strength) return
    const view = this.app.view(true, s)
    const map = this.app.scene(s, 'global')
    // Cópias de mapas de memória são mais caras e mudam menos que a pose.
    if (!f.memory || s.t - f.memory.at >= 1) {
      const memory = { known: s.known, seen: s.seen, route: s.route }
      f.memory = { at: s.t, data: this.codec ? this.codec.encode(memory) : clone(memory) }
    }
    const acknowledgements = s.transmission.receipts.filter((o) => o.at != null)
    const packet = { view, map, acknowledgements, sound: measure(s), strength }
    if (this.revision !== this.app.archive.usageRevision) {
      this.costs = this.app.archive.budget()
      this.revision = this.app.archive.usageRevision
    }
    const arrival = Math.max(f.pending.at(-1)?.arrival ?? 0, s.t + flight(s) + (strength === 1 ? 0.6 : 0))
    const data = this.codec ? this.codec.encode(packet) : clone(packet)
    f.pending.push({ data, arrival, memory: f.memory.data, budget: this.costs })
    if (f.next === 0.2) f.next += (s.player % 4) * 0.05
  }
  packet(s, at) {
    const list = this.frames.get(s)?.received ?? []
    return at == null ? list.at(-1) : list.find((p) => p.view.t === Number(at))
  }
  view(s) {
    const frame = this.frames.get(s)
    if (frame) frame.activeUntil = Math.max(s.t + 3, frame.activeUntil)
    const packet = this.packet(s), radio = this.app.radio(s)
    const tx = stateOf(s)
    const receipts = tx.receipts.slice(-12).map(({ id, op, sent }) => {
      const ack = packet?.acknowledgements.find((o) => o.id === id)
      const status = ack ? ack.error ? 'recusado' : 'recebido' :
        s.t < sent + flight(s) ? 'em trânsito' : 'aguardando confirmação'
      return { id, op, sent, status, at: ack?.at, error: ack?.error }
    })
    const age = packet ? round(s.t - packet.view.t) : null
    return {
      ...packet?.view, waiting: !packet, id: s.id, sceneId: s.id, player: s.player,
      ready: radio.verified, hasKey: Boolean(radio.key), paused: s.pause,
      link: { distance: s.root.distanceKm, seconds: flight(s), cursor: tx.cursor, receipts, age,
        signal: !packet ? 'Aguardando sinal' : age > flight(s) + 3 ? 'Sinal interrompido' :
          packet.strength === 1 ? 'Sinal fraco' : 'Conectado' },
      acoustic: packet?.sound,
    }
  }
  scene(s, mode, at) {
    const packet = this.packet(s, at)
    if (!packet) return { id: 0, waiting: true }
    if (mode === 'global' || mode === 'visor') return packet.map
    const memory = this.codec ? this.codec.decode(packet.memory) : packet.memory
    return { ...packet.map, ...memory }
  }
  atlas(s, area) {
    const packet = this.packet(s)
    if (!packet) return { known: {}, seen: {}, more: false }
    const memory = this.codec ? this.codec.decode(packet.memory) : packet.memory
    return atlas(s, area, packet.view.t, memory)
  }
  budget(s) {
    const costs = s ? this.packet(s)?.budget ?? this.initialBudget : this.app.archive.budget()
    return { ...costs, ...this.app.archive.preferences() }
  }
  records(s, since) {
    const packet = this.packet(s)
    return packet ? series(s, packet.view.t, since) : []
  }
  journal(s, before, channel, after) {
    const packet = this.packet(s)
    if (!packet) return { rows: [], before: 0, after: 0 }
    return this.app.journal(s.id, Math.min(before || Infinity, packet.view.sequence + 1), channel, after, s.player)
  }
}
