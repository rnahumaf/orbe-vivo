import { Generator } from './generator.js'
import { ambiguity, bounds, choices, reply } from './cognition.js'
import { outer } from './machines.js'
import { witness } from './telemetry.js'
import { encosta } from './demonstracao.js'
import { around, localSurface } from './spatial.js'
import { exterior } from './piles.js'
import { connectRegions } from './regions.js'
import { create, expand, nearObjects, look, restoreEnvironment, sense } from './world.js'
import { exposure, sky } from '../public/environment.js'
import { coordinates, distanceOnSphere, RADIUS } from '../public/planet.js'
import { advance, interrupt, resumeContact, trace, worldStep } from './body.js'
import { foco, telemetria } from './robo.js'
import { aoAlcance, buried, hands, solid, label, position, round, stamp, tile, UNIT } from '../public/land.js'
import { autopilot, commands, control, policy, tune } from './pilot.js'
import { addOrb } from './crew.js'
import { instruments, solar } from './weather.js'
import { suspension } from './motion.js'
import { advanceScouts } from './scouts.js'
import { LLMS, openRouter, openRouterKey, requestDecision, requestLanguage, requestAssessment, interpret, expression, message } from './mind.js'

const EMPTY = 'Prévia sem custo'
const MAX_MONTH = 10000
// Para desenhar os colegas basta sua pose e o que está fisicamente exposto.
// O inventário, a carga dos exploradores e os relatórios ficam com o dono.
function visibleBody(p) {
  const { x, y, z, angle, spinL, spinR, pitch, roll, bagWorn, desligado, oxidacao, integridade, dust } = p
  const items = hands(p).map(({ id, type, variant, scale, pinca, especie }) =>
    ({ id, type, variant, scale, pinca, especie }))
  return { x, y, z, angle, spinL, spinR, pitch, roll, bagWorn, desligado, oxidacao, integridade, dust,
    items, inside: Boolean(p.inside), tow: p.tow && { id: p.tow.id },
    grasp: p.grasp && { x: p.grasp.x, y: p.grasp.y, z: p.grasp.z, start: p.grasp.start } }
}

function visibleScout({ id, type, x, y, z, angle }) {
  return { id, type, x, y, z, angle }
}

const atividades = {
  deslocamento: 'Em movimento',
  passagem: 'Atravessando a porta',
  pulso: 'Pulso nas rodas',
  varredura: 'Examinando',
  limpeza: 'Limpando painel',
  escavação: 'Escavando',
  desmontagem: 'Desmontando',
  observação: 'Observando',
  espera: 'Em espera',
}
const captions = {
  explorar: 'Explorar',
  plantar: 'Plantar',
  andar: 'Deslocar-se',
  cavar: 'Cavar',
  vasculhar: 'Vasculhar pilha',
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
  segurar: 'Segurar',
  limpar: 'Limpar sensores e painel',
  aproximar: 'Aproximar-se',
  guardar: 'Guardar',
  mover: 'Mover',
  soltar: 'Soltar',
  deixar_mala: 'Deixar mala',
  pegar_mala: 'Pegar mala',
  reparar: 'Reparar',
  esperar: 'Aguardar',
  examinar: 'Examinar de novo',
  tunel: 'Escavar túnel',
  consultar: 'Consultar',
  falar: 'Falar',
  refletir: 'Refletir',
  planejar: 'Planejar',
}
function describe(d) {
  if (d.ato === 'pulso') return 'Pulso · Esquerda ' + d.left + '% · Direita ' + d.right + '%'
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
    Number.isFinite(d.rumo) ? Math.round((450 + d.rumo * 180 / Math.PI) % 360) + '°' : null,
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
  constructor(archive, provider = openRouter, key = openRouterKey(process.env), demonstration = false) {
    this.archive = archive
    this.create = demonstration ? encosta : create
    this.provider = provider
    this.preferences = archive.preferences?.() ?? {}
    this.generator = new Generator(this)
    this.key = key
    this.verified = false
    this.pendingEvents = []
    this.s = archive.current()
    this.preview = this.s || this.create(52)
    this.flight = null
    this.radios = new Map()
    this.lastSaved = 0
    if (this.s) {
      const s = this.s
      if (s.versaoMundo == null) this.emit('transicao_mundo', { estadoAnterior: s })
      const migrada = restoreEnvironment(s)
      if (archive.db) connectRegions(s, archive)
      s.pause = true
      s.reason = migrada
        ? 'Histórico preservado. A missão recomeça na superfície com um novo robô.'
        : 'Missão recuperada. Retome quando quiser.'
      this.emit('retomada', { instante: s.t })
      this.flush()
    }
  }
  emit = (type, data) => {
    if (data?.orbe == null) witness(this.s, type, data ?? {})
    else if (type === 'ensaio') witness([this.s, ...this.s.team][data.orbe - 1], type, data)
    this.pendingEvents.push({ type, at: this.s.t, data: structuredClone(data) })
  }
  flush(reason = null) {
    this.archive.save(this.s, this.pendingEvents, reason)
    this.pendingEvents = []
    this.lastSaved = this.s.t
  }
  radio(orb) {
    if (!orb || orb.player === 1) return this
    if (!this.radios.has(orb)) this.radios.set(orb, { verified: false, flight: null })
    return this.radios.get(orb)
  }
  emitter(orb) {
    return orb.player === 1 ? this.emit : (type, data) => {
      if (type !== 'ensaio') witness(orb, type, data)
      this.emit(type, { ...data, orbe: orb.player })
    }
  }
  async connect(key, orb) {
    const radio = this.radio(orb)
    const candidate = key?.trim() || radio.key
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
    radio.key = candidate
    radio.verified = true
  }
  config(limit, model, autonomous = false, generation = false) {
    if (!Number.isFinite(limit) || limit < 0.01 || limit > MAX_MONTH || !LLMS.includes(model))
      throw new Error('Confira o modelo e o orçamento.')
    if (this.busy()) throw new Error('Aguarde a consulta em curso para mudar a configuração.')
    this.preferences = { limit, model, autonomous: autonomous === true, generation: generation === true }
    this.archive.configure(this.preferences)
  }
  start() {
    if (this.s) throw new Error('Já existe uma missão em andamento.')
    const s = this.create()
    this.archive.start(s)
    if (this.archive.db) connectRegions(s, this.archive)
    this.s = s
    this.emit('regioes_iniciais', {
      oxigenioPercentual: s.oxigenio,
      regioes: Object.keys(s.tiles),
      objetos: s.items.map(exterior),
      escala: '16 pixels por metro',
    })
    trace(s, this.emit, true)
    this.emit('vida', { texto: s.wake })
    this.emit('piloto', { texto: s.pilot.auto ? 'Piloto automático ativo. Perfil de fábrica.' : 'Encosta de demonstração. Freio acionado.' })
    s.pause = false
    this.station?.start(s)
    this.flush()
    return s.id
  }
  end(reason) {
    const s = this.s
    if (this.busy())
      throw new Error('Aguarde a conclusão do planejamento.')
    if (s.plan) interrupt(s, this.emit, reason)
    s.end = reason
    s.pause = true
    s.body.end = true
    this.radios.clear()
    this.emit('fim', {
      motivo: reason, corpo: s.body, posicao: position(s.body), missao: s.missao,
    })
    try {
      this.flush(reason)
    } finally {
      if (!this.archive.current()) {
        // As últimas observações de uma missão continuam em trânsito.
        this.preview = this.station?.distanceKm ? this.create(52) : s
        this.s = null
      }
    }
  }
  require(id) {
    if (!this.s || this.s.id !== id) throw new Error('Esta missão já terminou. Atualize a tela.')
    return this.s
  }
  busy() {
    return Boolean(this.generator.job || this.flight || [...this.radios.values()].some((radio) => radio.flight))
  }
  join(identity) {
    if (!this.s) throw new Error('Não há missão ativa.')
    const orb = addOrb(this.s, identity)
    const emit = this.emitter(orb)
    expand(orb, false, emit)
    suspension(orb)
    orb.body.solar = solar(orb)
    orb.body.desligado = orb.body.solar < 0.25
    look(orb, null, emit)
    trace(orb, emit, true)
    emit('sinal', { texto: 'Orbe ' + orb.player + ' entrou na equipe.' })
    this.station?.add(orb)
    this.flush()
    return orb
  }
  action(id, op, args = {}, member) {
    const root = this.require(id), s = member ?? root
    if (s !== root && !root.team.includes(s)) throw new Error('Orbe inválido.')
    const emit = this.emitter(s)
    if (s !== root && ['pause', 'resume', 'reset'].includes(op)) throw new Error('Apenas o anfitrião controla o mundo.')
    if (op === 'pause') {
      s.pause = true
      this.emit('pausa', { motivo: 'usuário' })
    } else if (op === 'resume') {
      s.pause = false
      s.reason = ''
      this.emit('continuacao', {})
      resumeContact(s, emit)
    } else if (op === 'voice') {
      const radio = this.radio(s)
      const text = message(args.text)
      if (!radio.verified) throw new Error(this.archive.continuous
        ? 'Esta estação opera sem modelo de linguagem. O piloto continua ativo.'
        : 'Sem modelo conectado. Conecte uma chave em Orçamento. O piloto continua ativo.')
      if (radio.flight) throw new Error('Já há um plano em curso.')
      if (s.body.desligado || s.end) throw new Error('O orbe está desligado.')
      if (args.text.includes(radio.key)) throw new Error('Não envie a chave na mensagem.')
      s.messages = [{ text, at: s.t }]
      emit('voz', { texto: text })
      const mode = args.mode === 'chat' ? 'chat' : 'plan'
      const uncertain = args.mode === 'plan' && ambiguity(s)
      const stalled = s.attempts >= 3 || s.pilot.failures >= 3 || s.body.integridade < 15
      this.plan(s, mode === 'plan' && (uncertain ? 'assessment' : stalled), null,
        { mode, operator: Boolean(args.mode), key: uncertain, range: bounds(args.range, s.t) })
    } else if (op === 'reset') {
      this.end('reinício solicitado')
      return this.start()
    } else {
      control(s, op, args, emit)
      if (op !== 'auto') s.strategy = []
    }
    this.flush()
  }
  halt(reason) {
    this.s.pause = true
    this.s.reason = reason
    this.emit('pausa', { motivo: reason })
    this.flush()
  }
  tick(dt) {
    const root = this.s
    if (!root) return
    const crew = [root, ...root.team]
    for (const orb of crew) if (this.radio(orb).flight?.complete) this.applyResult(orb)
    if (!this.archive.continuous && crew.every((o) => o.end)) {
      if (!this.busy()) this.end(root.end)
      return
    }
    if (root.pause) return
    this.generator.anticipate(root)
    for (let left = dt; left > 0.001; left -= 0.05) {
      const h = Math.min(0.05, left)
      const before = root.weather
      worldStep(root, h, this.emit)
      for (const orb of crew) {
        const emit = this.emitter(orb)
        this.station?.receive(orb)
        advanceScouts(orb, h, emit)
        if (orb.end) continue
        autopilot(orb, emit)
        if (this.preferences.autonomous && this.radio(orb).verified && !this.radio(orb).flight &&
            !orb.body.desligado && !orb.pilot.evacuating && root.t >= (orb.thinkAt ?? 0)) {
          orb.thinkAt = root.t + 10
          const key = ambiguity(orb)
          const event = orb.episodes?.at(-1)
          if (key || event && event.at > (orb.sharedAt ?? -1)) {
            orb.sharedAt = root.t
            orb.thinkAt = root.t + 300
            this.plan(orb, key && 'assessment', null, { mode: 'chat', key, spontaneous: true })
          }
        }
        advance(orb, h, emit, before)
        if (orb.end) orb.body.end = true
      }
      if (this.station) for (const orb of crew) this.station.capture(orb)
    }
    if (!this.archive.continuous && crew.every((o) => o.end) && !this.busy()) this.end(root.end)
    else if (root.t - this.lastSaved >= 2) this.flush()
  }
  plan(s, decision, suggestion, options) {
    const radio = this.radio(s)
    options.actions = options.mode === 'plan' ? choices(s) : []
    const request = decision === 'assessment' ? requestAssessment(s) : decision ? requestDecision(s, true) :
      requestLanguage(s, this.preferences.model, policy, suggestion, options)
    if (decision === 'assessment') options.asked = true
    this.flush()
    const cost = decision ? 0.006 : 0.004
    const cause = decision === 'assessment' ? 'Interpretação visual' : decision ? 'Impasse' :
      options.mode === 'chat' ? 'Conversa' : 'Planejamento'
    const id = this.archive.reserve(this.s, request.body.model, cause, cost,
      { endpoint: request.endpoint, entrada: request.body, orbe: s.player })
    if (!id) {
      s.messages = []
      this.emitter(s)('aviso', { texto: 'Orçamento insuficiente para consultar o modelo. Piloto local disponível.' })
      this.flush()
      return
    }
    const ref = { request, decision, mode: options.mode, options, ready: s.t, controller: new AbortController() }
    ref.promise = Promise.resolve(id)
      .then((token) => {
        ref.id = token
        if (!token) throw new Error('Orçamento insuficiente para consultar o modelo.')
        if (ref.controller.signal.aborted) throw new Error('Consulta cancelada.')
        return this.provider(request, radio.key, ref.controller.signal)
      })
      .then((data) => { ref.data = data }, (error) => { ref.error = error })
      .finally(() => { ref.complete = true })
    radio.flight = ref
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
  applyResult(s = this.s, closing = false) {
    const radio = this.radio(s), f = radio.flight
    if (!f?.complete) return
    radio.flight = null
    const receipt = this.receipt(f), emit = this.emitter(s)
    let suggestion, next = false
    try {
      if (f.error?.http === 401) radio.verified = false
      if (f.error) throw new Error(!f.id || f.error.http ? f.error.message : 'Falha de conexão com o modelo.')
      if (receipt.custoUSD === null) throw new Error('Custo não confirmado. Reserva mantida.')
      if (!s.end && !closing) {
        if (f.decision) {
          suggestion = interpret(f.request, f.data?.answers)
          if (f.request.assessment) s.assessment = { key: f.options.key, at: f.ready, estimativa: suggestion }
          next = true
        } else {
          const output = JSON.parse(expression(f.data))
          if (output.jev === true && !f.options.asked && ambiguity(s)) {
            next = 'assessment'
            f.options.asked = true
            f.options.key = ambiguity(s)
          } else if (output.observar === true && !f.options.followup) {
            f.options.followup = true
            s.lastLook = null
            look(s, null, emit)
            next = true
          } else reply(s, f, output, emit)
        }
      }
    } catch (error) {
      if (f.decision) f.options.jevIndisponivel = true
      emit('aviso', { texto: error instanceof SyntaxError ? 'Formato de plano inválido.' : error.message, consulta: f.id })
    }
    if (f.decision && f.id && f.options.operator && !f.options.spontaneous && !closing && !s.end &&
        radio.verified && receipt.custoUSD !== null && ![402, 429].includes(f.error?.http)) next = true
    if (!next) s.messages = []
    if (!f.id) return this.flush()
    this.archive.finishCall(this.s, f.id, receipt, this.pendingEvents)
    this.pendingEvents = []
    this.lastSaved = this.s.t
    if (next) this.plan(s, next === 'assessment' ? next : false, suggestion, f.options)
  }
  async disconnect() {
    await this.generator.close()
    if (!this.s) return
    for (const orb of [this.s, ...this.s.team]) {
      const flight = this.radio(orb).flight
      if (!flight) continue
      flight.controller.abort()
      await flight.promise
      this.applyResult(orb, true)
    }
  }
  journal(id, before, channel = true, after = 0, player = 1) {
    const entries = this.archive.history(id, before, 91, channel, after, player)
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
          ? [{ n: e.n, tempo: stamp(8 * 3600 + e.segundos), tipo: e.tipo, texto, foto: d.foto }]
          : []
      }),
    }
  }
  view(comPercepcoes = false, member) {
    const s = member ?? this.s ?? this.preview
    const radio = this.radio(s), meteo = instruments(s)
    const crew = [s.root, ...s.root.team]
    const status = s.end ? 'Missão encerrada' : !this.s ? EMPTY : s.pause ? 'Pausado' :
      s.body.desligado ? 'Sem luz suficiente' : s.pilot.evacuating ? (s.body.inside && !s.body.crossing ? 'Abrigado' : 'Buscando abrigo') :
      s.plan?.kind === 'deslocamento' && s.pilot.auto ? 'Piloto automático' :
      atividades[s.plan?.kind] ?? (s.pilot.auto ? 'Piloto automático' : 'Freado')
    return {
      id: this.s?.id ?? null, ended: s.end, ready: radio.verified, hasKey: Boolean(radio.key),
      inFlight: Boolean(radio.flight), sequence: this.archive.sequence, usageRevision: this.archive.usageRevision,
      paused: s.pause, reason: s.reason, status, player: s.player, pilot: s.pilot, meteo,
      options: this.s ? commands(s).map(({ code, title }) => ({ code, title })) : [],
      planet: { radiusM: RADIUS / UNIT, ...coordinates(s.body) },
      team: crew.map((o) => ({ player: o.player, ...position(o.body), distance: round(distanceOnSphere(s.body, o.body) / UNIT),
        body: visibleBody(o.body), ended: Boolean(o.end) })),
      scouts: crew.flatMap((o) => o.scouts.filter((a) => a.active).map((a) => o === s ? a : visibleScout(a))),
      beacons: s.beacons.slice(-12),
      seed: s.seed, body: s.body, inside: s.body.inside, recipes: s.recipes, telemetria: telemetria(s),
      percepcoes: comPercepcoes ? sense(s) : undefined,
      attention: foco(s), missao: s.missao, oxigenio: s.oxigenio, vento: sky(s).vento,
      clock: s.clock, t: s.t, weather: s.weather, exposure: exposure(sky(s), s.body), turn: s.turn,
      probe: s.probe, plan: s.plan, sceneId: s.id ?? 0, posicaoEm: s.route.at(-1)?.at,
      ambienteEm: s.waterAt, notes: s.notes, changed: [s.serial, s.items.length, s.items.some((o) => o.vz != null) ? s.t : 0, s.root.revision ?? 0, s.root.surfaceRevision ?? 0].join('.'), day: 1 + Math.floor(s.clock / 86400),
    }
  }
  scene(member, mode) {
    const s = member ?? this.s ?? this.preview
    const { id, known, seen, route } = s
    const surface = localSurface(s)
    const items = []
    const targets = nearObjects(s).map((o) => o.id)
    for (const o of around(s)) {
      if (buried(o) || !surface.tiles[tile(o.x, o.y)]) continue
      const seen = s.seen[o.id]
      if (o.mechanical) {
        if (seen) items.push(targets.includes(o.id) ? outer(o) : seen)
      } else if (o.type === 'monte') {
        items.push(seen?.camadas === o.camadas ? { ...seen, sand: o.sand } : exterior(o))
      } else if (o.type === 'conteiner' && !(seen && aoAlcance(s.body, o))) {
        items.push({ type: o.type, id: o.id, x: o.x, y: o.y })
      } else if (o.type === 'mala') {
        items.push({ type: o.type, id: o.id, x: o.x, y: o.y })
      } else if (solid(o) || o.tow === s.player) items.push(o)
      else if (seen && seen.x === o.x && seen.y === o.y) items.push(targets.includes(o.id) ? o : seen)
    }
    const memory = mode && ['global', 'visor'].includes(mode) ? {} : { known, seen, route }
    return { id: id ?? 0, targets, items, ...surface, ...memory }
  }
}
