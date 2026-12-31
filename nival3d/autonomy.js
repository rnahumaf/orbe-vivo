import { Actuators } from './actuators.js'
import { completed } from './commitments.js'
import { recipes } from './workshop.js'
import { pixelPhoto } from './sensors.js'
import { inboxSize, interval, radioLimit, validCall } from './protocol.js'

export function connection(identity = () => ({})) {
  return async observation => {
    const reply = await fetch('/api/nival3d/agent', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...observation, ...identity() }),
      signal: AbortSignal.timeout(29000),
    }).catch(() => null)
    if (!reply) return { stop: 'rede' }
    if (reply.status === 401 || reply.status === 409) return { stop: 'sessao' }
    const data = await reply.json().catch(() => null)
    if (!data) return { stop: 'rede' }
    if (reply.status === 400 && data.stop === 'formato') return { stop: 'leitura' }
    if (!reply.ok && !data.stop) return { stop: 'rede' }
    return data
  }
}

// A caixa de entrada só entrega dados ao modelo. O jogo só recebe uma
// ordem validada. Há no máximo uma captura, consulta ou ação em andamento.
export class Autonomy {
  constructor(
    hardware,
    decide,
    { event = () => {}, visible = () => !document.hidden, now = () => performance.now(), recover, story } = {},
  ) {
    this.hardware = hardware
    this.decide = decide
    this.story = story
    this.visible = visible
    this.now = now
    this.event = event
    this.recover = recover
    this.inbox = []
    this.retryExposure = false
    this.previous = null
    this.executed = 0
    this.result = null
    this.due = 0
    this.enabled = false
  }

  send(text, id) {
    if (typeof text !== 'string' || (!this.enabled && !this.failure) || this.inbox.length >= inboxSize) return false
    const message = text.trim()
    if (!message || message.length > radioLimit) return false
    this.inbox.push({ message, id })
    return true
  }

  start = () => {
    this.enabled = true
    this.due = this.now()
  }

  stop = reason => {
    this.enabled = false
    this.pending = this.preview = null
    this.failure = reason
    // A reserva pode já ter avançado mesmo sem chegar a resposta. Reiniciar
    // a partir do chassi atual, sem reapresentar uma ordem já executada.
    this.previous = this.result = null
    this.retryExposure = false
    const transient = reason === 'rede' || reason === 'provedor'
    const delay = transient && !this.retried ? (reason === 'rede' ? 4000 : 30000) : 0
    this.retryAt = delay ? this.now() + delay : Infinity
    this.event({ stop: reason, delay })
  }

  reconnect = () => {
    if (this.running || this.enabled || !this.failure || !this.visible() || this.failure === 'inativo') return
    this.retryAt = Infinity
    this.retried = true
    this.running = this.resume().finally(() => { this.running = null })
    return this.running
  }

  async resume() {
    this.event({ connecting: true })
    try {
      if (this.recover && !(await this.recover())) return this.stop('sessao')
      // Finalizar uma coleta interrompida antes de autorizar uma nova ordem.
      await this.hardware.collector?.flush(this.hardware.pose)
      this.failure = null
      this.start()
    } catch {
      this.stop('indisponivel')
    }
  }

  active = () => this.enabled && !!this.hardware.step

  advance = dt => {
    const elapsed = this.visible() ? dt : 0
    // Uma pausa do rádio não suspende a água que já saiu do lago.
    if (!this.enabled) this.hardware.soil?.water?.advance(elapsed)
    return this.hardware.advance(this.enabled ? elapsed : 0)
  }

  perceive = () => {
    if (!this.enabled && this.now() >= this.retryAt) return this.reconnect()
    if (!this.enabled || this.running || !this.visible() || (!this.pending && this.now() < this.due)) return
    this.running = this.cycle()
      .catch(() => this.stop('indisponivel'))
      .finally(() => {
        this.running = null
      })
    return this.running
  }

  async cycle() {
    if (!this.pending) {
      const observation =
        this.preview ?? (await this.hardware.observe(this.retryExposure ? pixelPhoto : undefined))
      this.preview = null
      if (!this.enabled || !this.visible()) return
      const radio = this.inbox.map(item => item.message)
      const ids = this.inbox.map(item => item.id)
      this.event({ sensors: observation.sensors })
      this.due = this.now() + interval + 150
      const tracked = ids.every(Boolean)
      const decision = await this.decide({
        ...observation, radio, ...(this.story && { company: this.story.context() }), ...(tracked && { ids }), previous: this.previous, result: this.result,
      })
      if (!this.enabled) return
      if (decision.stop === 'intervalo' && Number.isFinite(decision.delay)) {
        this.due = this.now() + Math.max(300, decision.delay)
        if (this.retried) this.event({ connecting: true, delay: decision.delay })
        return
      }
      // Uma leitura recusada antes da reserva ainda não consumiu o turno.
      // Recapturar uma vez, mantendo o resultado físico e a fila do rádio.
      if (decision.stop === 'leitura') {
        if (this.retryExposure) return this.stop('formato')
        this.retryExposure = true
        this.due = this.now() + 350
        return
      }
      if (decision.stop) return this.stop(decision.stop)
      if (
        !validCall(decision.call) ||
        !Number.isSafeInteger(decision.turn) ||
        decision.turn < 1 ||
        decision.turn <= this.executed ||
        typeof decision.speech !== 'string' ||
        decision.speech.length > 180
      )
        return this.stop('formato')
      if (tracked && ids.length && (decision.replies?.length !== ids.length ||
          ids.some((id, i) => decision.replies[i]?.id !== id))) return this.stop('formato')
      this.retryExposure = false
      this.retried = false
      this.inbox.splice(0, radio.length)
      if (decision.personal) this.story?.reflect(decision.personal, radio.length)
      this.event({ replies: decision.replies ?? [], updates: decision.updates ?? [] })
      this.pending = decision
    }
    if (!this.visible()) return
    const { call, speech, turn, goals, updates } = this.pending
    this.pending = null
    this.executed = this.previous = turn
    if (speech) this.event({ speech, replyTo: updates?.length === 1 ? updates[0].id : undefined })
    this.result = await this.hardware.execute(call, () => !this.story && this.inbox.length > 0)
    if (this.story && call.name === 'pinca' && this.result.ok) {
      const { modo, objeto } = call.args
      const name = recipes[objeto].nome
      if (modo === 'instalar') this.story.remember('Construção', name + ' · ' + this.story.life.place)
      else this.story.remember('Oficina', name)
    }
    if (goals?.length) {
      const proof = this.hardware.evidence()
      const changes = goals.filter(goal => completed(goal, proof, call, this.result))
        .map(({ id }) => ({ id, estado: 'concluido' }))
      if (!changes.length && !this.result.ok && !this.result.interrompido)
        changes.push({ id: goals[0].id, estado: 'replanejando' })
      if (changes.length) this.event({ updates: changes })
    }
    // A foto solicitada aproveita o enquadramento assim que o motor acaba
    // de girar. O orbe não precisa encarar o chão até o próximo turno.
    if (call.name === 'visao' && this.result.ok && this.enabled && this.visible())
      this.preview = await this.hardware.observe()
    this.due = Math.max(this.due, this.now() + 80)
  }
}

// Conexão local entre o observador e o piloto. A única entrada é texto.
// A saída pública exclui as decisões, o caderno e os quadros do sensor.
const channel = new EventTarget()
let receiver
export const radio = Object.freeze({
  reconnect() {
    return receiver?.reconnect()
  },
  send(text, id = crypto.randomUUID()) {
    return receiver?.send(text, id) ?? false
  },
  listen(notify) {
    const receive = e => notify(e.detail)
    channel.addEventListener('transmission', receive)
    return () => channel.removeEventListener('transmission', receive)
  },
})

function transmit({ speech, sensors, stop, delay, connecting, replies, updates, replyTo }) {
  const detail = sensors
    ? { pinca: sensors.pinca, soloC: sensors.soloC }
    : { speech, stop, delay, connecting, replies, updates, replyTo }
  channel.dispatchEvent(new CustomEvent('transmission', { detail: structuredClone(detail) }))
}

export function autonomousRide({
  soil,
  land,
  work,
  scene,
  body,
  exterior,
  optics,
  samples,
  decide,
  landing,
  laboratory,
  visible,
  recover,
  story,
}) {
  const hardware = new Actuators(
    soil,
    land,
    work,
    pose => {
      // O recorte do cenário externo da câmera do espectador não se aplica ao visor.
      const visible = exterior.visible
      try {
        exterior.visible = true
        return optics.frame(scene, pose, samples.objects, { body, tilt: pose.tilt })
      } finally {
        exterior.visible = visible
      }
    },
    landing,
    laboratory,
  )
  receiver = new Autonomy(hardware, decide, { event: transmit, visible, recover, story })
  return receiver
}
