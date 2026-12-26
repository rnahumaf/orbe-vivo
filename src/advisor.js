import { dist, UNIT } from '../public/land.js'
import { bearings, openings } from './navigation.js'
import { instruments } from './weather.js'
import { consult, decisionRequest } from './jev-request.js'
import { installFirmware } from './firmware.js'

// O servidor guarda o objetivo e o histórico junto do orbe. Uma consulta em
// curso e suas alternativas só valem na conexão que lhes deu origem.
const links = new WeakMap()
const cooldown = 18000
const names = { N: 'norte', NE: 'nordeste', L: 'leste', SE: 'sudeste',
  S: 'sul', SO: 'sudoeste', O: 'oeste', NO: 'noroeste' }

export function validateObjective(args) {
  if (!args || Array.isArray(args) || !Object.hasOwn(args, 'text') || typeof args.text !== 'string' ||
      args.text.length > 240 || /[\x00-\x08\x0b\x0c\x0e-\x1f]|sk-[a-z0-9_-]{10}|bearer\s+\S+/i.test(args.text))
    throw new Error('Use um objetivo de até 240 caracteres, sem credenciais.')
  const text = args.text.trim()
  if (Object.keys(args).length === 1) return { text }
  if (text && Object.keys(args).length === 2 && Object.hasOwn(args, 'activateFrom') &&
      Number.isSafeInteger(args.activateFrom) && args.activateFrom > 0)
    return { text, activateFrom: args.activateFrom }
  throw new Error('Objetivo ou versão de firmware inválida.')
}

export function setObjective(s, args, emit) {
  const { text, activateFrom } = validateObjective(args)
  // Um único pacote muda o piloto e a meta. Uma aba antiga não pode
  // desativar a versão que outro aparelho acabou de instalar.
  if (activateFrom) {
    if (s.firmware?.version !== activateFrom)
      throw new Error('O firmware mudou. Confira o piloto ativo antes de reenviar.')
    installFirmware(s, { factory: true }, emit)
    s.pilot.auto = true
    s.strategy = []
  }
  const prior = s.brief
  s.brief = { goal: text, revision: (prior?.revision ?? 0) + 1, recent: [], at: s.t,
    sent: prior?.sent, sentRevision: prior?.sentRevision }
  const advanced = s.root.competition?.records.filter((o) => o.kind === 'probe' && o.credited.includes(s.player)).length
  if (text && advanced >= 3 && !s.firmware?.version)
    s.brief.sortie = s.body.inside ? {} : { start: s.t, distance: s.distance }
  const link = links.get(s)
  if (link) {
    delete link.policy
    if (link.status === 'planned') link.status = 'ready'
    link.next = 0
  }
}

export function advisorView(s) {
  const link = links.get(s)
  if (!link && !s.brief) return
  const brief = s.brief
  const status = s.firmware?.version ? 'firmware' : !link ? 'offline' : link.status
  const blocked = s.plan?.retry || s.plan?.kind === 'observação' && ['sair', 'explorar'].includes(s.lastAction?.ato)
  return { status, goal: brief?.goal ?? '', revision: brief?.revision ?? 0, blocked: !!blocked,
    last: brief?.recent?.at(-1)?.label, home: !!brief?.home, sortie: Boolean(brief?.sortie && !brief.home) }
}

export function connectAdvisor(s, enabled) {
  links.set(s, { status: enabled ? 'ready' : 'unavailable', next: 0 })
}

export function disconnectAdvisor(s) {
  links.delete(s)
}

function eligible(s) {
  const p = s.body
  return s.root.exoplanet === 1 && !s.standby && !s.pause && !s.end && !s.firmware?.version &&
    s.pilot.auto && !s.pilot.evacuating && !s.pilot.recovery && !s.brief?.home &&
    !s.probe && !p.inside && !p.crossing && !p.desligado && p.solar >= 1.8 &&
    p.integridade > 45 && p.oxidacao < 25 && !instruments(s).alert
}

// O relógio da sala avança sem esperar a rede. A fila é limitada por sala e por orbe.
export class Advisor {
  #key
  constructor({ key, budget, fetcher, clock = Date.now }) {
    this.#key = key
    this.budget = budget
    this.fetcher = fetcher
    this.now = clock
    this.inflight = 0
    this.retry = 0
  }
  poll(s) {
    const link = links.get(s), now = this.now()
    if (!link || link.busy || now < link.next || this.inflight >= 2 || !eligible(s)) return
    if (now < this.retry) {
      link.status = 'unavailable'
      return
    }
    const delay = s.brief?.revision === s.brief?.sentRevision ? cooldown : 6000
    if (now < (s.brief?.sent ?? -Infinity) + delay) return
    const brief = s.brief ??= { goal: '', revision: 0, recent: [] }
    brief.sent = now
    brief.sentRevision = brief.revision
    link.busy = true
    link.status = 'thinking'
    link.next = now + cooldown
    this.inflight++
    return this.ask(s, link, brief, now).catch(() => {
      link.status = 'unavailable'
      this.retry = now + 60000
    }).finally(() => {
      link.busy = false
      this.inflight--
    })
  }
  async ask(s, link, brief, now) {
    const snapshot = { x: s.body.x, y: s.body.y, at: s.t, weather: s.weather, installed: s.firmware?.activatedAt }
    const reservation = this.budget.reserve(s.player, now)
    if (!reservation) {
      link.status = 'limit'
      link.next = now + 60000
      return
    }
    const reply = await consult(decisionRequest(s), this.#key, this.fetcher)
    if (!this.budget.settle(reservation, reply.cost) || !reply.plan) {
      link.status = 'unavailable'
      this.retry = now + ([401, 402, 403].includes(reply.status) ? 3600000 : 60000)
      return
    }
    link.status = 'ready'
    if (links.get(s) !== link || s.brief !== brief || !fresh(s, snapshot) || !eligible(s)) return
    link.policy = { ...snapshot, ...reply.plan }
    link.status = 'planned'
  }
}

function fresh(s, snapshot) {
  return snapshot.installed === s.firmware?.activatedAt && s.weather === snapshot.weather &&
    s.t >= snapshot.at && s.t - snapshot.at <= 24 && dist(snapshot, s.body) <= 12 * UNIT
}

// Em cada bifurcação, só se consome o ramo que realmente ocorreu.
// A navegação volta a conferir a passagem, as rodas e o alvo no mundo atual.
export function chooseBranch(s, phase, science) {
  const link = links.get(s), plan = link?.policy
  if (!plan || !fresh(s, plan) || !eligible(s) || s.body.dust >= 0.14) return
  if (plan.retorno === 'voltar' && s.brief.goal) {
    s.brief.home = true
    delete link.policy
    return { op: 'home', label: 'Voltar à base' }
  }
  if (phase !== 'explore' && phase !== 'approach') return
  if (phase === 'approach') {
    if (!plan.achado) return
    const inspect = plan.achado === 'investigar'
    delete plan.achado
    if (inspect) return { op: 'approach', label: 'Investigar o sinal' }
  }
  const slot = s.pilot.failures ? 'bloqueio' : 'rota'
  const choice = plan[slot]
  if (!choice) return
  delete plan[slot]
  const survey = science.survey
  if (choice === 'gradiente' && survey?.depth === 0 && survey.gradient > 0 &&
      s.t - survey.at <= 12 && Number.isFinite(survey.gradientBearing)) {
    const degrees = survey.gradientBearing
    if (openings(s)[bearings[(Math.round(degrees / 45) + 2) % 8]] >= 0.5)
      return { op: 'explore', degrees, label: 'Seguir o gradiente mineral' }
  }
  if (Object.hasOwn(names, choice) && openings(s)[choice] >= 0.5)
    return { op: 'explore', degrees: (bearings.indexOf(choice) - 2) * 45,
      label: (slot === 'bloqueio' ? 'Desviar para ' : 'Explorar a ') + names[choice] }
  if (choice === 'manter' && phase === 'approach') {
    const degrees = s.body.angle * 180 / Math.PI
    const heading = bearings[(Math.round(degrees / 45) + 10) % 8]
    if (openings(s)[heading] >= 0.5)
      return { op: 'explore', degrees, label: 'Prosseguir antes de investigar' }
    return
  }
  if (choice === 'manter') return { op: 'factory', label: 'Manter a rota de prospecção' }
}

export function rememberChoice(s, choice, emit) {
  const record = { at: s.t, label: choice.label }
  s.brief.recent.push(record)
  if (s.brief.recent.length > 4) s.brief.recent.shift()
  emit('piloto', { texto: 'JEV 1.16 · ' + record.label })
}
