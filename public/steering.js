import { icon, node, picture, pointCompass, text } from './panels.js'

const $ = (id) => document.getElementById(id)
const format = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format

// O pulso dura um segundo. A tração determina o arco e a distância reais.
const moves = {
  left: [46, 61], fwd: [80, 80], right: [61, 46],
  lt: [-14, 14], backward: [-80, -80], rt: [14, -14],
}
const groups = {
  research: ['Investigar', 'amostra'],
  parts: ['Pinças e carga', 'volume'],
  assembly: ['Montar', 'wrench'],
  ground: ['Terreno', 'mount'],
  base: ['Base', 'base'],
  scout: ['Minirrobô', 'explorador'],
  service: ['Manutenção', 'shield'],
}

function category(code) {
  const [op, arg] = code.split('/')
  if (op === 'expedition') return arg === 'return' ? 'base' : arg === 'craft' ? 'assembly' : 'research'
  if (['examinar', 'vasculhar'].includes(op)) return 'research'
  if (['sair', 'entrar', 'depositar', 'retirar'].includes(op)) return 'base'
  if (['construir', 'desmontar'].includes(op)) return 'assembly'
  if (['cavar', 'preparar', 'plantar', 'regar', 'coletar', 'extrair', 'tunel'].includes(op)) return 'ground'
  if (['limpar', 'reparar'].includes(op)) return 'service'
  return op === 'lancar' ? 'scout' : 'parts'
}

// Mantenha cada botão ligado ao mesmo código durante as atualizações do rádio.
function toolsMenu(useTool) {
  const field = $('tool')
  const sections = new Map()
  let options = new Map()
  for (const [id, [label, asset]] of Object.entries(groups)) {
    const section = node('details')
    const summary = node('summary', 'panel-row')
    const count = node('b')
    const art = ['amostra', 'base', 'explorador'].includes(asset) ? picture(asset) : icon(asset)
    summary.append(art, node('span', '', label), count, icon('next'))
    section.append(summary)
    sections.set(id, { section, count })
    field.append(section)
  }
  field.onclick = (event) => {
    const button = event.target.closest('button')
    if (button && !field.disabled && options.has(button.dataset.code)) useTool(button.dataset.code)
  }
  return (actions) => {
    const next = new Map()
    const totals = new Map()
    for (const { code, title } of actions) {
      const group = category(code)
      totals.set(group, (totals.get(group) ?? 0) + 1)
      let button = options.get(code)
      if (!button) {
        button = node('button', 'tool-command')
        button.dataset.code = code
        button.append(node('span'), icon(code.startsWith('lancar/') ? 'next' : 'send'))
        sections.get(group).section.append(button)
      }
      if (button.firstChild.textContent !== title) button.firstChild.textContent = title
      next.set(code, button)
    }
    for (const [code, button] of options) if (!next.has(code)) button.remove()
    options = next
    for (const [id, { section, count }] of sections) {
      const total = totals.get(id) ?? 0
      if (count.textContent !== String(total)) count.textContent = total
      section.hidden = !total
      if (!total) section.open = false
    }
    $('tool-empty').hidden = !!actions.length
  }
}

function blocked(s) {
  if (s.ended) return 'Missão encerrada.'
  if (s.paused) return 'Missão pausada.'
  if (s.body.desligado) return 'Orbe desligado.'
  if (s.pilot.evacuating) return 'Buscando abrigo.'
  if (s.body.crossing) return 'Atravessando a porta.'
  if (s.inside) return 'Saia do contêiner em Ferramentas → Base.'
  if (s.probe) return 'Recolha a sonda em Ferramentas → Terreno.'
  return ''
}

export function steering(send, useTool) {
  const pad = $('maneuvers')
  const renderTools = toolsMenu(useTool)
  let move = 'fwd', current
  function select(tools) {
    $('tools-tab').setAttribute('aria-pressed', String(tools))
    $('pilot-tab').setAttribute('aria-pressed', String(!tools))
    $('tools').hidden = !tools
    $('steering').hidden = tools
    if (tools) renderTools(current.options)
    $('controls').querySelector('.panel-scroll').scrollTop = 0
  }
  $('pilot-tab').onclick = () => select(false)
  $('tools-tab').onclick = () => select(true)
  for (const button of pad.children) {
    button.setAttribute('aria-pressed', String(button.dataset.icon === move))
    button.onclick = () => {
      move = button.dataset.icon
      for (const part of pad.children) part.setAttribute('aria-pressed', String(part === button))
    }
  }
  $('pulse').onclick = () => {
    const [left, right] = moves[move]
    send('pulse', { left, right })
  }
  $('auto').onclick = () => send('auto')
  $('brake').onclick = () => send('brake')

  function draw() {
    const s = current
    text('unit', 'Orbe ' + String(s.player).padStart(2, '0'))
    text('velocity', format(s.telemetria.velocidade))
    pointCompass('heading', s.telemetria.rumo)
    const hint = blocked(s)
    text('pilot-hint', hint)
    $('pilot-hint').hidden = !hint
    if (!$('tools').hidden) renderTools(s.options)
  }
  function update(s) {
    current = s
    $('cmd').hidden = !s.id
    if ($('auto').getAttribute('aria-pressed') !== String(s.pilot.auto))
      $('auto').setAttribute('aria-pressed', String(s.pilot.auto))
    $('brake').disabled = $('auto').disabled = s.pilot.evacuating || !!s.body.crossing || !!s.ended
    $('tool').disabled = s.paused || s.body.desligado || $('brake').disabled
    $('pulse').disabled = $('tool').disabled || !!s.inside || !!s.probe
    if ($('controls').open && s.id) draw()
  }
  function open() {
    select(false)
    draw()
  }
  return { open, update }
}
