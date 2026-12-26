// No enlace direto, uma reserva curta absorve a variação entre capturas.
// A bancada pode transmitir lotes espaçados em até 1,25 s.
export const RESERVE_MS = 2000
export const LIVE_MS = 550
const horizon = 2500
const interrupted = (s) => s.link?.signal === 'Sinal interrompido'

export class Playback {
  constructor(present) {
    this.present = present
    this.reset()
  }
  reset() {
    clearTimeout(this.timer)
    this.timer = this.visible = this.latest = null
    this.queue = []
  }
  // O envio de comandos é imediato. Não revele o resultado da execução
  // antes de chegar ao trecho em que o orbe o registrou.
  radio(link, t = this.visible?.t) {
    if (!link || !Number.isFinite(t)) return link
    const age = link.age == null ? null : link.age + Math.max(0, (this.latest?.t ?? t) - t) +
      Math.max(0, performance.now() - this.arrived) / 1000
    const receipts = link.receipts.map((r) => {
      if (r.at == null || r.at <= t) return r
      return { id: r.id, op: r.op, sent: r.sent, status: 'aguardando confirmação' }
    })
    return { ...link, signal: this.queue[0].state.link.signal, age, receipts }
  }
  command(link) {
    if (this.latest) this.latest = { ...this.latest, link }
    return this.radio(link)
  }
  show(current, next) {
    const { state, scene, due } = current
    this.visible = { ...state, link: this.radio(this.latest.link, state.t), playback: {
      start: due, end: next?.due ?? due, motion: next?.motion ?? [],
      next: next ? { t: next.state.t, body: next.state.body } : null,
    } }
    this.present(this.visible, scene)
  }
  advance() {
    this.timer = null
    const now = performance.now()
    // Uma aba em segundo plano pode acordar muitos segmentos depois.
    // Não toque em sequência os efeitos de todos os quadros vencidos.
    while (this.queue.length > 1 && this.queue[1].due <= now) this.queue.shift()
    const [current, next] = this.queue
    if (!current) return
    if (now >= current.due) {
      this.show(current, next)
      if (!next) return
    }
    const deadline = now < current.due ? current.due : next.due
    this.timer = setTimeout(() => this.advance(), Math.ceil(deadline - now))
  }
  push(state, scene, motion) {
    if (state.waiting || !state.body || !Number.isFinite(state.t) || interrupted(state)) {
      this.reset()
      this.present(state, scene)
      return
    }
    const now = this.arrived = performance.now()
    const reserve = state.link?.seconds === 0 ? LIVE_MS : RESERVE_MS
    const last = this.queue.at(-1)
    const dt = last && Math.round((state.t - last.state.t) * 1000)
    if (!last || state.sceneId !== last.state.sceneId || state.player !== last.state.player ||
        motion === null || dt < 0 || dt > horizon || this.queue.length >= 24 ||
        now - last.due > horizon || last.due - now > reserve + horizon) {
      this.reset()
      this.latest = state
      this.queue.push({ state, scene, due: now + reserve })
      this.show(this.queue[0])
      return
    }
    this.latest = state
    if (dt === 0) {
      const changed = last.scene !== scene
      last.state = state
      last.scene = scene
      // O relógio do rádio continua correndo quando não há nova imagem.
      // Um recibo não reinicia o trecho que a câmera está percorrendo.
      const link = this.radio(state.link)
      const previous = this.visible.link
      if (changed && this.queue.length === 1) this.show(last)
      else if (link && (Math.floor(link.age) !== Math.floor(previous.age) || link.cursor !== previous.cursor ||
          link.receipts.at(-1)?.status !== previous.receipts.at(-1)?.status)) {
        this.visible = { ...this.visible, link }
        this.present(this.visible)
      }
      return
    }
    // No esgotamento, conserve a última pose e retome pelo início do
    // trecho recebido. Nenhum quadro de previsão é introduzido.
    if (this.queue.length === 1 && last.due < now) last.due = now
    const expected = last.due + dt
    this.queue.push({ state, scene, motion, due: expected })
    if (this.timer == null) this.advance()
  }
}
