import { aoAlcance, clamp, dist, noise, position, radius, round, stamp, tile, UNIT, vivo } from '../public/land.js'
import { exposure, sky, terrain } from '../public/environment.js'
import { appearance } from '../public/nature.js'
import { atualizarRobo, fonteEmergencial, orientarSensores, recarregar } from './robo.js'
import { ecology, expand, landmark, look, nearObjects } from './world.js'
import { alvoVisivel, desmontar, interagir } from './acoes.js'
import { escavar, workSite } from './field.js'
import { tread } from './hydrology.js'
import { contatoOrbital } from './radio.js'
import { MANUAL } from './mind.js'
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
}
function caminho(s, d) {
  const inicio = position(s.body)
  const pontos = [inicio]
  if (d.ato === 'aproximar') {
    const o = alvoVisivel(s, d)
    if (!o) return pontos
    const distancia = dist(inicio, o)
    const tamanho = distancia - radius(o) - (d.cautela ? 16.9 : 16)
    if (tamanho > 0) {
      const fim = position({
        x: inicio.x + (o.x - inicio.x) * tamanho / distancia,
        y: inicio.y + (o.y - inicio.y) * tamanho / distancia,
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
  s.plan = null
  s.wake = causa
  s.lastTouch = causa
}
function contato(s, emit, causa, destino) {
  const plano = s.plan
  if (!plano.reflex) {
    s.learned.alarm = clamp(s.learned.alarm + 0.32, 0, 1)
    s.learned.affect = -0.35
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
  s.plan = { kind: 'observação', until: s.t + segundos, weather: s.weather, trigger: 'tempo', retry: true }
  emit('intervalo_motor', { segundos, tentativa: s.attempts })
}
function iniciarTrecho(s) {
  s.legs = [{ id: s.turn, path: [], notes: [], known: {}, seen: {}, start: s.clock, distance: s.distance }]
}
export function resumeContact(s, emit) {
  const eco = s.feedback
  if (!eco || eco.desvio || s.plan || s.pending || s.body.desligado || s.body.held || s.body.inside ||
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
    s.plan = { kind, ...d, ponto: alvo && position(alvo), until: s.t + (cavar ? 6 : 4), weather: s.weather }
    note(s, emit, 'Início da ' + kind)
    return
  }
  let resultado, segundos = 8, kind = 'observação'
  if (d.ato === 'consultar') {
    resultado = d.memoria === 'manual' ? MANUAL : recordar(d.memoria)
    segundos = 3
  } else if (d.ato === 'esperar') {
    kind = 'espera'
    segundos = { breve: 15, media: 60, longa: 180 }[d.pausa] ?? 15
    resultado = 'Motores em espera para economizar bateria.'
  } else if (d.ato === 'brincar' && !s.body.inside) {
    kind = 'brincadeira'
    segundos = 3.5
    s.care = { kind: 'brincar', gesture: d.gesto, at: s.t, until: s.t + segundos }
    s.joy = clamp(s.joy + 0.14, 0, 1)
    s.learned.affect = clamp(s.learned.affect + 0.22, -1, 1)
    resultado = d.gesto === 'pirueta' ? 'Girei nas esteiras.' : 'Pisquei os LEDs para a pessoa.'
    emit('brincadeira', { gesto: d.gesto, texto: resultado })
  } else if (d.ato === 'aproximar') resultado = 'Alvo próximo demais ou fora de vista.'
  else if (d.ato === 'explorar') resultado = 'Não percebi passagem livre.'
  else resultado = interagir(s, d, emit)
  registrarResultado(s, d, resultado, emit)
  s.plan = { kind, start: s.t, until: s.t + segundos, trigger: d.acordar, weather: s.weather }
}
export function act(s, d, emit, recordar, consulta) {
  const p = s.body
  if (p.desligado || p.held || s.end) return
  s.turn++
  s.wake = ''
  s.lastAction = { ...d }
  emit('decisao', { turno: s.turn, consulta, escolha: d, posicao: position(p) })
  const o = alvoVisivel(s, d)
  if (o && d.hipotese) s.concepts[appearance(o)] = d.hipotese
  const aproximar = o && d.foraDeAlcance === 'ir' && !aoAlcance(p, o)
  if (!p.inside && (aproximar || ['andar', 'explorar', 'aproximar'].includes(d.ato))) {
    const pontos = caminho(s, aproximar ? { ...d, ato: 'aproximar' } : d)
    if (pontos.length > 1) {
      iniciarTrecho(s)
      s.plan = {
        kind: 'deslocamento', points: pontos, cursor: 1,
        speed: { calma: 2, normal: 4, rapida: 7 }[d.marcha] || 4,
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
  if (!plano.interaction || plano.reflex || s.messages.length || s.end || s.body.bateria <= 0) return
  const d = s.lastAction, it = alvoVisivel(s, d)
  if (!it || it.id !== plano.interaction.id || it.type !== plano.interaction.type || !aoAlcance(s.body, it))
    return note(s, emit, 'O alvo mudou ou saiu do alcance')
  s.wake = ''
  executar(s, d, emit)
}
function deslocar(s, dt, emit, carga, ceu) {
  const p = s.body, plano = s.plan, pt = plano.points[plano.cursor]
  const fator = ({ areia: 0.78, crosta: 0.98, cascalho: 0.74, trilha: 1.12, terra: 0.8 }[plano.terreno] ?? 1) *
    (p.z > 0 ? 0.55 : 1) * (1 - ceu.vento * 0.004) * (0.85 + p.skill * 0.15) * carga.speedMult *
    (p.bateria < 10 ? 0.55 : 1) * (1 - 0.25 * s.learned.alarm)
  const fracao = Math.min(1, dt * plano.speed * fator / dist(pt, p))
  const proximo = fracao === 1 ? pt : { x: p.x + (pt.x - p.x) * fracao, y: p.y + (pt.y - p.y) * fracao }
  const obstaculo = resistance(s, p, proximo)
  if (obstaculo) return contato(s, emit, obstaculo, pt)
  const metros = dist(proximo, p) / UNIT
  tread(s, p, proximo)
  s.distance += metros
  p.skill = clamp(p.skill + metros * 0.001, 0, 1)
  const antes = tile(p.x, p.y)
  Object.assign(p, proximo)
  if (antes !== tile(p.x, p.y)) expand(s, false, emit)
  look(s, null, emit)
  trace(s, emit)
  if (plano.found) return interrupt(s, emit, plano.found)
  const agora = terrain(s, p.x, p.y)
  if (agora !== plano.terreno) {
    note(s, emit, 'Contato com ' + agora)
    plano.terreno = agora
    if (plano.trigger === 'toque') return interrupt(s, emit, 'Mudança no tato')
  }
  if (fracao === 1) verificarChegada(s, emit)
}
function evocar(s, emit) {
  if (s.t < s.recallAt || !s.memory.length) return false
  const lista = s.anchors.length ? s.anchors : s.memory
  const item = lista[Math.floor(noise(s.turn, s.t, s.seed) * lista.length)]
  s.recallAt = s.t + 180 + Math.floor(noise(s.t, 2, s.seed) * 720)
  const parcial = noise(s.t, 3, s.seed) < 0.33
  s.spontaneous = { fragmento: parcial ? item.texto.slice(0, Math.ceil(item.texto.length * 0.6)) + '…' : item.texto }
  emit('evocacao', { original: item.segundos, texto: s.spontaneous.fragmento, parcial })
  return s.learned.alarm > 0.4 || noise(s.t, 4, s.seed) < 0.12
}
function passo(s, dt, emit, trabalhando) {
  const p = s.body, tempo = s.weather, bateria = p.bateria, integridade = p.integridade
  s.t = round(s.t + dt)
  s.clock = 8 * 3600 + s.t
  ecology(s, emit)
  const ceu = sky(s)
  const carga = atualizarRobo(s, ceu, dt, trabalhando)
  if (s.end) return
  s.learned.affect *= Math.exp(-dt / 160)
  s.learned.alarm *= Math.exp(-dt / 32)
  s.joy = clamp(0.28 + (s.joy - 0.28) * Math.exp(-dt / 420), 0, 1)
  if (s.care && s.t > s.care.until) s.care = null
  if (p.bateria <= 0 || p.desligado) {
    if (!p.desligado) {
      interrupt(s, emit, 'Bateria esgotada')
      p.desligado = true
      s.pending = null
      s.wake = ''
      note(s, emit, 'Robô desligado. Aguardando energia de emergência.')
    }
    const fonte = fonteEmergencial(s)
    if (!fonte) return
    recarregar(s, fonte, emit)
    p.desligado = false
    s.wake = 'Reinício com energia de emergência'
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
  if (p.held || !plano) return
  if (contatoOrbital(s, emit)) return interrupt(s, emit, 'Sinal da estação orbital')
  if (evocar(s, emit)) return interrupt(s, emit, 'Lembrança espontânea')
  if ((plano.trigger === 'tempo' && s.weather !== plano.weather) ||
      (tempo !== s.weather && ceu.vento >= 50 && !p.inside))
    return interrupt(s, emit, 'Mudança no clima')
  if ((bateria >= 15 && p.bateria < 15) || (plano.alert && integridade >= 25 && p.integridade < 25))
    return interrupt(s, emit, 'Alerta de manutenção')
  if (plano.kind === 'deslocamento') return deslocar(s, dt, emit, carga, ceu)
  if (s.t < plano.until) return
  if (trabalhando) {
    const resultado = plano.kind === 'escavação' ? escavar(s, plano, emit) : desmontar(s, plano, emit)
    registrarResultado(s, s.lastAction, resultado, emit)
    return interrupt(s, emit, resultado)
  }
  interrupt(s, emit, plano.retry ? 'Nova tentativa após contato' : 'Fim de ' + plano.kind)
}
export function advance(s, dt, emit) {
  if (s.end || dt <= 0) return
  if (!s.body.held && !s.body.desligado) verificarChegada(s, emit)
  const antes = s.distance
  const trabalhando = ['escavação', 'desmontagem'].includes(s.plan?.kind)
  passo(s, dt, emit, trabalhando)
  orientarSensores(s, dt, s.distance - antes, trabalhando)
}
