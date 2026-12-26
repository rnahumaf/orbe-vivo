import { manipulations, operate } from './machines.js'
import { aoAlcance, canCarryMore, dist, door, hands, label, portable, UNIT, vivo } from '../public/land.js'
import { bearing } from '../public/planet.js'
import { act, interrupt, note } from './body.js'
import { avaliarExtracao } from './cultivo.js'
import { disponiveis, desmontavel } from './crafting.js'
import { draw } from './resources.js'
import { instruments } from './weather.js'
import { locaisDeTrabalho } from './field.js'
import { bearings } from './navigation.js'
import { stackOptions, supporting } from './balance.js'
import { connected, detach, fittings } from './rigging.js'
import { tunnelOptions } from './tunnels.js'
import { survey, pileReading } from './survey.js'
import { expeditionCommands, flyExpedition, issueOrder } from './expedition.js'
import { launch } from './scouts.js'
import { locker, prepareLaunch } from './launch.js'

const target = (o) => 'v' + o.id
function explore(s, course, short = false) {
  return { ato: 'explorar', rumo: course, trecho: short ? 'curta' : 'media', marcha: 'rapida', acordar: 'vida', alerta: true }
}
function emergency(s, emit, meteo) {
  const { body: p, pilot } = s
  if (s.plan?.kind === 'passagem') return true
  const risk = meteo.critical || (meteo.alert && meteo.eta <= pilot.profile.margem)
  if (!risk) {
    if (pilot.evacuating) {
      pilot.evacuating = false
      interrupt(s, emit, 'Alerta encerrado')
      if (p.inside && !p.desligado && !pilot.recovery && !s.launch?.preparing) act(s, { ato: 'sair' }, emit)
    }
    return false
  }
  if (!pilot.evacuating) {
    s.strategy = []
    delete s.probe
    if (p.tow) detach(s)
    interrupt(s, emit, meteo.alert)
    pilot.evacuating = true
    emit('alerta', { texto: meteo.alert + '. Procurando cobertura.', ...meteo })
  }
  if (p.inside || p.desligado || s.plan) return true
  // Mesmo sem visibilidade durante a rajada, a posição da porta ficou na memória.
  const candidates = [...(s.shelters ?? []), ...Object.values(s.seen).filter((o) => o.type === 'conteiner')]
    .sort((a, b) => dist(p, door(a)) - dist(p, door(b)))
  const shelter = candidates[0]
  if (shelter && aoAlcance(p, shelter)) {
    const real = s.items.find((o) => o.id === shelter.id)
    if (real) act(s, { ato: 'entrar', alvo: target(real) }, emit)
    else {
      delete s.seen[shelter.id]
      s.shelters = s.shelters?.filter((o) => o.id !== shelter.id)
    }
  } else if (shelter) {
    const way = door(shelter)
    act(s, explore(s, bearing(p, way), true), emit)
    if (s.plan?.kind === 'deslocamento') s.plan.shelter = shelter.id
  } else {
    act(s, explore(s, p.angle + 0.37, true), emit)
  }
  return true
}

function choose(s) {
  const { body: p, pilot } = s
  const profile = pilot.profile
  if (p.inside) return { ato: 'sair' }
  if (p.dust >= 0.14) return { ato: 'limpar' }
  if (p.solar < 1.8) return { ato: 'esperar', pausa: 'breve', acordar: 'tempo' }
  const have = (type) => p.items.some((o) => o.type === type)
  if ((p.integridade < 72 || p.oxidacao > 25) && have('peca')) return { ato: 'reparar' }
  const { detail: objects, rest, page } = survey(s)
  const action = (ato, o) => ({ ato, alvo: target(o), foraDeAlcance: 'ir', marcha: 'rapida' })
  const plant = objects.find(vivo)
  if (plant || have('broto')) {
    const sites = locaisDeTrabalho(s)
    if (sites.plantar.length && have('broto')) return { ato: 'plantar', direcao: sites.plantar[0] }
    if (plant && sites.plantar.length && aoAlcance(p, plant) && !have('broto') && plant.vigor > 70)
      return action('extrair', plant)
    if (have('agua') && have('substrato')) {
      if (sites.preparar.length) return { ato: 'preparar', direcao: sites.preparar[0] }
      if (sites.escavar.length) return { ato: 'cavar', direcao: sites.escavar[0] }
    }
  }
  const useful = ['platina', 'agua', 'circuito', 'fio', 'pilha', 'peca', 'chapa', 'substrato']
  const wanted = objects.find((o) => useful.includes(o.type) && !connected(o) && (!have(o.type) || ['platina', 'agua'].includes(o.type)) &&
    canCarryMore(p.items, o, p.bagWorn).ok && canCarryMore(hands(p), o, false).ok && o.id !== pilot.avoid)
  if (wanted && pilot.failures < 2) return action('guardar', wanted)
  if (rest.length && page === 1) return { ato: 'examinar' }
  const pile = objects.find((o) => o.type === 'monte' && aoAlcance(p, o) &&
    o.id !== pilot.lastPile && draw(s, 'busca', o.id, s.player) < 0.55)
  if (pile) {
    const reading = pileReading(s, pile)
    if (reading.leitura < 2) return action('examinar', pile)
    pilot.lastPile = pile.id
    if (reading.estimativa.includes('metal') || reading.estimativa.includes('fiação')) return action('vasculhar', pile)
  }
  if (pilot.course == null) pilot.course = (s.player - 1) * 2.4 + draw(s, 'rumo', s.player, 0) * Math.PI * 2
  const jitter = (draw(s, 'piloto', s.turn, s.player) * 2 - 1) * profile.dispersao
  pilot.course += jitter * Math.PI / 180
  if (pilot.failures) pilot.course += 1.7
  const report = s.scouts.find((o) => o.report?.rare && s.t - o.report.at < 90 && dist(p, o.report) > 3 * UNIT)
  if (report) pilot.course = bearing(p, report.report)
  return explore(s, pilot.course + profile.rumo * Math.PI / 180)
}

export function autopilot(s, emit) {
  if (s.end) return
  const meteo = instruments(s)
  if (emergency(s, emit, meteo) || s.body.desligado || !s.pilot.auto || s.plan) return
  if (s.body.grasp) return
  if (s.strategy?.length) {
    const code = s.strategy.shift()
    try {
      control(s, 'tool', { code }, emit)
      s.pilot.auto = true
      return
    } catch {
      s.strategy = []
      emit('aviso', { texto: 'Sequência suspensa. A situação mudou desde a observação.' })
    }
  }
  const pilot = s.pilot
  const stalled = s.attempts || s.feedback?.deslocamentoM < 0.05 || s.feedback?.desvio
  pilot.failures = stalled ? Math.min(8, pilot.failures + 1) : 0
  if (stalled && s.lastAction?.alvo) pilot.avoid = Number(s.lastAction.alvo.slice(1))
  if (!flyExpedition(s, meteo, emit, commands, control)) act(s, prepareLaunch(s) ?? choose(s), emit)
}

// O comando só pode referir-se a uma das operações que o próprio orbe
// oferece neste instante. Nunca aceite posições ou inventário do cliente.
export function commands(s) {
  const p = s.body, choices = expeditionCommands(s)
  const add = (title, ato, more = {}) => {
    const action = { ato, ...more }
    choices.push({ title, code: Object.values(action).join('/'), action })
  }
  for (const { title, ...args } of tunnelOptions(s)) add(title, 'tunel', args)
  if (s.probe) return choices
  const { detail, rest } = survey(s)
  const perto = detail.filter((o) => aoAlcance(p, o))
  if (p.inside) add('Sair do contêiner', 'sair')
  else {
    stackOptions(s, perto, add)
    fittings(s, perto.filter((o) => !o.support && !supporting(s, o)), add)
    if (rest.length) add('Ler próximos sinais da área', 'examinar')
    for (const o of detail)
      if (o.type === 'monte' && pileReading(s, o).leitura < 3)
        add('Examinar de novo · Pilha ' + target(o), 'examinar', { alvo: target(o) })
    if (p.dust) add('Limpar sensores e painel', 'limpar')
    for (const o of perto) {
      const ref = { alvo: target(o) }, nome = (o.name ?? label[o.type]) + ' · ' + ref.alvo
      if (o.mechanical) manipulations(s, o, add)
      if (connected(o)) continue
      if (portable(o)) {
        add('Segurar ' + nome, 'segurar', ref)
        if (p.bagWorn) add('Guardar ' + nome, 'guardar', ref)
        add('Empurrar ' + nome, 'mover', ref)
      }
      if (o.type === 'monte') add('Vasculhar ' + nome, 'vasculhar', ref)
      if (o.type === 'conteiner') add('Entrar em ' + nome, 'entrar', ref)
      if (o.type === 'condensador') add('Recolher água', 'coletar', ref)
      if (o.type === 'mala' && !p.bagWorn) add('Acoplar mala', 'pegar_mala', ref)
      if (vivo(o)) {
        if (!avaliarExtracao(s, o).erro) add('Extrair broto · ' + nome, 'extrair', ref)
        add('Regar ' + nome, 'regar', ref)
      }
      const base = s.root.exoplanet === 1 && o.type === 'conteiner' && (o.landing || o.x === 100 && o.y === 180)
      if (!base && desmontavel(o)) add('Desmontar ' + nome, 'desmontar', ref)
    }
  }
  const dir = bearings[Math.round(p.angle * 4 / Math.PI + 10) % 8]
  if (!p.inside) {
    if (p.bagWorn) add('Desacoplar mala', 'deixar_mala', { direcao: dir })
    const have = (type) => p.items.some((o) => o.type === type)
    const sites = locaisDeTrabalho(s)
    if (sites.escavar.includes(dir)) add('Escavar · ' + dir, 'cavar', { direcao: dir })
    if (have('agua') && have('substrato') && sites.preparar.includes(dir)) add('Preparar canteiro · ' + dir, 'preparar', { direcao: dir })
    if (have('broto') && sites.plantar.includes(dir)) add('Plantar · ' + dir, 'plantar', { direcao: dir })
  }
  for (const obra of disponiveis(p.items, p.inside))
    add('Montar ' + label[obra], 'construir', { obra, direcao: dir })
  if (p.items.some((o) => o.type === 'peca')) add('Reparar chassi', 'reparar')
  for (const o of p.items) {
    const nome = (o.name ?? label[o.type]) + ' · ' + target(o), ref = { peca: target(o) }
    if (o.pinca && p.bagWorn) add('Recolher ' + nome, 'guardar', ref)
    if (desmontavel(o)) add('Desmontar ' + nome, 'desmontar', { alvo: target(o) })
    if (!p.inside && !o.extraido) add('Soltar ' + nome, 'soltar', ref)
    if (!p.inside && o.type === 'explorador') add('Programar e lançar ' + nome, 'lancar', ref)
  }
  for (const c of perto.filter((o) => o.type === 'conteiner')) {
    for (const it of locker(s)) if (c.id === s.launch.module)
      add('Armário · Retirar ' + label[it.type], 'retirar', { alvo: target(c), peca: target(it) })
    for (const it of p.items) add('Depositar ' + label[it.type] + ' · ' + target(it), 'depositar', { alvo: target(c), peca: target(it) })
    for (const it of c.estoque) add('Retirar ' + label[it.type] + ' · ' + target(it), 'retirar', { alvo: target(c), peca: target(it) })
  }
  return choices
}

export function control(s, op, args, emit) {
  const p = s.body
  if (s.end) throw new Error('Orbe inoperante.')
  if (s.plan?.kind === 'passagem') throw new Error('Aguarde a travessia da porta.')
  if (op === 'brake' || op === 'auto') {
    if (s.pilot.evacuating && op === 'brake') throw new Error('Busca de abrigo em curso.')
    s.pilot.auto = op === 'auto'
    if (s.pilot.auto) delete s.probe
    interrupt(s, emit, s.pilot.auto ? 'Piloto automático ativo' : 'Freio acionado')
    note(s, emit, s.wake)
    return
  }
  if (s.pause || p.desligado || s.pilot.evacuating) throw new Error('Atuadores indisponíveis.')
  let action
  if (op === 'pulse') {
    if (s.probe) throw new Error('Recolha a sonda antes de mover as rodas.')
    if (p.inside || ![args.left, args.right].every((n) => Number.isInteger(n) && Math.abs(n) <= 100))
      throw new Error('Informe a potência de cada roda entre −100% e 100% na superfície.')
    action = { ato: 'pulso', left: args.left, right: args.right }
  } else if (op === 'tool') action = commands(s).find((c) => c.code === args.code)?.action
  if (!action) throw new Error('Comando inválido ou alvo fora de alcance.')
  if (action.ato === 'lancar') return launch(s, action.peca, args.program, emit)
  interrupt(s, emit, 'Comando elétrico')
  s.pilot.auto = false
  if (action.ato === 'expedicao') return issueOrder(s, action, emit)
  if (['acionar', 'lastro', 'retomar'].includes(action.ato)) {
    const part = survey(s).detail.find((o) => 'v' + o.id === action.alvo)
    return operate(s, part, action, emit)
  }
  if (op === 'tool') p.servoAt = s.t
  act(s, action, emit)
}
