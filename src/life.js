import { create, object, nearObjects, look, expand, restoreEnvironment, sense } from './world.js'
import { exposure, sky } from '../public/environment.js'
import { generationRequest, applyProfiles } from './expansion.js'
import { act, advance, interrupt, note, remember, resumeContact, trace } from './body.js'
import { foco, telemetria } from './robo.js'
import {
  aoAlcance, tile, blocked, clamp, label, ofertas, position, relevo, round, stamp, visible,
} from '../public/land.js'
import { caracterizar } from '../public/nature.js'
import { cabeNoSolo } from './ruinas.js'
import { confirmarRelato } from './radio.js'
import { bearings, direction } from './navigation.js'
import {
  JEV,
  LLMS,
  openRouter,
  openRouterKey,
  requestDecision,
  requestLanguage,
  selectDecision,
  expression,
  message,
} from './mind.js'

const EMPTY = 'Prévia sem custo'
const MAX_MONTH = 10000
const atividades = {
  deslocamento: 'Em movimento',
  brincadeira: 'Brincando',
  escavação: 'Escavando',
  desmontagem: 'Desmontando',
  observação: 'Observando',
  espera: 'Em espera',
}
export { ofertas as objects }
const linguagem = { falar: 'Falando', planejar: 'Planejando', refletir: 'Refletindo', transmitir: 'Transmitindo' }
const captions = {
  explorar: 'Explorar',
  plantar: 'Plantar',
  andar: 'Deslocar-se',
  cavar: 'Cavar',
  vasculhar: 'Vasculhar morro',
  construir: 'Montar',
  desmontar: 'Desmontar',
  extrair: 'Retirar broto',
  regar: 'Regar',
  preparar: 'Preparar canteiro',
  coletar: 'Coletar água',
  entrar: 'Entrar no contêiner',
  sair: 'Sair do contêiner',
  depositar: 'Depositar',
  retirar: 'Retirar do depósito',
  brincar: 'Brincar',
  aproximar: 'Aproximar-se',
  recarregar: 'Recarregar',
  guardar: 'Guardar',
  mover: 'Mover',
  soltar: 'Soltar',
  deixar_mala: 'Deixar mala',
  pegar_mala: 'Pegar mala',
  reparar: 'Reparar',
  esperar: 'Aguardar',
  transmitir: 'Transmitir à órbita',
  consultar: 'Consultar',
  falar: 'Falar',
  refletir: 'Refletir',
  planejar: 'Planejar',
}
function describe(d) {
  const distance =
    d.ato === 'explorar'
      ? { curta: '4 m', media: '8 m', longa: '12 m' }[d.trecho]
      : { curta: '1 m', media: '3 m', longa: '6 m' }[d.metros]
  const pause = { breve: '15 s', media: '1 min', longa: '3 min' }[d.pausa]
  const curve = {
    reta: 'em linha reta',
    volta: 'em círculo',
    arcoE: 'em arco à esquerda',
    arcoD: 'em arco à direita',
  }[d.forma]
  const way = {
    N: 'norte',
    NE: 'nordeste',
    L: 'leste',
    SE: 'sudeste',
    S: 'sul',
    SO: 'sudoeste',
    O: 'oeste',
    NO: 'noroeste',
  }[d.rumo ?? d.direcao]
  return [
    captions[d.ato] ?? d.ato,
    label[d.obra],
    d.gesto?.replace('_', ' '),
    distance,
    pause,
    way,
    curve,
    d.alvo === 'nenhum' ? null : d.alvo,
    d.memoria,
    d.peca,
    d.tema,
    d.sentido && 'visão ' + { terreno: 'do terreno', objetos: 'de objetos', termica: 'térmica' }[d.sentido],
  ]
    .filter(Boolean)
    .join(' · ')
}

export class Life {
  constructor(archive, provider = openRouter, key = openRouterKey(process.env)) {
    this.archive = archive
    this.provider = provider
    this.key = key
    this.verified = false
    this.pendingEvents = []
    this.s = archive.current()
    this.preview = this.s || create(52)
    this.flight = null
    this.worldFlight = null
    this.nextGeneration = 0
    this.lastSaved = 0
    if (this.s) {
      const s = this.s
      if (s.versaoMundo == null) this.emit('transicao_mundo', { estadoAnterior: s })
      const migrada = restoreEnvironment(s)
      s.pause = true
      s.body.held = false
      s.reason = migrada
        ? 'Histórico preservado. A missão recomeça na superfície com um novo robô.'
        : 'Missão recuperada. Retome quando quiser.'
      if (migrada) this.emit('orbita', { texto: s.radio.mensagem })
      this.emit('retomada', { instante: s.t })
      this.flush()
    }
  }
  emit = (type, data) => {
    this.pendingEvents.push({ type, at: this.s.t, data: structuredClone(data) })
  }
  flush(reason = null) {
    this.archive.save(this.s, this.pendingEvents, reason)
    this.pendingEvents = []
    this.lastSaved = this.s.t
  }
  async connect(key) {
    const candidate = key?.trim() || this.key
    if (!candidate || /\s/.test(candidate) || candidate.length > 800)
      throw new Error('Informe uma chave do OpenRouter.')
    if (this.provider === openRouter) {
      let ok
      try {
        const response = await fetch('https://openrouter.ai/api/v1/key', {
          headers: { Authorization: 'Bearer ' + candidate },
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        })
        ok = response.status
      } catch {
        throw new Error('Sem conexão com o OpenRouter. Tente novamente.')
      }
      if (ok !== 200)
        throw new Error(
          ok === 401
            ? 'Chave recusada pelo OpenRouter (401). Informe uma chave válida em Orçamento.'
            : 'Consulta de chave indisponível (' + ok + ').',
        )
    }
    this.key = candidate
    this.verified = true
  }
  config(limit, model) {
    if (!Number.isFinite(limit) || limit < 0.01 || limit > MAX_MONTH || !LLMS.includes(model))
      throw new Error('Confira o modelo e o orçamento.')
    if (this.flight) throw new Error('Aguarde a consulta em curso para mudar a configuração.')
    this.archive.configure({ limit, model })
    this.nextGeneration = 0
  }
  start() {
    if (this.s) throw new Error('Já existe uma missão em andamento.')
    if (!this.verified) throw new Error('Conecte a chave do OpenRouter.')
    const s = create()
    this.nextGeneration = 0
    this.archive.start(s)
    this.s = s
    this.emit('regioes_iniciais', {
      oxigenioPercentual: s.oxigenio,
      regioes: Object.keys(s.tiles),
      objetos: s.items,
      escala: '16 pixels por metro',
    })
    trace(s, this.emit, true)
    this.emit('vida', { texto: s.wake })
    this.emit('orbita', { texto: s.radio.mensagem })
    s.pause = false
    this.flush()
    return s.id
  }
  end(reason) {
    const s = this.s
    if (this.flight || this.worldFlight)
      throw new Error('Aguarde a conclusão da leitura ou expansão em andamento.')
    if (s.plan) interrupt(s, this.emit, reason)
    s.end = reason
    s.pause = true
    s.body.end = true
    s.body.held = false
    this.emit('fim', {
      motivo: reason, corpo: s.body, posicao: position(s.body), missao: s.missao, relatos: s.radio.relatorios,
    })
    try {
      this.flush(reason)
    } finally {
      if (!this.archive.current()) {
        this.preview = s
        this.s = null
      }
    }
  }
  require(id) {
    if (!this.s || this.s.id !== id) throw new Error('Esta missão já terminou. Atualize a tela.')
    return this.s
  }
  action(id, op, args = {}) {
    const s = this.require(id)
    if (op === 'pause') {
      s.pause = true
      this.emit('pausa', { motivo: 'usuário' })
    } else if (op === 'resume') {
      if (!this.verified) throw new Error('Conecte a chave do OpenRouter.')
      s.pause = false
      s.reason = ''
      this.emit('continuacao', {})
      resumeContact(s, this.emit)
    } else if (op === 'voice') {
      let text = message(args.text)
      if (this.key && args.text.includes(this.key)) throw new Error('Nunca envie a sua chave ao bichinho.')
      if (s.messages.length >= 8) throw new Error('Aguarde a próxima leitura das mensagens.')
      s.messages.push({ text, at: s.t })
      this.emit('voz', { texto: text })
      if (!s.body.desligado && !this.flight && !s.pending) interrupt(s, this.emit, 'Voz percebida')
    } else if (op === 'reset') {
      if (!this.verified) throw new Error('Conecte o OpenRouter para iniciar outra missão.')
      this.end('reinício solicitado')
      return this.start()
    } else if (op === 'hold' || op === 'drop' || op === 'place') {
      if (this.flight) throw new Error('Aguarde a decisão atual.')
      if (op !== 'place' && s.body.inside) throw new Error('O robô está abrigado em um contêiner.')
      const x = Math.round(args.x),
        y = Math.round(args.y)
      if (op !== 'hold' && (!Number.isFinite(x) || !Number.isFinite(y) || !s.tiles[tile(x, y)]))
        throw new Error('Escolha uma área já gerada.')
      if (op === 'place') {
        if (
          !ofertas.includes(args.item) ||
          !cabeNoSolo(s, caracterizar(s, { type: args.item, x, y })) ||
          Math.hypot(x - s.body.x, y - s.body.y) < 13
        )
          throw new Error('Escolha um espaço livre.')
        const o = object(s, args.item, x, y, true)
        o.gifted = true
        this.emit('objeto_criado', o)
        if (nearObjects(s).some((f) => f.id === o.id)) {
          note(s, this.emit, 'A pessoa enviou um objeto à superfície.')
          if (!s.body.desligado) {
            interrupt(s, this.emit, 'Mudança visual próxima')
            s.attention = { object: o.id, until: s.t + 2.6 }
          }
        }
      } else if (op === 'hold') {
        if (!s.body.held) {
          interrupt(s, this.emit, 'Pressão e suspensão')
          s.attention = null
          s.body.held = true
          note(s, this.emit, 'Pressão nas laterais')
        }
      } else {
        if (!args.cancel && blocked(s, { x, y }))
          throw new Error('Escolha solo livre para soltar o robô.')
        const from = position(s.body)
        if (!s.body.held) interrupt(s, this.emit, 'Pressão e suspensão')
        if (!args.cancel) {
          s.body.inside = null
          s.body.z = relevo(s.items, { x, y })
          Object.assign(s.body, { x, y })
        }
        s.attention = null
        s.body.held = false
        s.attempts = 0
        s.feedback = null
        expand(s, false, this.emit)
        s.lastTouch = 'Pressão seguida de deslocamento e soltura'
        s.wake = 'Mudança de apoio'
        this.emit('transporte', { de: from, para: position(s.body), cancelado: !!args.cancel })
        s.legs = []
        trace(s, this.emit, true, true)
        note(s, this.emit, s.lastTouch)
      }
      s.lastLook = null
      look(s, null, this.emit)
    } else if (op === 'care') {
      const kind = args.kind
      if (!['carinho', 'cocegas', 'pilha'].includes(kind)) throw new Error('Interação inválida.')
      if (kind === 'pilha') {
        if (this.flight) throw new Error('Aguarde a decisão atual.')
        if (s.body.desligado || s.body.bateria <= 0) {
          s.body.bateria = 35
          s.body.desligado = false
          s.wake = 'Reinício com a pilha enviada pela pessoa'
          this.emit('recarga', { ganho: 35, origem: 'pessoa', texto: s.wake })
          note(s, this.emit, s.wake)
          s.lastLook = null
          look(s, null, this.emit)
          this.flush()
          return
        }
        if (s.body.inside) throw new Error('Aguarde a abertura do contêiner.')
        let spot = null
        for (const reach of [14, 17, 19]) {
          for (const key of bearings) {
            const v = direction(key)
            const cand = { x: Math.round(s.body.x + v.x * reach), y: Math.round(s.body.y + v.y * reach) }
            if (
              s.tiles[tile(cand.x, cand.y)] &&
              cabeNoSolo(s, { type: 'pilha', ...cand }) &&
              aoAlcance(s.body, { type: 'pilha', ...cand }) &&
              visible(s, s.body, cand.x, cand.y) &&
              Math.hypot(cand.x - s.body.x, cand.y - s.body.y) >= 13
            ) {
              spot = cand
              break
            }
          }
          if (spot) break
        }
        if (!spot) throw new Error('Sem espaço livre próximo para oferecer a pilha.')
        const o = object(s, 'pilha', spot.x, spot.y)
        o.gifted = true
        s.joy = clamp((s.joy ?? 0.28) + 0.14, 0, 1)
        s.learned.affect = clamp(s.learned.affect + 0.22, -1, 1)
        s.care = { kind, at: s.t, until: s.t + 4 }
        s.attention = { object: o.id, until: s.t + 4 }
        this.emit('objeto_criado', o)
        this.emit('pilha', {
          texto: 'Você enviou uma pilha ao Orbe.',
          objeto: o.id,
          alegria: round(s.joy),
        })
        note(s, this.emit, 'A pessoa ofereceu uma pilha ao alcance.')
        remember(s, 'Recebi uma pilha da pessoa.')
        if (!s.pending) interrupt(s, this.emit, 'Pilha oferecida pela pessoa')
        s.lastLook = null
        look(s, null, this.emit)
      } else if (kind === 'carinho') {
        s.learned.affect = clamp(s.learned.affect + 0.45, -1, 1)
        s.learned.alarm = clamp(s.learned.alarm - 0.4, 0, 1)
        s.joy = clamp((s.joy ?? 0.28) + 0.28, 0, 1)
        s.care = { kind: 'carinho', at: s.t, until: s.t + 5 }
        s.lastTouch = 'Carinho suave e acolhedor na superfície'
        this.emit('carinho', { texto: 'Você fez carinho suave no Orbe', alegria: round(s.joy) })
        note(s, this.emit, 'Carinho recebido da pessoa')
        remember(s, 'Recebi carinho da pessoa e me senti muito bem')
        if (!s.body.desligado && !this.flight && !s.pending) interrupt(s, this.emit, 'Carinho recebido')
      } else {
        s.learned.affect = clamp(s.learned.affect + 0.4, -1, 1)
        s.learned.alarm = clamp(s.learned.alarm - 0.25, 0, 1)
        s.joy = clamp((s.joy ?? 0.28) + 0.32, 0, 1)
        s.care = { kind: 'cocegas', at: s.t, until: s.t + 4.5 }
        s.lastTouch = 'Cócegas rápidas e divertidas nas laterais'
        this.emit('cocegas', { texto: 'Você fez cócegas divertidas no Orbe', alegria: round(s.joy) })
        note(s, this.emit, 'Cócegas recebidas da pessoa')
        remember(s, 'A pessoa fez cócegas em mim e foi muito divertido')
        if (!s.body.desligado && !this.flight && !s.pending) interrupt(s, this.emit, 'Cócegas recebidas')
      }
    } else throw new Error('Comando inválido.')
    this.flush()
  }
  halt(reason) {
    this.s.pause = true
    this.s.reason = reason
    this.emit('pausa', { motivo: reason })
    this.flush()
  }
  tick(dt) {
    const s = this.s
    if (!s) return
    if (this.worldFlight?.complete) this.finishGeneration()
    if (s.end && this.worldFlight) return
    if (
      !s.end &&
      !s.body.desligado &&
      !s.pause &&
      this.verified &&
      !this.worldFlight &&
      s.frontiers.length &&
      s.t >= this.nextGeneration
    )
      this.generate()
    if (this.flight) {
      if (!this.flight.complete || (!s.end && !s.pause && this.flight.ready > s.t)) {
        if (!s.pause && !s.end && s.t < this.flight.ready)
          advance(s, Math.min(dt, this.flight.ready - s.t), this.emit)
        return
      }
      this.applyResult()
      if (s.end && !this.worldFlight) this.end(s.end)
      return
    }
    if (s.end) return this.end(s.end)
    if (s.pause) return
    if (!s.body.desligado && s.body.bateria > 0 && !s.body.held && (s.wake || s.pending)) {
      if (!this.verified) return this.halt('Conecte sua chave do OpenRouter.')
      this.think()
      return
    }
    advance(s, dt, this.emit)
    if (s.end && !this.worldFlight) this.end(s.end)
    else if (s.t - this.lastSaved >= 2 || (s.wake && !s.body.desligado && !s.body.held)) this.flush()
  }
  generate() {
    const s = this.s
    const { model, limit, used, held } = this.archive.budget()
    // Mantém a margem de uma decisão, mesmo se a expansão ocorrer durante o trajeto.
    if (limit - used - held < 0.01) {
      this.nextGeneration = s.t + 600
      return
    }
    this.flush()
    const job = s.frontiers.shift()
    // Aproveite uma única chamada para áreas que já aguardam juntas. Não
    // adie uma expansão isolada nem misture condições climáticas diferentes.
    while (
      s.frontiers.length &&
      s.frontiers[0].weather === job.weather &&
      job.regions.length + s.frontiers[0].regions.length <= 12
    ) {
      const next = s.frontiers.shift()
      job.regions.push(...next.regions)
      job.ids.push(...next.ids)
    }
    const request = generationRequest(s, job, model)
    if (!request) {
      this.emit('expansao_vazia', { regioes: job.regions })
      this.flush()
      return
    }
    const id = this.archive.reserve(s, model, 'Expansão do mundo', 0.004, {
      endpoint: request.endpoint,
      entrada: request.body,
      regioes: job.regions,
    })
    if (!id) {
      s.frontiers.unshift(job)
      this.nextGeneration = s.t + 600
      return
    }
    this.worldFlight = this.send({ id, job, request })
  }
  finishGeneration() {
    const f = this.worldFlight
    this.worldFlight = null
    const receipt = this.receipt(f)
    try {
      applyProfiles(this.s, f.job, f.data, this.emit)
    } catch {
      // A área física continua disponível. Não repetir uma chamada já cobrada.
      this.emit('expansao_incompleta', { consulta: f.id, regioes: f.job.regions, http: f.error?.http })
    }
    this.settle(f, receipt)
  }
  think() {
    const s = this.s
    const language = Boolean(s.pending)
    const { model, today, used, held: reserved, limit, groups } = this.archive.budget()
    const [year, month, day] = today.split('-').map(Number)
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const usage = groups.filter((row) => row.model === JEV)
    const calls = usage.reduce((n, row) => n + row.calls, 0)
    const mean = usage.reduce((n, row) => n + row.cost, 0) / Math.max(1, calls)
    // O calendário sozinho subestima uma missão iniciada no fim do mês.
    // Use também o ritmo por segundo de vida, sem mexer nos sinais do corpo.
    const continuous = s.turn >= 6 && mean * s.turn * days * 86400 > limit * s.t
    const compact = continuous || (used + reserved) * days > limit * day
    const request = language ? requestLanguage(s, model) : requestDecision(s, compact)
    const cause = language ? s.pending.decision.ato : s.wake
    const held = language ? 0.004 : 0.006
    this.flush()
    const id = this.archive.reserve(s, request.body.model, cause, held, {
      endpoint: request.endpoint,
      entrada: request.body,
    })
    if (!id) return this.halt('Orçamento disponível insuficiente. Consulte os gastos em Orçamento.')
    const costTime =
      0.35 +
      (100 - s.body.bateria) / 80 +
      s.body.oxidacao / 200 +
      (language ? 1.6 : nearObjects(s).length * 0.035)
    const ref = {
      id,
      language,
      request,
      ready: round(s.t + costTime),
      messageCount: s.messages.length,
    }
    this.flight = this.send(ref)
  }
  send(ref) {
    const { request } = ref
    ref.controller = new AbortController()
    ref.promise = Promise.resolve()
      .then(() => this.provider(request, this.key, ref.controller.signal))
      .then(
        (data) => {
          ref.data = data
        },
        (error) => {
          ref.error = error
        },
      )
      .finally(() => {
        ref.complete = true
      })
    return ref
  }
  receipt(f) {
    const usage = f.data?.usage
    const cost = usage?.cost
    return {
      custoUSD:
        Number.isFinite(cost) && cost >= 0
          ? cost
          : [400, 401, 402, 403, 404, 422, 429].includes(f.error?.http)
            ? 0
            : null,
      entrada: usage?.input_tokens ?? 0,
      saida: usage?.output_tokens ?? 0,
      ...(f.error?.http ? { http: f.error.http } : {}),
      modelo: f.request.body.model,
      instantePrevisto: f.ready,
    }
  }
  applyResult() {
    const s = this.s,
      f = this.flight
    const receipt = this.receipt(f)
    this.flight = null
    try {
      if (f.error) {
        if (f.error.http === 401) this.verified = false
        throw new Error(
          f.error.http
            ? f.error.message
            : 'Não foi possível concluir a leitura. Confira a conexão antes de retomar.',
        )
      }
      if (!s.end && !s.body.desligado && (!f.language || s.pending)) {
        if (f.language) {
          const answer = expression(f.data)
          const kind = s.pending.decision.ato
          this.emit(kind, { texto: answer, consulta: f.id })
          remember(s, answer)
          if (kind === 'planejar') s.goal = answer
          if (kind === 'transmitir') confirmarRelato(s, answer, this.emit)
          s.pending = null
          s.reflectionAt = s.t + 120
          s.plan = { kind: 'observação', until: s.t + 12 }
        } else {
          const d = selectDecision(f.request, f.data?.answers)
          s.vision = d.sentido
          const context = JSON.parse(f.request.body.state[0]).agora
          s.recalled = null
          s.spontaneous = null
          if (d.reter && d.reter !== 'nenhuma') {
            const pick = context.lembrancas[Number(d.reter.slice(1))]
            if (pick && !s.anchors.some((a) => a.segundos === pick.segundos && a.texto === pick.texto)) {
              s.anchors.push(pick)
              s.anchors = s.anchors.slice(-4)
            }
          }
          if (d.ressonancia === 'evita') s.learned.alarm = Math.min(1, s.learned.alarm + 0.2)
          if (d.ressonancia === 'atrai') s.learned.affect = Math.min(1, s.learned.affect + 0.25)
          for (const voice of s.messages.slice(0, f.messageCount)) remember(s, 'Voz ouvida · ' + voice.text)
          s.messages.splice(0, f.messageCount)
          s.body.bateria = Math.max(0, s.body.bateria - 0.12)
          if (Object.hasOwn(linguagem, d.ato)) {
            s.turn++
            s.wake = ''
            s.pending = { decision: d, context }
            this.emit('decisao', { turno: s.turn, consulta: f.id, escolha: d, posicao: position(s.body) })
          } else {
            act(
              s,
              d,
              this.emit,
              (which) => {
                s.recalled = this.archive.sensory(
                  s.id,
                  which === 'inicio',
                  which === 'recuar' ? s.recallCursor : 0,
                )
                if (!s.recalled) return 'Nenhuma percepção anterior disponível.'
                s.recallCursor = s.recalled.n
                this.emit('recordacao', { registro: s.recalled.n })
                return 'Percepção recuperada de ' + s.recalled.agora.hora + ', dia ' + s.recalled.agora.dia
              },
              f.id,
            )
          }
        }
        if (s.messages.length && !s.pending) interrupt(s, this.emit, 'Voz percebida')
      }
      if (receipt.custoUSD === null) throw new Error('Uso sem custo confirmado. Valor estimado reservado.')
    } catch (error) {
      s.pause = true
      s.reason = error.message
      this.emit('pausa', { motivo: s.reason, consulta: f.id })
    }
    this.settle(f, receipt)
  }
  settle(f, receipt) {
    const s = this.s
    this.archive.finishCall(s, f.id, receipt, this.pendingEvents)
    this.pendingEvents = []
    this.lastSaved = s.t
  }
  journal(id, before, channel = true, after = 0) {
    const entries = this.archive.history(id, before, 91, channel, after)
    const older = !after && entries.length > 90
    const newer = !!after && entries.length > 90
    if (older) entries.shift()
    if (newer) entries.pop()
    return {
      before: older ? entries[0].n : 0,
      after: newer ? entries.at(-1).n : 0,
      rows: entries.flatMap((e) => {
        const d = e.dados
        if (e.tipo === 'decisao')
          return [{ n: e.n, tempo: stamp(8 * 3600 + e.segundos), tipo: e.tipo, texto: describe(d.escolha) }]
        const texto = d.texto || d.label || d.resultado || d.motivo || d.fragmento
        return texto && !['contexto', 'fim_percurso', 'fim_reflexo', 'interacao'].includes(e.tipo)
          ? [{ n: e.n, tempo: stamp(8 * 3600 + e.segundos), tipo: e.tipo, texto }]
          : []
      }),
    }
  }
  view(comPercepcoes = false) {
    const s = this.s ?? this.preview
    return {
      id: this.s?.id ?? null,
      ended: s.end,
      ready: this.verified,
      hasKey: Boolean(this.key),
      inFlight: Boolean(this.flight),
      generating: Boolean(this.worldFlight),
      sequence: this.archive.sequence,
      usageRevision: this.archive.usageRevision,
      paused: s.pause,
      reason: s.reason,
      status: s.end
        ? 'Missão encerrada'
        : !this.s
          ? EMPTY
          : s.pause
            ? 'Pausado'
            : s.body.held
              ? 'Suspenso'
              : s.body.desligado
                ? 'Sem bateria'
                : this.flight
                  ? this.flight.language
                    ? linguagem[s.pending?.decision.ato] ?? 'Refletindo'
                    : 'Percebendo'
                  : atividades[s.plan?.kind] ?? 'Despertando',
      seed: s.seed,
      body: s.body,
      inside: s.body.inside,
      recipes: s.recipes ?? [],
      joy: round(s.joy ?? 0.28),
      care: s.care && s.t <= s.care.until ? s.care : null,
      telemetria: telemetria(s),
      // O diário lê os sensores no mesmo instante que o rodapé e a posição das esteiras.
      percepcoes: comPercepcoes ? sense(s) : undefined,
      attention: foco(s),
      radio: s.radio,
      missao: s.missao,
      oxigenio: s.oxigenio,
      vento: sky(s).vento,
      clock: s.clock,
      t: s.t,
      weather: s.weather,
      exposure: exposure(sky(s), s.body),
      turn: s.turn,
      plan: s.plan,
      sceneId: s.id ?? 0,
      posicaoEm: s.route.at(-1)?.at,
      ambienteEm: s.waterAt,
      notes: s.notes,
      changed: s.serial,
      day: 1 + Math.floor(s.clock / 86400),
    }
  }
  scene() {
    const { id, items, tiles, known, seen, route, soil, moisture, wear } = this.s ?? this.preview
    return { id: id ?? 0, items, tiles, known, seen, route, soil, moisture, wear }
  }
}
