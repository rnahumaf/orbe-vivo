import { aoAlcance, canCarryMore, dist, door, round, UNIT } from '../public/land.js'
import { bearing, distanceOnSphere } from '../public/planet.js'
import { act, interrupt } from './body.js'
import { observeScience, scienceView } from './science.js'
import { engineeringView, landing } from './engineering.js'
import { closeEnough } from './fieldwork.js'
import { competitionView, progressCompetition } from './competition.js'
import { decideFirmware, firmwareFault, firmwareSuccess, firmwareView } from './firmware.js'
import { survey } from './survey.js'
import { compositionCode, LIMITS, signalPosition, surveyReading } from '../public/firmware.js'
import { locker } from './launch.js'
import { advisorView, chooseBranch, rememberChoice } from './advisor.js'

const degrees = (p, q) => round((bearing(p, q) * 180 / Math.PI + 360) % 360)
const meters = (p, q) => round(distanceOnSphere(p, q) / UNIT)
const steps = {
  explore: 'Localizar sinais na planície.',
  approach: 'Chegar a até 1,1 m do afloramento.',
  measure: 'Medir a densidade e obter o espectro.',
  collect: 'Coletar 480 g do material confirmado.',
  return: 'Levar a amostra à bancada da base.',
  craft: 'Fabricar uma microssonda com a amostra.',
  probe: 'Medir a resistência e a condução térmica com a microssonda.',
}

export function expeditionStep(s, dt, emit) {
  if (s.root.exoplanet !== 1) return
  if (s.body.desligado || !s.plan || ['espera', 'observação'].includes(s.plan.kind))
    s.idleTime = (s.idleTime ?? 0) + dt
  if (s.t < (s.nextScan ?? 0)) return
  s.nextScan = round(s.t + 0.5)
  const detected = observeScience(s, emit)
  if (s.pilot.auto && s.plan?.survey && detected)
    interrupt(s, emit, 'Reflexo mineral detectado')
  if (s.t >= (s.nextProgress ?? 0)) {
    s.nextProgress = round(s.t + 1)
    progressCompetition(s, emit)
  }
}

// Um sinal lembrado pode guiar a navegação, mas não indica que a porção
// ainda existe. Somente a próxima observação local atualiza essa informação.
function objective(s, science, gear) {
  const { signals } = science
  const target = gear.tool ?
    signals.find((o) => !o.advanced && o.stage === 'confirmada') ?? signals.find((o) => !o.advanced) :
    signals.find((o) => o.available)
  const phase = gear.samples && !gear.tool ? gear.atBase ? 'craft' : 'return' :
    !target ? 'explore' : !closeEnough(s, target) ? 'approach' :
      target.stage !== 'confirmada' ? 'measure' : gear.tool ? 'probe' : 'collect'
  return { phase, target, objective: steps[phase] }
}

export function expeditionView(s) {
  const firmware = firmwareView(s)
  const competition = competitionView(s), science = scienceView(s), engineering = engineeringView(s)
  const energy = round(s.body.energiaUsadaJ ?? 0), discoveries = competition.confirmed + competition.advanced
  const metrics = {
    elapsed: round(s.t - (s.landedAt ?? 0)), distance: round(s.distance), energy,
    idle: round(s.idleTime ?? 0), discoveries, efficiency: energy ? round(discoveries * 1000 / energy) : 0,
    survival: s.end ? 0 : 100,
  }
  if (s.root.exoplanet !== 1) return { legacy: true, firmware, metrics, objective: 'Continuar a missão original.' }
  const goal = objective(s, science, engineering)
  if (s.pilot.auto && s.pilot.recovery) {
    goal.phase = s.body.inside ? 'standby' : 'return'
    goal.objective = s.pilot.recovery
    goal.target = null
  }
  if (s.launch?.preparing && s.body.inside) {
    goal.phase = 'prepare'
    goal.objective = 'Montar o controlador e o minirrobô com as peças do armário.'
  }
  const jev = advisorView(s)
  return { science, engineering, competition, firmware, metrics, ...(jev && { jev }),
    locker: locker(s).map(({ id, type }) => ({ id, type })),
    phase: goal.phase, objective: goal.objective, target: goal.target?.id,
    base: { ...landing, distance: meters(s.body, landing), bearing: degrees(s.body, landing) } }
}

function orders(s, science, gear) {
  if (s.body.inside || s.probe || s.body.crossing) return []
  const choices = []
  const add = (title, op, signal) => choices.push({
    title, code: 'expedition/' + op + (signal ? '/' + signal.id : ''),
    action: { ato: 'expedicao', op, signal: signal?.id },
  })
  if (!gear.atBase) add('Voltar à base', 'return')
  if (gear.atBase && gear.samples && !gear.tool) add('Fabricar microssonda', 'craft')
  for (const o of science.signals) {
    const suffix = ' · ' + round(dist(s.body, o) / UNIT) + ' m'
    if (!closeEnough(s, o)) add('Aproximar do sinal' + suffix, 'approach', o)
    else if (o.stage !== 'confirmada') {
      add((o.stage === 'suspeita' ? 'Medir densidade' : 'Obter espectro') + suffix, 'measure', o)
    } else {
      if (o.available) add('Coletar amostra' + suffix, 'collect', o)
      if (gear.tool && !o.advanced) add('Usar microssonda' + suffix, 'probe', o)
    }
  }
  return choices
}

export function expeditionCommands(s) {
  return s.root.exoplanet === 1 ? orders(s, scienceView(s), engineeringView(s)) : []
}

function drive(s, course, emit, destination, stopAt) {
  act(s, { ato: 'explorar', rumo: course, trecho: 'curta', marcha: 'normal', alerta: true }, emit)
  if (s.plan?.kind !== 'deslocamento') return
  if (!destination) {
    s.plan.survey = true
    return
  }
  // Reavalie o rumo a cada metro. A roda ainda valida cada passo contra
  // o relevo, o contato com outros orbes e os obstáculos do campo visual.
  s.plan.waypoint = { x: destination.x, y: destination.y, stopAt }
  s.plan.explore = Math.min(distanceOnSphere(s.body, destination) + UNIT, 64 * UNIT)
}

export function issueOrder(s, action, emit, firmware) {
  const { op, signal } = action
  if (op === 'approach' || op === 'return') {
    const point = op === 'return' ? landing : s.science?.signals.find((o) => o.id === signal)
    if (!point) throw new Error('Sinal ainda não observado.')
    return drive(s, bearing(s.body, point), emit, point, op === 'return' ? 1.15 : 0.85)
  }
  act(s, { ato: 'expedicao', op, signal, firmware }, emit)
}

function sensors(s, meteo, gear, science, target, codes) {
  const p = s.body
  const { at: surveyAt, ...reading } = surveyReading(science.survey) ?? {}
  const last = science.signals.reduce((best, o) =>
    (o.evidence.at(-1)?.at ?? -1) > (best?.evidence.at(-1)?.at ?? -1) ? o : best, null)
  // O espectro data a confirmação. Uma visita ou sondagem posterior não muda a ordem.
  const history = science.signals.filter((o) => compositionCode(o) && Number.isFinite(o.evidence[1]?.at))
    .sort((a, b) => b.evidence[1].at - a.evidence[1].at)
  const [latest, previous] = history
  const position = latest && signalPosition(latest), prior = previous && signalPosition(previous)
  return {
    time: round(s.t - (s.landedAt ?? 0)), solar: p.solar, integrity: round(p.integridade),
    dust: round(p.dust), distance: round(s.distance), danger: Boolean(meteo.alert || meteo.critical),
    atBase: gear.atBase, baseBearing: degrees(p, landing), baseDistance: meters(p, landing),
    signal: Boolean(target), stage: target?.stage ?? '',
    signalBearing: target ? degrees(p, target) : 0, signalDistance: target ? meters(p, target) : 0,
    samples: gear.samples, tool: Boolean(gear.tool), charge: gear.chargeJ, durability: gear.tool?.durability ?? 0,
    temperature: science.pore?.temperature ?? science.climate?.temperature,
    pressure: science.pore?.pressure ?? science.climate?.pressure, moisture: science.climate?.moisture,
    underground: Boolean(s.probe), cable: s.probe ? 1 + 0.5 * s.probe.length : 0,
    survey: surveyAt != null, surveyAt, ...reading,
    measured: Number.isFinite(last?.density), density: last?.density,
    hardness: last?.hardness, conductivity: last?.conductivity,
    advanced: Boolean(last?.advanced), thermal: last?.thermal, strength: last?.strength,
    discoveries: history.length, confirmed: Boolean(latest), previousConfirmed: Boolean(previous),
    composition: latest && compositionCode(latest), lastX: position?.x, lastY: position?.y, lastDensity: latest?.density,
    previousComposition: previous && compositionCode(previous),
    previousX: prior?.x, previousY: prior?.y, previousDensity: previous?.density,
    options: codes.slice(0, LIMITS.options),
  }
}

function wait(s, seconds) {
  s.plan = { kind: 'espera', start: s.t, until: round(s.t + seconds), weather: s.weather, trigger: 'tempo' }
}

// A missão inicial pede três análises de composições distintas. Voltar
// preserva a ponta e a carga. O piloto só pode retirar uma peça se a
// porta estiver ao alcance e o estoque já for visível para o orbe.
function recover(s, emit) {
  const p = s.body
  const damaged = p.integridade <= 45 || p.oxidacao >= 25
  const ready = s.root.competition?.records.filter((o) => o.kind === 'probe' && o.credited.includes(s.player)).length >= 3
  const brief = s.firmware?.version ? undefined : s.brief
  const trip = brief?.sortie
  // A espera por uma porta livre, abrigo ou energia não consome a saída.
  if (trip && trip.start == null && !p.inside && !damaged && p.solar >= 1.8) {
    trip.start = s.t
    trip.distance = s.distance
  }
  if (trip?.start != null && (s.distance - trip.distance >= 40 || s.t - trip.start >= 150)) brief.home = true
  if (!damaged && !brief?.home && (!ready || trip)) return false
  const reason = damaged ? 'Chassi em manutenção. Verifique as peças de reposição na base.' :
    brief?.home ? 'Fim da saída. Defina outro objetivo para continuar.' :
    'Três composições analisadas. Consulte as descobertas e programe a próxima saída.'
  if (s.pilot.recovery !== reason) emit('piloto', { texto: reason })
  s.pilot.recovery = reason
  if (damaged && p.items.some((o) => o.type === 'peca')) {
    act(s, { ato: 'reparar' }, emit)
    return true
  }
  const base = survey(s).detail.find((o) => o.type === 'conteiner' && aoAlcance(p, o))
  const spare = damaged && base?.estoque.find((o) => o.type === 'peca')
  if (spare && canCarryMore(p.items, spare, p.bagWorn).ok)
    act(s, { ato: 'retirar', alvo: 'v' + base.id, peca: 'v' + spare.id }, emit)
  else if (p.inside) wait(s, 15)
  else if (base) act(s, { ato: 'entrar', alvo: 'v' + base.id }, emit)
  else {
    const module = s.shelters?.find((o) => o.x === 100 && o.y === 180)
    const dest = module ? door(module) : landing
    drive(s, bearing(p, dest), emit, dest, 0.94)
  }
  return true
}

// O programa só recebe escalares, estágios medidos e os códigos permitidos.
export function flyExpedition(s, meteo, emit, commands, control) {
  const planet = s.root.exoplanet === 1
  if (!planet && !s.firmware?.version) return false
  const gear = engineeringView(s), science = scienceView(s)
  const { target, phase } = objective(s, science, gear)
  const possible = planet ? orders(s, science, gear) : []
  const current = possible.filter(({ action }) => !action.signal || action.signal === target?.id)
  let requested
  if (s.firmware?.version) {
    const codes = current.map(({ action }) => 'expedition/' + action.op)
    const bindings = new Map()
    for (const { code, action } of commands(s)) {
      if (code.startsWith('expedition/')) continue
      if (action.ato === 'lancar') {
        if (!bindings.has('lancar')) {
          bindings.set('lancar', code)
          codes.push('lancar')
        }
      } else if (action.ato !== 'tunel') codes.push(code)
      else {
        // O programa escolhe só a direção. O motor resolve a célula
        // vizinha e confere a operação outra vez antes da escavação.
        const name = 'tunel/' + action.direcao
        bindings.set(name, code)
        codes.push(name)
      }
    }
    requested = decideFirmware(s, sensors(s, meteo, gear, science, target, codes), emit)
    if (requested?.op === 'launch') requested = { ...requested, op: 'tool', code: 'lancar' }
    if (requested?.op === 'tool' && bindings.has(requested.code)) requested.code = bindings.get(requested.code)
  }
  if (!requested && s.probe) {
    act(s, { ato: 'tunel', direcao: 'cima' }, emit)
    return true
  }
  const choice = !requested && planet && !s.firmware?.version ? chooseBranch(s, phase, science) : null
  if (choice?.op === 'home') rememberChoice(s, choice, emit)
  if (!requested && planet && recover(s, emit)) return true
  if (s.pilot.recovery) delete s.pilot.recovery
  if (!requested && (!planet || s.body.inside)) return false
  const { op, degrees: angle, code } = requested ?? (choice?.op === 'explore' ? choice : null) ?? {
    op: s.body.dust >= 0.14 ? 'clean' : s.body.solar < 1.8 ? 'wait' : phase,
    degrees: s.player % 2 === 0 ? 19 : 0,
  }
  try {
    if (op === 'tool' && !code.startsWith('expedition/')) {
      try {
        control(s, 'tool', { code, program: requested.program }, emit)
      } finally {
        s.pilot.auto = true
      }
    } else if (op === 'wait') wait(s, 2)
    else if (op === 'clean') act(s, { ato: 'limpar' }, emit)
    else if (op === 'explore') {
      if (s.probe || s.body.inside || !Number.isFinite(angle)) throw new Error('Trajeto indisponível.')
      const correction = !requested && (!choice || choice.op === 'factory') && s.pilot.failures ? s.pilot.failures * 47 : 0
      drive(s, (angle + correction) * Math.PI / 180, emit)
    } else {
      const order = current.find(({ action }) => op === action.op || op === 'tool' && code === 'expedition/' + action.op)
      if (!order) throw new Error('Operação indisponível para o sinal observado.')
      issueOrder(s, order.action, emit, requested && s.firmware.version)
    }
    if (choice && s.plan) rememberChoice(s, choice, emit)
    if (requested && s.plan?.kind !== 'pesquisa') firmwareSuccess(s)
    // Algumas ferramentas mecânicas são instantâneas. Limite a cadência
    // mesmo quando a ação autorizada não deixa um plano de movimento.
    if (!s.plan) wait(s, 1)
  } catch (error) {
    if (requested) firmwareFault(s, error.message, emit)
    wait(s, 2)
  }
  return true
}
