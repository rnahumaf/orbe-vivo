import { dist, stamp, UNIT } from './land.js'

const $ = (id) => document.getElementById(id)
const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format
const meters = (s, p) => fmt(dist(s.body, p) / UNIT) + ' m'
const icons = {
  compass: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M16 8l-2.8 5.2L8 16l2.8-5.2z',
  scan: 'M3 3h5M3 3v5M16 3h5v5M21 16v5h-5M8 21H3v-5 M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
  wrench: 'M14 6l4 4 3-3a6 6 0 0 1-8 7l-7 7a2.1 2.1 0 0 1-3-3l7-7a6 6 0 0 1 7-8z',
  book: 'M12 6v15M3 3h5q4 0 4 3 0-3 4-3h5v15h-5q-4 0-4 3 0-3-4-3H3z',
  home: 'M3 21V9l9-6 9 6v12H3ZM9 21v-8h6v8',
  code: 'M16 18l6-6-6-6M8 6l-6 6 6 6M14 4l-4 16',
  radio: 'M4 6l14 14A10 10 0 0 1 4 6Zm7 7 3-3M5 21l3-4M2 21h10M13 6a5 5 0 0 1 5 5M13 2a9 9 0 0 1 9 9',
  menu: 'M4 6h16M4 12h16M4 18h16',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3z M12 9a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
  solar: 'M13 2 3 14h9l-1 8 10-12h-9z',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6z M8 12l3 3 5-6',
  graph: 'M3 3v18h18M6 14l4-4 4 4 7-7',
  orbit: 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M3 6a11 6 33 1 0 18 12A11 6 33 1 0 3 6',
  drive: 'M3 6h6m4 0h8M9 4v4h4V4zM3 17h11m4 0h3m-7-2v4h4v-4z',
}

function text(id, value) {
  const el = $(id)
  if (el.textContent !== value) el.textContent = value
}

function link(data) {
  $('radio-button').disabled = !data
  const { seconds, signal, age, distance } = data ?? {}
  text('signal', age == null ? '' : 'Imagem de ' + Math.floor(age) + ' s atrás')
  const strength = signal === 'Conectado' ? 'Forte' : signal === 'Sinal fraco' ? 'Fraco' : 'Sem sinal'
  text('reception', !data ? 'Rádio' : age == null ? 'Aguardando' : strength + ' · ' + fmt(seconds) + ' s')
  $('radio-button').classList.toggle('degraded', !!data && signal !== 'Conectado')
  if (!data) return
  text('range-info', signal + ' · ' + fmt(distance) + ' km até a nave · ' + fmt(seconds) + ' s por trecho')
  const warning = signal === 'Sinal interrompido' ? 'A imagem está parada. As entregas aguardam o sinal.' :
    signal === 'Sinal fraco' ? 'O rádio envia menos imagens. A resposta pode demorar mais.' :
      'A idade da imagem inclui o tempo em trânsito e a espera para suavizar o movimento.'
  text('link-detail', 'A confirmação leva pelo menos ' + fmt(2 * seconds) + ' s. ' + warning)
  if (age == null) {
    const left = data.earliest ?? 0
    $('flight').style.setProperty('--traveled', 100 * (1 - Math.min(1, left / seconds)) + '%')
    text('travel', fmt(distance) + ' km até a nave · ' + fmt(seconds) + ' s por trecho')
    text('arrival', left > 0 ? 'O sinal pode chegar em ' + Math.ceil(left) + ' s.' : 'Aguardando contato com o orbe.')
  }
}

const roster = (players) => players.map((n) => 'Orbe ' + n).join(' e ')
const fields = [
  ['density', 'Densidade', 'g/cm³'], ['hardness', 'Dureza', 'Mohs'],
  ['conductivity', 'Condutividade elétrica', 'S/m'], ['thermal', 'Condutividade térmica', 'W/(m·K)'],
  ['strength', 'Resistência', 'MPa'],
]

function findings(s, select) {
  const { science, competition, metrics } = s.expedition
  const { confirmed, advanced, records, efficiency, firsts } = competition
  text('counts', 'Composições confirmadas · ' + confirmed + '   /   Análises avançadas · ' + advanced +
    '   /   Primeiros registros · ' + firsts + '\n' + competition.next)
  const rows = science.signals.map((o) => {
    const row = document.createElement('section')
    const name = document.createElement('button')
    name.textContent = (o.composition ?? 'Sinal mineral') + ' · ' + meters(s, o)
    name.onclick = () => { $('research').close(); select(o.id) }
    const details = document.createElement('p')
    const properties = fields.filter(([key]) => o[key] != null).map(([key, label, unit]) =>
      label + ' · ' + fmt(o[key]) + ' ' + unit)
    const history = o.evidence.map((item) => item.instrument + ' às ' + stamp(s.clock - s.t + item.at))
    details.textContent = [o.stage + (o.available ? '' : ' · porção já extraída'), ...properties, ...history].join('\n')
    row.append(name, details)
    return row
  })
  $('samples').replaceChildren(...rows)
  const results = records.map((r) => r.title + ' · ' + roster(r.players) + ' · ' + stamp(s.clock - s.t + r.at))
  if (efficiency) {
    results.push('Menor consumo até a primeira análise · ' + fmt(efficiency.joules) + ' J · ' + roster(efficiency.players))
    if (efficiency.mine != null) results.push('Seu consumo até a análise · ' + fmt(efficiency.mine) + ' J')
  }
  results.push('Percurso · ' + fmt(metrics.distance) + ' m   /   Energia · ' + fmt(metrics.energy) + ' J')
  text('recognition', results.join('\n'))
}

// O motor confere novamente o alvo e a ferramenta quando o rádio entrega.
function task(s, screen, signal) {
  const { science, engineering: gear, base, objective, competition } = s.expedition
  const manual = ['Comandos do orbe', 'controls']
  const order = (op, target) => s.options.find(({ code }) =>
    code === 'expedition/' + op + (target ? '/' + target.id : ''))
  const action = (item, fallback = manual) => item ? [item.title.split(' · ')[0], 'tool', item.code] : fallback
  if (!science) return ['Missão original', s.status, objective, ...manual]
  if (s.pilot.auto && s.pilot.recovery && s.inside) return ['Sob cobertura', 'Módulo de pouso', objective, ...manual]
  if (s.inside) return ['Abrigo', 'Contêiner vedado', 'Saia do módulo para voltar à bancada externa.', ...manual]
  if (s.probe) {
    const { pore, subsurface } = science
    const reading = pore ? fmt(pore.temperature) + ' °C · ' + fmt(pore.pressure) + ' hPa · ' + pore.habitat + '.' : ''
    return ['Subsolo · 1,5 m', subsurface ?? 'Sonda em operação',
      'Cabo ' + fmt(1 + 0.5 * s.probe.length) + ' de 12 m. ' + reading, ...manual]
  }
  const back = action(order('return'), ['Ver carga', 'bag'])
  if (screen === 'base') return ['Base · ' + fmt(base.distance) + ' m', gear.atBase ? 'Bancada externa' : 'Módulo de pouso',
    s.pilot.auto && s.pilot.recovery ? objective : 'Amostras na mala · ' + gear.samples + '. Acumulador · ' + fmt(gear.chargeJ) + ' de ' + gear.capacityJ + ' J.',
    ...action(order('craft'), back)]
  if (screen === 'build') {
    const probe = gear.tool
    if (probe) return ['Ferramenta instalada', 'Microssonda',
      'Leituras restantes · ' + probe.durability + ' de ' + probe.maxDurability + '. Cada análise usa ' + probe.energyJ + ' J.',
      'Ver carga e montagens', 'bag']
    return ['Oficina · ' + fmt(gear.chargeJ) + ' J', 'Microssonda',
      gear.samples ? 'Monte a ponta na base com 480 g de amostra e ' + gear.craftJ + ' J.' :
        'Leve 480 g de material confirmado à base. A dureza determina quantas leituras a ponta suporta.',
      ...action(order('craft'), gear.samples ? back : ['Ver montagens', 'bag'])]
  }
  if (screen === 'research' && signal) {
    const next = order('approach', signal) ?? order('measure', signal) ?? order('probe', signal) ?? order('collect', signal)
    const tip = next?.code.includes('/approach/') ? 'Aproxime-se a até 1,1 m para investigar o afloramento.' :
      signal.advanced ? 'Resistência de ' + fmt(signal.strength) + ' MPa. Consulte o registro das medições.' :
        signal.stage === 'suspeita' ? 'O reflexo sugere um mineral. Meça a densidade para testar essa hipótese.' :
          signal.stage === 'hipótese' ? 'Densidade de ' + fmt(signal.density) + ' g/cm³. Compare o espectro para identificar o material.' :
            gear.tool ? 'Meça a resistência e a condução térmica. A leitura gasta ' + gear.tool.energyJ + ' J.' :
              signal.available ? 'A coleta de 480 g consome ' + gear.collectJ + ' J. Leve a amostra à base para fabricar uma microssonda.' :
                'A porção removível já saiu. A rocha ainda permite uma análise com a microssonda.'
    return [signal.stage + ' · ' + meters(s, signal), signal.composition ?? 'Sinal mineral', tip,
      ...action(next, gear.samples ? back : ['Ver descobertas', 'findings'])]
  }
  const { climate, biome } = science
  const surroundings = climate ? 'Solo a ' + fmt(climate.temperature) + ' °C · ' + fmt(climate.pressure) + ' hPa' : 'Nival'
  const move = signal ? ['Investigar sinal', 'research'] : s.pilot.auto ? manual : ['Retomar piloto', 'auto']
  return [surroundings, biome === 'Sem leitura' ? 'Superfície de Nival' : biome, competition.advanced ? competition.next : objective, ...move]
}

export function mission({ command, lock, modal, lab, viewport }) {
  let state, selected, chosen, current, target
  const tabs = [...document.querySelectorAll('[data-screen]')]
  const marker = $('marker')
  for (const el of document.querySelectorAll('[data-icon]')) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const path = document.createElementNS(svg.namespaceURI, 'path')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    path.setAttribute('d', icons[el.dataset.icon])
    svg.append(path)
    el.prepend(svg)
  }
  function select(screen, id) {
    if (!state?.id) return
    if (screen === 'program') return lab.open(state)
    if (screen === 'findings') {
      if (!state.expedition.science) return $('observatory').click()
      findings(state, (key) => select('research', key))
      return modal('research')
    }
    selected = screen
    chosen = id
    update(state)
    mark($('mode').value)
  }
  function wait() {
    state = null
    for (const id of ['destinations', 'task', 'status', 'marker']) $(id).hidden = true
  }
  function update(s) {
    if (s.sceneId !== state?.sceneId || s.player !== state?.player) selected = chosen = null
    state = s
    if (!s.id || !s.expedition) return wait()
    const { phase, science, target: goal, firmware } = s.expedition
    const screen = selected ?? (phase === 'return' || phase === 'standby' ? 'base' : phase === 'craft' ? 'build' :
      phase === 'explore' || !science ? 'explore' : 'research')
    const signals = science?.signals ?? []
    const signal = signals.find((o) => o.id === (chosen ?? goal)) ?? signals[0]
    target = screen === 'base' ? s.expedition.base : signal
    if (target && !s.inside && screen !== 'build') {
      const caption = (screen === 'base' ? 'Base' : signal.composition?.split(' · ')[0] ?? 'Sinal') + ' · ' + meters(s, target)
      if (marker.firstElementChild.textContent !== caption) marker.firstElementChild.textContent = caption
    } else {
      target = null
      marker.hidden = true
    }
    for (const b of tabs) {
      const active = String(b.dataset.screen === screen)
      if (b.getAttribute('aria-pressed') !== active) b.setAttribute('aria-pressed', active)
    }
    const [phaseLabel, title, tip, label, operation, code] = task(s, screen, signal)
    current = { operation, code }
    text('phase', phaseLabel)
    text('goal', title)
    text('guidance', tip)
    const busy = s.plan?.kind === 'pesquisa' && operation === 'tool' && code.split('/')[1] === s.plan.op &&
      (!s.plan.signal || s.plan.signal === signal?.id)
    if (busy) {
      const remaining = Math.max(1, Math.ceil(s.plan.until - s.t))
      text('order', s.plan.label + ' em curso · ' + remaining + ' s')
    } else text('order', label)
    text('power', fmt(s.body.solar) + ' W')
    text('health', Math.round(s.body.integridade) + '%')
    text('heat', Math.round(s.body.temperatura) + ' °C')
    const pilot = firmware.factory ? 'Piloto de fábrica' : 'Firmware v' + firmware.version
    text('status', s.pilot.auto && !s.pilot.evacuating && !s.body.desligado && !s.paused ? pilot : s.status)
    $('destinations').hidden = $('task').hidden = $('status').hidden = false
    $('stop').disabled = $('brake').disabled
    $('order').disabled = busy || operation === 'tool' && $('tool').disabled
    text('stop', s.pilot.auto || s.plan ? 'Frear' : 'Automático')
  }
  function mark(mode) {
    const point = state && target && mode === 'global' ? viewport.project(target) : null
    marker.hidden = !point || point.x < 0.07 || point.x > 0.93 || point.y < 0.17 || point.y > 1
    if (marker.hidden) return
    marker.style.left = point.x * 100 + '%'
    marker.style.top = point.y * 100 + '%'
  }
  for (const tab of tabs) tab.onclick = () => select(tab.dataset.screen)
  $('radio-button').onclick = () => modal('uplink')
  $('status').onclick = $('steer').onclick = () => modal('controls')
  $('station-menu').onclick = (e) => {
    if (e.target.closest('button') && $('station-menu').matches(':popover-open')) $('station-menu').hidePopover()
  }
  marker.onclick = () => select(target === state.expedition.base ? 'base' : 'research', target?.id)
  $('order').onclick = () => {
    if (!state || !current) return
    const { operation, code } = current
    if (operation === 'controls') return modal('controls')
    if (operation === 'bag') return $('bag').click()
    if (operation === 'research' || operation === 'findings') return select(operation)
    lock(async () => {
      await command(operation, { code })
      selected = chosen = null
    })
  }
  $('stop').onclick = () => {
    if (state) lock(() => command(state.pilot.auto || state.plan ? 'brake' : 'auto'))
  }
  return { link, wait, update, mark }
}
