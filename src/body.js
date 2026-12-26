import { mechanisms } from './machines.js'
import { closeGate, passagePlan } from './interior.js'
import { aoAlcance, clamp, dist, door, position, radius, round, stamp, tile, UNIT, vivo } from '../public/land.js'
import { exposure, sky, terrain } from '../public/environment.js'
import { appearance } from '../public/nature.js'
import { atualizarRobo, orientarSensores } from './robo.js'
import { ecology, expand, landmark, look, nearObjects } from './world.js'
import { alvoVisivel, desmontar, interagir } from './acoes.js'
import { escavar, workSite } from './field.js'
import { tunnel } from './tunnels.js'
import { scanAgain } from './survey.js'
import { driveStep, settleObjects, stop, TOP } from './motion.js'
import { completeFieldwork, fieldPlan } from './fieldwork.js'
import { resistance, turnAside } from './contact.js'
import { bearings, direction, nextPassage, passage } from './navigation.js'

export function remember(s, texto) {
  s.memory.push({ segundos: s.t, texto })
  s.memory = s.memory.slice(-24)
}
function instante(s) {
  const fracao = String(Math.round(s.t * 100) % 100).padStart(2, '0')
  return {
    ...position(s.body), at: s.t, leg: s.turn,
    instant: 'D' + (1 + Math.floor(s.clock / 86400)) + ' ' + stamp(s.clock) + '.' + fracao,
  }
}
export function note(s, emit, label) {
  const evento = { ...instante(s), ordem: ++s.noteNumber, label }
  s.notes.push(evento)
  if (s.notes.length > 160) s.notes.shift()
  const trecho = s.legs.at(-1)
  if (trecho?.id === s.turn) trecho.notes.push(evento)
  emit('percepcao', evento)
}
export function trace(s, emit, forcar = false, cut = false) {
  const pt = instante(s)
  if (!forcar && s.route.length && dist(s.route.at(-1), pt) < 3) return
  pt.cut = cut
  s.route.push(pt)
  if (s.route.length > 3000) s.route.shift()
  const trecho = s.legs.at(-1)
  if (trecho?.id === s.turn) {
    trecho.path.push(pt)
    look(s, trecho, emit)
    const vista = nearObjects(s)
    if (trecho.lastView) {
      const novos = vista.filter((o) => !trecho.lastView.includes(o.id))
      if (s.plan?.trigger === 'marco' && novos.some(landmark)) s.plan.found = 'Ponto de referência à vista'
      if (s.plan?.trigger === 'vida' && novos.some(vivo)) s.plan.found = 'Sinal de vida à vista'
      if (novos.length) note(s, emit, 'À vista · ' + novos.map((o) => 'v' + o.id + ' · ' + appearance(o)).join(', '))
    }
    trecho.lastView = vista.map((o) => o.id)
  }
  emit('posicao', pt)
  return true
}
function caminho(s, d) {
  const inicio = position(s.body)
  const pontos = [inicio]
  if (d.ato === 'aproximar') {
    const o = alvoVisivel(s, d)
    if (!o) return pontos
    const destino = o.type === 'conteiner' ? door(o) : o
    const distancia = dist(inicio, destino)
    const tamanho = distancia - (o.type === 'conteiner' ? 0 : radius(o)) - (d.cautela ? 16.9 : 16)
    if (tamanho > 0) {
      const fim = position({
        x: inicio.x + (destino.x - inicio.x) * tamanho / distancia,
        y: inicio.y + (destino.y - inicio.y) * tamanho / distancia,
      })
      if (dist(inicio, fim) > 0) pontos.push(fim)
    }
  } else if (d.ato === 'explorar') pontos.push(...passage(s, direction(d.rumo), UNIT))
  else {
    const v = direction(d.direcao)
    const tamanho = UNIT * ({ curta: 1, media: 3, longa: 6 }[d.metros] || 3)
    const n = Math.ceil(tamanho / 3)
    for (let i = 1; i <= n; i++) {
      const t = i / n, a = t * Math.PI * 2
      const avanco = d.forma === 'volta' ? Math.sin(a) * tamanho / (2 * Math.PI) : tamanho * t
      const desvio = d.forma === 'volta'
        ? (1 - Math.cos(a)) * tamanho / (2 * Math.PI)
        : (d.forma === 'arcoE' ? -1 : d.forma === 'arcoD' ? 1 : 0) * Math.sin(Math.PI * t) * tamanho * 0.24
      pontos.push(position({
        x: inicio.x + v.x * avanco - v.y * desvio,
        y: inicio.y + v.y * avanco + v.x * desvio,
      }))
    }
  }
  return pontos
}

export function interrupt(s, emit, causa) {
  if (s.plan?.kind === 'deslocamento') {
    trace(s, emit, true)
    note(s, emit, causa)
    const trecho = s.legs.at(-1)
    const metros = s.distance - trecho.distance
    const { reflex } = s.plan
    s.feedback = {
      direcao: s.lastAction.rumo ?? s.lastAction.direcao,
      deslocamentoM: round(metros), contato: reflex?.cause ?? causa,
    }
    if (reflex) s.feedback.desvio = {
      direitaM: round((s.body.x - reflex.origin.x) / UNIT),
      baixoM: round((s.body.y - reflex.origin.y) / UNIT), resultado: causa,
    }
    remember(s, [s.feedback.direcao, round(metros) + ' m', causa].filter(Boolean).join(' · '))
    emit(s.plan.recovered ? 'fim_reflexo' : 'fim_percurso', {
      turno: trecho.id, motivo: causa, desvio: s.feedback.desvio, executado: trecho.path.length,
      metros, corpo: position(s.body),
    })
    if (metros >= 0.04) s.attempts = 0
  }
  stop(s.body)
  s.plan = null
  s.wake = causa
  s.lastTouch = causa
}
function contato(s, emit, causa, destino) {
  const plano = s.plan
  if (!plano.reflex) {
    s.alarm = clamp(s.alarm + 0.32, 0, 1)
  }
  trace(s, emit, true)
  const desvio = turnAside(s, destino, causa)
  emit('reflexo_motor', {
    turno: s.turn, contato: causa, posicao: position(s.body),
    tentativa: plano.reflex.turns, alvo: desvio ? position(plano.points[1]) : null,
  })
  if (desvio) return note(s, emit, causa + ' · mudança de direção por reflexo')
  const progresso = dist(s.body, plano.reflex.origin)
  interrupt(s, emit, 'Pouco espaço para manobrar')
  if (progresso >= UNIT / 2) return
  s.attempts = Math.min(6, s.attempts + 1)
  const segundos = 5 * 2 ** (s.attempts - 1)
  s.wake = ''
  s.plan = { kind: 'observação', until: round(s.t + segundos), weather: s.weather, trigger: 'tempo', retry: true }
  emit('intervalo_motor', { segundos, tentativa: s.attempts })
}
function iniciarTrecho(s) {
  s.legs = [{ id: s.turn, path: [], notes: [], known: {}, seen: {}, start: s.clock, distance: s.distance }]
}
export function resumeContact(s, emit) {
  const eco = s.feedback
  if (!eco || eco.desvio || s.plan || s.body.desligado || s.body.inside ||
      s.wake !== eco.contato || eco.deslocamentoM >= 0.04 || s.legs.at(-1)?.id !== s.turn ||
      !bearings.includes(eco.direcao)) return
  const p = s.body, v = direction(eco.direcao)
  const destino = { x: p.x + v.x * 0.5, y: p.y + v.y * 0.5 }
  const causa = resistance(s, p, destino)
  if (!causa || causa !== eco.contato) return
  s.plan = { kind: 'deslocamento', speed: 4, start: s.t, weather: s.weather, terreno: terrain(s, p.x, p.y), recovered: true }
  s.wake = ''
  iniciarTrecho(s)
  contato(s, emit, causa, destino)
}

function registrarResultado(s, d, resultado, emit) {
  s.root.revision = (s.root.revision ?? 0) + 1
  s.lastTouch = resultado
  s.attempts = 0
  remember(s, resultado)
  note(s, emit, resultado)
  s.lastLook = null
  look(s, null, emit)
  emit('interacao', { turno: s.turn, escolha: d, resultado, corpo: s.body })
}
function executar(s, d, emit, recordar) {
  if (d.foraDeAlcance === 'parar') {
    registrarResultado(s, d, 'Observei o alvo à distância.', emit)
    s.plan = { kind: 'observação', start: s.t, until: s.t + 8, weather: s.weather }
    return
  }
  const cavar = d.ato === 'cavar' || d.ato === 'vasculhar'
  if ((cavar && !s.body.inside) || d.ato === 'desmontar') {
    const kind = cavar ? 'escavação' : 'desmontagem'
    const alvo = d.alvo ? alvoVisivel(s, d) : workSite(s, d.direcao)
    s.plan = { kind, ...d, ponto: alvo && position(alvo), until: round(s.t + (cavar ? 6 : 4)), weather: s.weather }
    note(s, emit, 'Início da ' + kind)
    return
  }
  let resultado, segundos = 1.1, kind = 'observação'
  if (d.ato === 'entrar' || d.ato === 'sair') {
    const shelter = alvoVisivel(s, d) ?? (s.pilot.evacuating && s.items.find((o) => 'v' + o.id === d.alvo))
    const gate = passagePlan(s, d, shelter)
    if (gate) {
      s.plan = gate
      note(s, emit, gate.entering ? 'Entrando no abrigo' : 'Saindo do abrigo')
      return
    }
  }
  if (d.ato === 'tunel') {
    const seconds = d.id && !s.tunnels[d.id] ? (d.direcao === 'baixo' ? 18 : 6) : 1
    s.plan = { kind: 'escavação', ...d, until: round(s.t + seconds), weather: s.weather }
    note(s, emit, 'Sonda · ' + d.direcao)
    return
  }
  if (d.ato === 'examinar') {
    s.plan = { kind: 'varredura', alvo: d.alvo, until: round(s.t + 2) }
    return
  }
  if (d.ato === 'limpar') {
    s.plan = { kind: 'limpeza', until: round(s.t + 1.2) }
    return
  }
  if (d.ato === 'esperar') {
    kind = 'espera'
    segundos = { breve: 15, media: 60, longa: 180 }[d.pausa] ?? 15
    resultado = 'Motores em espera.'
  } else if (d.ato === 'aproximar') resultado = 'Alvo próximo demais ou fora de vista.'
  else if (d.ato === 'explorar') resultado = 'Não percebi passagem livre.'
  else resultado = interagir(s, d, emit)
  registrarResultado(s, d, resultado, emit)
  s.plan = { kind, start: s.t, until: round(s.t + segundos), trigger: d.acordar, weather: s.weather }
}
export function act(s, d, emit, recordar, consulta) {
  const p = s.body
  if (p.desligado || s.end) return
  stop(p)
  s.turn++
  s.wake = ''
  s.lastAction = { ...d }
  emit('decisao', { turno: s.turn, consulta, escolha: d, posicao: position(p) })
  if (d.ato === 'expedicao') {
    s.plan = fieldPlan(s, d)
    note(s, emit, s.plan.label + ' em curso')
    return
  }
  if (d.ato === 'pulso') {
    s.plan = { kind: 'pulso', left: d.left, right: d.right, start: s.t, until: round(s.t + 1),
      speed: TOP, terreno: terrain(s, p.x, p.y), weather: s.weather }
    iniciarTrecho(s)
    trace(s, emit, true)
    return
  }
  const o = alvoVisivel(s, d)
  if (o && d.hipotese) s.concepts[appearance(o)] = d.hipotese
  const aproximar = o && d.foraDeAlcance === 'ir' && !aoAlcance(p, o)
  if (!p.inside && (aproximar || ['andar', 'explorar', 'aproximar'].includes(d.ato))) {
    const pontos = caminho(s, aproximar ? { ...d, ato: 'aproximar' } : d)
    if (pontos.length > 1) {
      iniciarTrecho(s)
      s.plan = {
        kind: 'deslocamento', points: pontos, cursor: 1,
        speed: ({ calma: 18, normal: 33, rapida: TOP }[d.marcha] ?? 33) * (s.pilot.profile.velocidade / 100),
        start: s.t, weather: s.weather, terreno: terrain(s, p.x, p.y), trigger: d.acordar, alert: d.alerta,
        ...(aproximar ? { interaction: { type: o.type, id: o.id } } : {}),
        ...(d.ato === 'explorar'
          ? { explore: ({ curta: 4, media: 8, longa: 12 }[d.trecho] ?? 4) * UNIT, heading: direction(d.rumo) }
          : {}),
      }
      emit('percurso_planejado', {
        turno: s.turn, unidade: '16 px/m', pontos, velocidade: s.plan.speed, condicao: d.acordar,
        alcanceM: s.plan.explore ? s.plan.explore / UNIT : undefined,
      })
      trace(s, emit, true)
      note(s, emit, 'Início do movimento')
      return
    }
  }
  executar(s, d, emit, recordar)
}

function verificarChegada(s, emit) {
  const plano = s.plan
  if (plano?.kind !== 'deslocamento') return
  while (plano.cursor < plano.points.length && dist(plano.points[plano.cursor], s.body) === 0) plano.cursor++
  if (plano.cursor !== plano.points.length) return
  if ((plano.reflex ? plano.reflex.limit > 1 : plano.explore) && nextPassage(s, emit)) return
  const curto = plano.explore && (s.distance - s.legs.at(-1).distance) * UNIT < plano.explore - 0.05
  interrupt(s, emit, plano.reflex ? 'Fim do desvio por reflexo' : curto ? 'Sem passagem visível' : 'Destino alcançado')
  if (!plano.interaction || plano.reflex || s.end || s.body.desligado) return
  const d = s.lastAction, it = alvoVisivel(s, d)
  if (!it || it.id !== plano.interaction.id || it.type !== plano.interaction.type || !aoAlcance(s.body, it))
    return note(s, emit, 'O alvo mudou ou saiu do alcance')
  s.wake = ''
  executar(s, d, emit)
}
function deslocar(s, dt, emit, carga, ceu) {
  const p = s.body, plano = s.plan, pt = plano.points?.[plano.cursor]
  const { obstacle, crossed, expanded, arrived } = driveStep(s, dt, carga, ceu, pt)
  if (obstacle) return pt ? contato(s, emit, obstacle, pt) : interrupt(s, emit, obstacle)
  if (expanded) expand(s, false, emit)
  if (!trace(s, emit, crossed, crossed)) look(s, null, emit)
  if (crossed && pt) return interrupt(s, emit, 'Mudança de face do planeta')
  if (!pt && s.t >= plano.until) return interrupt(s, emit, 'Fim do pulso')
  if (plano.waypoint && dist(p, plano.waypoint) <= plano.waypoint.stopAt * UNIT)
    return interrupt(s, emit, 'Destino alcançado')
  if (plano.shelter) {
    const shelter = s.items.find((o) => o.id === plano.shelter)
    if (shelter && aoAlcance(p, shelter)) return interrupt(s, emit, 'Porta alcançada')
  }
  if (plano.found) return interrupt(s, emit, plano.found)
  const agora = terrain(s, p.x, p.y)
  if (agora !== plano.terreno) {
    note(s, emit, 'Contato com ' + agora)
    plano.terreno = agora
    if (plano.trigger === 'toque') return interrupt(s, emit, 'Mudança no tato')
  }
  if (arrived) verificarChegada(s, emit)
}
export function worldStep(s, dt, emit) {
  s.t = round(s.t + dt)
  s.clock = 8 * 3600 + s.t
  mechanisms(s, dt, emit)
  settleObjects(s, dt, emit)
  ecology(s, emit)
}

function passo(s, dt, emit, trabalhando, tempo) {
  const p = s.body, integridade = p.integridade
  const ceu = sky(s)
  const carga = atualizarRobo(s, ceu, dt, trabalhando)
  if (s.end) return
  s.alarm *= Math.exp(-dt / 32)
  for (const item of p.items) {
    if (item.guardarEm <= s.t) {
      delete item.pinca
      delete item.guardarEm
    }
  }
  if (p.solar < 0.25) {
    if (!p.desligado) {
      if (s.plan?.kind === 'passagem') stop(p)
      else interrupt(s, emit, 'Potência solar insuficiente')
      p.desligado = true
      note(s, emit, 'Em repouso até a volta da luz.')
    }
    return
  }
  if (p.desligado) {
    p.desligado = false
    s.wake = 'Painel solar ativo'
    note(s, emit, s.wake)
    s.lastLook = null
    look(s, null, emit)
    return
  }
  if (tempo !== s.weather) note(s, emit, s.weather)
  const luz = exposure(ceu, p)
  if (s.lastLight && luz !== s.lastLight) note(s, emit, 'Luz · ' + luz)
  s.lastLight = luz
  const plano = s.plan
  if (!plano) return
  if (plano.kind === 'passagem') {
    const { arrived, obstacle } = driveStep(s, dt, carga, ceu, plano.goal)
    if (obstacle) {
      delete p.crossing
      return interrupt(s, emit, obstacle)
    }
    if (!arrived) return
    const result = closeGate(s, emit)
    registrarResultado(s, s.lastAction, result, emit)
    return interrupt(s, emit, result)
  }
  if ((plano.trigger === 'tempo' && s.weather !== plano.weather) ||
      (tempo !== s.weather && ceu.vento >= 50 && !p.inside))
    return interrupt(s, emit, 'Mudança no clima')
  if (plano.alert && integridade >= 25 && p.integridade < 25)
    return interrupt(s, emit, 'Alerta de manutenção')
  if (plano.kind === 'limpeza' && s.t >= plano.until) {
    p.dust = 0
    note(s, emit, 'Painel e sensores limpos.')
  }
  if (plano.kind === 'deslocamento' || plano.kind === 'pulso') return deslocar(s, dt, emit, carga, ceu)
  if (plano.kind === 'pesquisa') {
    // A bancada e os instrumentos desaceleram se o painel não fornece a potência nominal.
    plano.work -= dt * Math.min(1, p.solar / p.demanda)
    if (plano.work > 1e-9) return
    const result = completeFieldwork(s, plano, emit)
    note(s, emit, result)
    return interrupt(s, emit, result)
  }
  if (s.t < plano.until) return
  if (plano.kind === 'varredura') {
    const result = scanAgain(s, plano.alvo)
    registrarResultado(s, s.lastAction, result, emit)
    return interrupt(s, emit, result)
  }
  if (trabalhando) {
    const resultado = plano.ato === 'tunel' ? tunnel(s, plano, emit) :
      plano.kind === 'escavação' ? escavar(s, plano, emit) : desmontar(s, plano, emit)
    registrarResultado(s, s.lastAction, resultado, emit)
    return interrupt(s, emit, resultado)
  }
  interrupt(s, emit, plano.retry ? 'Nova tentativa após contato' : 'Fim de ' + plano.kind)
}
export function advance(s, dt, emit, previousWeather) {
  if (s.end || dt <= 0) return
  if (dt > 0.05 && ['deslocamento', 'pulso', 'passagem'].includes(s.plan?.kind) && !previousWeather) {
    for (let left = dt; left > 0.001; left -= 0.05) advance(s, Math.min(left, 0.05), emit)
    return
  }
  const tempo = previousWeather ?? s.weather
  if (!previousWeather) worldStep(s, dt, emit)
  if (!s.body.desligado) verificarChegada(s, emit)
  const antes = s.distance
  const trabalhando = Boolean(s.body.grasp) || ['escavação', 'desmontagem', 'pesquisa'].includes(s.plan?.kind)
  passo(s, dt, emit, trabalhando, tempo)
  orientarSensores(s, dt, s.distance - antes, trabalhando)
}
