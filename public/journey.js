import { icon, text } from './panels.js'
import { kitInicial } from './receitas.js'

// Programa comum do SDK. A própria VM verifica a saída, a autonomia e o
// percurso. Uma nova ativação começa outra saída com o odômetro atual.
export const reconnaissance = `orbe 1 memory 31
# Reconhecimento depois das três análises minerais.
# O firmware mede o percurso com o odômetro do orbe.
when event == start -> set r0 0 ; set r2 0 ; wait
when integrity <= 45 -> set r0 2 ; factory
when danger -> factory
when solar < 2 -> wait
when r0 == 0 and available sair -> set r0 1 ; set r1 distance ; add r1 20 ; tool sair
when available sair -> set r0 2 ; factory
when r0 == 1 and r2 < 24 and distance < r1 -> add r2 1 ; explore 20
else -> set r0 2 ; factory`

const $ = (id) => document.getElementById(id)
const pending = (r) => ['firmware', 'objective'].includes(r.op) && ['em trânsito', 'aguardando confirmação'].includes(r.status)
const survey = (fw) => fw.source?.trim() === reconnaissance

// A decisão de exibir uma missão usa somente a imagem já apresentada e os
// recibos da estação. O fim do estoque também acontece antes do desembarque.
export function progress(s) {
  const { firmware: fw, phase, competition, locker } = s.expedition
  const count = competition?.advanced ?? 0
  const status = (symbol, title, subtitle, label = 'Ver missão', page = 'explore') =>
    ({ symbol, title, subtitle, label, page })
  if (s.ended) return status('alert', 'Missão encerrada', 'Orbe inoperante', 'Descobertas', 'findings')
  if (s.paused) return status('time', 'Missão pausada', 'Simulação local', 'Retomar', 'resume')
  if (s.link?.signal === 'Sinal interrompido') return status('radio', 'Sem sinal', 'Última imagem', 'Ver rádio', 'uplink')
  if (s.link?.signal === 'Recuperando simulação') return status('time', 'Sincronizando', 'Última imagem', 'Ver rádio', 'uplink')
  const receipt = s.link?.receipts?.findLast(pending)
  if (receipt) return status('radio', 'Em transmissão', receipt.status === 'em trânsito' ?
    'A caminho do orbe' : 'Aguardando confirmação', 'Ver rádio', 'uplink')
  if (s.pilot.evacuating || s.meteo?.critical) return status('shield', s.inside ? 'Sob proteção' : 'Buscando abrigo',
    s.meteo?.alert || 'Alerta de tempo')
  if (s.body.desligado || s.body.solar < 1.8 && s.plan?.kind === 'espera')
    return status('solar', 'Aguardando luz', 'Recarga solar')
  if (s.pilot.recovery && (s.body.integridade <= 45 || s.body.oxidacao >= 25))
    return status('wrench', 'Manutenção', s.inside ? 'No abrigo' : 'Em busca de peças', 'Ver carga', 'build')
  if (s.body.crossing) return status('home', 'Travessia da porta', 'Automática')
  const jev = s.expedition.jev
  if (fw.factory && jev?.blocked)
    return status('time', s.inside ? 'Saída bloqueada' : 'Rota bloqueada', 'Tentando novamente')
  if (fw.factory && jev?.home && s.inside)
    return status('home', 'De volta à base', 'Saída concluída', 'Novo objetivo', 'objective')
  if (fw.factory && jev?.sortie && !s.pilot.recovery) {
    const activity = s.inside ? 'Preparando a saída' : 'Em exploração'
    return { ...status('route', 'Nova saída', activity), activity }
  }
  const trip = survey(fw)
  if (s.inside && count >= 3 && phase !== 'prepare' && !s.meteo?.alert &&
      (phase === 'standby' || !trip && s.plan?.kind === 'espera')) {
    if (trip && fw.distance >= 20) return status('check', 'Reconhecimento concluído',
      Math.round(fw.distance) + ' m no total', 'Nova missão', 'sortie')
    return status('check', 'Missão concluída', '3 de 3 análises', 'Nova missão', 'sortie')
  }
  if (trip && count >= 3 && phase === 'return' && s.pilot.recovery)
    return status('home', 'Voltando à base', Math.floor(fw.distance ?? 0) + ' m percorridos')
  if (trip && count >= 3 && !s.pilot.recovery) {
    const distance = Math.min(20, Math.floor(fw.distance ?? 0))
    return status('route', 'Reconhecimento', s.inside ? 'Preparando a saída' : distance + ' de 20 m percorridos')
  }
  if (!fw.factory && s.plan?.kind === 'espera')
    return status('chip', 'Firmware v' + fw.version, 'Em espera', 'Ver programa', 'program')
  if (phase === 'prepare')
    return status('volume', 'Preparando a saída', (kitInicial.length - locker.length) + ' de ' + kitInicial.length + ' peças')
  if (s.inside) return status('home', 'No abrigo', s.status, 'A bordo', 'onboard')
  if (!competition) return status('chip', s.status, 'Missão original', 'A bordo', 'onboard')
  const action = s.plan?.kind === 'pesquisa' ? s.plan.label : s.probe ? 'Sonda no subsolo' :
    phase === 'return' ? 'Voltando à base' : phase === 'approach' ? 'Investigando sinal' :
      s.plan?.kind === 'espera' ? 'Em espera' : 'Explorando'
  return status('route', action, count + ' de 3 análises')
}

export function journey({ select, modal, transmit }) {
  const button = $('mission-action'), send = $('sortie-send')
  let current, next, sending = false
  function update(s) {
    current = s
    const active = !!s?.id && !!s.expedition && !s.waiting
    button.hidden = $('mission-state').hidden = !active
    const info = active ? progress(s) : null
    if ($('sortie').open && info?.page !== 'sortie') $('sortie').close()
    if (!info) return
    const { title, subtitle, label, page } = info
    const jev = s.expedition.jev
    const badge = $('mission-state')
    const enabled = !!jev && !s.ended
    const local = enabled && ['offline', 'unavailable', 'limit', 'firmware'].includes(jev.status)
    const prefix = !enabled ? '' : local ? 'Piloto local · ' : 'JEV · '
    const symbol = enabled ? 'chip' : info.symbol
    if (symbol !== next?.symbol) badge.replaceChildren(icon(symbol), document.createElement('span'))
    if (badge.disabled === enabled) {
      badge.disabled = !enabled
      badge.title = enabled ? 'Definir objetivo do orbe' : ''
    }
    const caption = prefix + title + ' · ' + subtitle
    const line = badge.lastChild
    if (line.textContent !== caption) line.textContent = caption
    if (label !== next?.label) button.replaceChildren(icon(page === 'uplink' ? 'radio' : 'route'), label)
    next = { ...info, symbol }
    if (page === 'sortie') {
      text('sortie-delay', 'Transmitir programa' + (s.link.seconds ? ' · ' + Math.round(s.link.seconds) + ' s' : ''))
      const fw = s.expedition.firmware
      text('sortie-program', fw.factory || survey(fw) ? '' :
        'O reconhecimento substituirá o firmware v' + fw.version + '. Você pode restaurá-lo no laboratório.')
    }
  }
  function open() {
    if (!current?.id || !next) return
    if (next.page === 'objective') $('mission-state').click()
    else if (next.page === 'sortie' || next.page === 'uplink') modal(next.page)
    else if (next.page === 'resume') $('pause').click()
    else if (next.page === 'onboard') $('status').click()
    else select(next.page)
  }
  button.onclick = open
  send.onclick = async () => {
    if (sending || !current || progress(current).page !== 'sortie') return
    sending = send.disabled = true
    const fw = current.expedition.firmware
    try {
      await transmit(survey(fw) ? { version: fw.version } : { source: reconnaissance })
    } finally {
      sending = send.disabled = false
    }
  }
  return { update, open }
}
