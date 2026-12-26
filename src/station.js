import { validateFirmware } from './firmware.js'
import { validateObjective } from './advisor.js'
import { round } from '../public/land.js'
import { sky } from '../public/environment.js'
import { measure, observe, series } from './telemetry.js'
import { atlas, overview } from './atlas.js'

export const C = 299792.458
// No jogo o enlace é direto. A bancada ainda aceita distâncias explícitas
// para reproduzir sessões antigas e ensaiar o transporte de pacotes.
export const DISTANCE = 0
// Os ensaios físicos do simulador clássico ainda usam o rádio de bancada.
// A estação dos jogadores transmite firmware ou um objetivo sem atuadores.
const benchOps = new Set(['auto', 'brake', 'pulse', 'tool', 'voice'])
function checkTransmission(app, op) {
  if (op === 'firmware' || op === 'objective' || app.demonstration && benchOps.has(op)) return
  throw new Error('A condução do orbe pertence ao firmware.')
}
export function message(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 600) throw new Error('Use uma mensagem de 1 a 600 caracteres.')
  return value.trim().replace(/[\x00-\x1f]/g, ' ').replace(/(?:sk-[A-Za-z0-9_-]{12,}|bearer\s+\S+)/gi, '[credencial omitida]')
}
const clone = (data) => JSON.parse(JSON.stringify(data))
const flight = (s) => s.root.distanceKm / C
const stateOf = (s) => s.transmission ??= { queue: [], receipts: [], cursor: 0 }
const angle = (radians) => Math.round(radians * 10000) / 10000
const cutoff = (packet, at) => at == null ? packet.view.t : Math.min(Number(at), packet.view.t)
const poseLimit = 80 // Quatro segundos no passo de 50 ms.

function pose(s) {
  const p = s.body
  return [s.t, round(p.x), round(p.y), round(p.z), angle(p.angle),
    angle(p.spinL), angle(p.spinR), angle(p.pitch), angle(p.roll)]
}

function samePose(a, b) {
  for (let i = 1; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

function tracePose(f, s, strength) {
  if (!strength) {
    f.lost = true
    f.segment.length = 0
    return
  }
  if (f.lost || s.t <= (f.segment.at(-1)?.[0] ?? f.start)) return
  f.segment.push(pose(s))
}

function remember(f, memory, at) {
  if (f.history.at(-1)?.memory === memory) return
  // Referências aos blocos originais, sem clonar o mapa. Cinco capturas
  // distintas cobrem pelo menos quatro segundos da apresentação.
  f.history.push({ at, memory })
  if (f.history.length > 5) f.history.shift()
}

function channel(s) {
  const p = s.body, air = sky(s)
  const attenuation = (p.inside ? 0.28 : 0) + p.dust * 0.55 + (p.solar < 3 ? 0.25 : 0) +
    (s.weather === 'Poeira em suspensão' ? 0.3 : 0) + (air.chuva || air.areia ? p.inside ? 0.37 : 1 : 0) +
    (100 - p.integridade) / 180
  if (p.desligado || p.solar < 0.25 || attenuation >= 1) return 0
  return attenuation >= 0.25 ? 1 : 2
}

// As duas pontas só trocam pacotes. Posições, telas alternativas e confirmações
// usam a mesma captura imutável. A estação não pode adiantar o cursor.
export class Station {
  constructor(app, distanceKm = DISTANCE, codec) {
    this.codec = codec
    if (!Number.isFinite(distanceKm) || distanceKm < 0 || distanceKm > 12000000)
      throw new Error('Distância da estação inválida.')
    this.app = app
    this.distanceKm = distanceKm
    this.frames = new WeakMap()
    // Os trechos acompanham o pacote em trânsito apenas em memória.
    this.segments = new WeakMap()
    if (app.s) this.start(app.s)
  }
  start(root) {
    root.distanceKm = this.distanceKm
    const saved = this.codec && this.app.archive.takeRadio?.()
    for (const s of [root, ...root.team]) {
      if (s.standby) continue
      const record = saved?.find((r) => r.player === s.player && r.identity === s.identity && r.id === s.id)
      this.add(s, record?.packets)
    }
  }
  add(s, packets = []) {
    const tx = stateOf(s)
    // Ao retomar uma missão, inclusive da reserva, retire só o tempo de voo.
    // A data de envio continua protegendo as ações durante a recuperação.
    if (!this.distanceKm) for (const item of tx.queue) item.due = item.sent
    const pending = this.distanceKm ? packets.slice() : packets.map((packet) =>
      ({ ...packet, arrival: Math.min(s.t, packet.arrival) }))
    this.frames.set(s, { pending, received: [], next: s.t, activeUntil: s.t + 3,
      history: [], segment: [], poses: [], start: -1 })
    this.capture(s)
  }
  checkpoint() {
    if (!this.codec || !this.app.s) return
    const root = this.app.s
    return [root, ...root.team].filter((s) => !s.standby).map((s) => this.record(s))
  }
  record(s) {
    const f = this.frames.get(s)
    // Guarde a próxima a chegar. Trocar pela mais nova a cada alarme
    // poderia adiar para sempre uma viagem maior que o intervalo entre eles.
    return { id: s.id, identity: s.identity, player: s.player, packets: [f.last, f.pending[0]].filter(Boolean) }
  }
  send(s, op, args, id, nonce, backlog = 0) {
    const tx = stateOf(s)
    checkTransmission(this.app, op)
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Identificador de transmissão inválido.')
    if (id <= tx.cursor) {
      if (nonce && tx.receipts.find((r) => r.id === id)?.nonce !== nonce)
        throw new Error('Comando de outra aba já registrado. Confira a estação.')
      return
    }
    if (id !== tx.cursor + 1 || tx.queue.length >= 32) throw new Error('Fila de transmissão indisponível. Atualize a estação.')
    if (op === 'objective') {
      if (!this.app.objectives || s.root.exoplanet !== 1) throw new Error('Objetivos indisponíveis nesta missão.')
      if (s.t - (tx.receipts.findLast((r) => r.op === op)?.sent ?? -Infinity) < 5)
        throw new Error('Aguarde cinco segundos antes de mudar o objetivo.')
      args = validateObjective(args)
      if (args.activateFrom && this.packet(s)?.view.expedition?.firmware.version !== args.activateFrom)
        throw new Error('O firmware mudou. Confira o piloto ativo antes de reenviar.')
    } else if (op === 'firmware') {
      args = validateFirmware(args)
      if (args.version && !this.packet(s)?.view.expedition?.firmware.versions.some((v) => v.version === args.version))
        throw new Error('Versão ausente do último relatório recebido.')
    } else if (op === 'voice') args = { text: message(args.text) }
    else if (op === 'pulse') args = { left: args.left, right: args.right }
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
    // Retire o pacote da fila antes da gravação feita pelo comando.
    tx.queue.shift()
    this.app.archive.delivered?.()
    const receipt = tx.receipts.find((o) => o.id === item.id)
    receipt.at = s.t
    tx.nextTx = s.t + (strength === 1 && this.distanceKm ? 1 : 0.1)
    if (!this.distanceKm) this.frames.get(s).next = s.t
    try {
      // Um pacote de pilotagem pode ter partido antes da atualização.
      checkTransmission(this.app, item.op)
      this.app.action(s.id, item.op, item.args, s)
    } catch (error) {
      receipt.error = error.message
      const emit = this.app.emitter(s)
      emit('aviso', { texto: 'Transmissão ' + item.id + ' · ' + receipt.error })
      this.app.flush()
    }
  }
  deliver(s, f) {
    while (f.pending.length && f.pending[0].arrival <= s.t) {
      const next = f.pending.shift()
      // Na recuperação, vários quadros podem chegar entre dois envios.
      // Guarde o último em gzip até a primeira leitura, inclusive sem abas.
      if (this.codec) {
        const segment = this.segments.get(next)
        if (segment) {
          remember(f, next.memory, segment.at)
          if (segment.lost) {
            f.poses.length = 0
            f.breakAt = segment.at
          }
          f.poses.push(...segment.poses)
          if (f.poses.length > poseLimit) f.poses.splice(0, f.poses.length - poseLimit)
          this.segments.delete(next)
        }
        f.last = next
        f.received.length = 0
        if (f.decoded && f.decoded.source !== next.memory) f.decoded = undefined
        continue
      }
      const packet = next.data
      remember(f, next.memory, packet.view.t)
      packet.memory = next.memory
      f.received.push(packet)
      if (f.received.length > 8) f.received.shift()
    }
  }
  capture(s) {
    observe(s)
    const f = this.frames.get(s)
    if (!f) return
    this.deliver(s, f)
    if (!this.codec && s.t < f.next) return
    const strength = channel(s)
    if (this.codec) tracePose(f, s, strength)
    if (s.t < f.next) return
    // O enlace ruim diminui a frequência e exige mais tempo para codificar
    // o lote. Nunca mude o tempo de propagação de um pacote.
    const idle = this.idle || s.t > f.activeUntil
    const interval = strength === 2 ? 0.2 : this.distanceKm ? 1.25 : 0.3
    f.next = round(s.t + (idle ? Math.max(1, interval) : interval))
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
    const arrival = this.distanceKm ? Math.max(f.pending.at(-1)?.arrival ?? 0,
      s.t + flight(s) + (strength === 1 ? 0.6 : 0)) : s.t
    const data = this.codec ? this.codec.encode(packet) : clone(packet)
    const next = { data, arrival, memory: f.memory.data }
    if (this.codec) {
      if (f.lost) f.segment.push(pose(s))
      this.segments.set(next, { at: s.t, poses: f.segment, lost: f.lost })
      f.segment = []
      f.start = s.t
      f.lost = false
    }
    f.pending.push(next)
    if (arrival <= s.t) this.deliver(s, f)
    if (f.next === 0.2) f.next += (s.player % 4) * 0.05
  }
  packet(s, at) {
    const f = this.frames.get(s)
    if (!f) return
    const list = f.received
    if (!list.length && f.last) {
      const { data, memory } = f.last
      list.push({ ...this.codec.decode(data), memory })
      // A primeira captura restaurada não possui o trecho intermediário.
      remember(f, memory, list[0].view.t)
    }
    return at == null ? list.at(-1) : list.find((p) => p.view.t === Number(at))
  }
  motion(s, after) {
    if (!this.codec || !Number.isFinite(after)) return
    const until = this.packet(s)?.view.t
    if (!(until > after)) return
    const f = this.frames.get(s)
    if (f.breakAt > after && f.breakAt <= until) return null
    // O estado já inclui a pose final. Não complete lacunas antigas com
    // uma linha reta nem ofereça poses de uma transmissão ainda em viagem.
    const { poses } = f
    const start = poses.findIndex(([t]) => t === after)
    if (start < 0 || poses.at(-1)[0] !== until) return
    const points = []
    for (let i = start + 1; i < poses.length - 1; i++) {
      // Em repouso, só o começo e o fim da pausa importam. Os extremos
      // usam a mesma precisão das amostras para não inventar deslocamento.
      if (!samePose(poses[i - 1], poses[i]) || !samePose(poses[i], poses[i + 1])) points.push(poses[i])
    }
    if (points.length) return points
  }
  view(s) {
    const frame = this.frames.get(s)
    if (frame) frame.activeUntil = Math.max(s.t + 3, frame.activeUntil)
    const packet = this.packet(s)
    const tx = stateOf(s)
    const receipts = tx.receipts.slice(-12).map(({ id, op, sent }) => {
      const ack = packet?.acknowledgements.find((o) => o.id === id)
      const status = ack ? ack.error ? 'recusado' : 'recebido' :
        this.distanceKm && s.t < sent + flight(s) ? 'em trânsito' : 'aguardando confirmação'
      return { id, op, sent, status, at: ack?.at, error: ack?.error }
    })
    const age = packet ? round(s.t - packet.view.t) : null
    return {
      ...packet?.view, waiting: !packet, id: s.id, sceneId: s.id, player: s.player,
      paused: s.pause,
      link: { distance: s.root.distanceKm, seconds: flight(s), cursor: tx.cursor, receipts, age,
        ...(!packet && { earliest: Math.max(0, round(flight(s) - (s.t - (s.landedAt ?? 0)))) }),
        signal: !packet ? 'Aguardando sinal' : age > flight(s) + 3 ? 'Sinal interrompido' :
          packet.strength === 1 ? 'Sinal fraco' : 'Conectado' },
      acoustic: packet?.sound,
    }
  }
  memory(s, packet) {
    if (!this.codec) return packet.memory
    // Várias poses compartilham a mesma captura de memória. Nunca consulte
    // a memória viva do orbe para completar uma imagem que já viajou.
    const f = this.frames.get(s)
    if (f.decoded?.source !== packet.memory)
      f.decoded = { source: packet.memory, value: this.codec.decode(packet.memory) }
    return f.decoded.value
  }
  scene(s, mode, at) {
    const packet = this.packet(s, at)
    if (!packet) return { id: 0, waiting: true }
    if (mode === 'global' || mode === 'visor') return packet.map
    return { ...packet.map, ...this.memory(s, packet) }
  }
  memoryAt(s, at) {
    const packet = this.packet(s)
    if (!packet) return {}
    const until = cutoff(packet, at)
    const sample = until === packet.view.t ? packet : this.frames.get(s).history.findLast((p) => p.at <= until)
    return { until, memory: sample && this.memory(s, sample) }
  }
  atlas(s, area, at) {
    const { until, memory } = this.memoryAt(s, at)
    if (until == null) return { known: {}, seen: {}, more: false }
    return atlas(s, area, until, memory)
  }
  chart(s, cursor, at) {
    const { until, memory } = this.memoryAt(s, at)
    return overview(s, memory, until, cursor)
  }
  records(s, since, at) {
    const packet = this.packet(s)
    return packet ? series(s, cutoff(packet, at), since) : []
  }
  journal(s, before, channel, after) {
    const packet = this.packet(s)
    if (!packet) return { rows: [], before: 0, after: 0 }
    return this.app.journal(s.id, Math.min(before || Infinity, packet.view.sequence + 1), channel, after, s.player)
  }
}
