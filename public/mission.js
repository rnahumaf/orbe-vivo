import { description, dist, label, stamp, UNIT } from './land.js'

const $ = (id) => document.getElementById(id)
const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format
const meters = (s, p) => fmt(dist(s.body, p) / UNIT) + ' m'
const icons = {
  weight: 'M3 20 6 8h12l3 12ZM9 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z',
  volume: 'm12 2 9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5M12 12v10',
  back: 'm15 6-6 6 6 6',
  close: 'm6 6 12 12M18 6 6 18',
  compass: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M16 8l-2.8 5.2L8 16l2.8-5.2z',
  scan: 'M3 3h5M3 3v5M16 3h5v5M21 16v5h-5M8 21H3v-5 M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
  wrench: 'M14 6l4 4 3-3a6 6 0 0 1-8 7l-7 7a2.1 2.1 0 0 1-3-3l7-7a6 6 0 0 1 7-8z',
  book: 'M12 6v15M3 3h5q4 0 4 3 0-3 4-3h5v15h-5q-4 0-4 3 0-3-4-3H3z',
  home: 'M3 21V9l9-6 9 6v12H3ZM9 21v-8h6v8',
  code: 'M16 18l6-6-6-6M8 6l-6 6 6 6M14 4l-4 16',
  radio: 'M3 20v-2M9 20v-7M15 20V8M21 20V3',
  menu: 'M4 6h16M4 12h16M4 18h16',
  zoom: 'M17 17l5 5M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14M7 10h6m-3-3v6',
  solar: 'M13 2 3 14h9l-1 8 10-12h-9z',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6z M8 12l3 3 5-6',
  graph: 'M3 3v18h18M6 14l4-4 4 4 7-7',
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
  const ageLabel = age == null ? 'Aguardando' : 'Imagem há ' + Math.floor(age) + ' s'
  const strength = signal === 'Sinal fraco' ? 'Fraco · ' : signal === 'Sinal interrompido' ? 'Sem sinal · ' : ''
  text('reception', !data ? 'Rádio' : strength + ageLabel)
  $('radio-button').setAttribute('aria-label', 'Rádio da estação · ' + strength + ageLabel)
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
function task(s, screen, signal, item) {
  const { science, engineering: gear, base, objective, competition } = s.expedition
  const manual = ['Comandos do orbe', 'controls']
  const order = (op, target) => s.options.find(({ code }) =>
    code === 'expedition/' + op + (target ? '/' + target.id : ''))
  const action = (item, fallback = manual) => item ? [item.title.split(' · ')[0], 'tool', item.code] : fallback
  if (screen === 'inspect') {
    if (!item) return ['Última imagem', 'Fora de vista', 'O orbe já se afastou deste objeto.', ...manual]
    const take = s.options.find((o) => o.code === 'guardar/v' + item.id || o.code === 'segurar/v' + item.id)
    return ['Superfície · ' + meters(s, item), item.name ?? label[item.type] ?? 'Objeto',
      description[item.type] ?? 'Aproxime o orbe para investigar.', ...action(take)]
  }
  if (!science) return ['Missão original', s.status, objective, ...manual]
  if (s.inside) {
    const preparing = s.expedition.phase === 'prepare'
    const tip = preparing ? (s.pilot.auto ? 'O piloto prepara o minirrobô antes de sair. ' : '') +
      'Armário de partida · ' + s.expedition.locker.length + ' componentes.' :
      s.pilot.recovery || 'O orbe está protegido. Confira o depósito ou volte à superfície.'
    return ['Base · Abrigo', 'Contêiner de pouso', tip, 'Ver carga e montagens', 'bag']
  }
  if (s.probe) {
    const { pore, subsurface } = science
    const reading = pore ? fmt(pore.temperature) + ' °C · ' + fmt(pore.pressure) + ' hPa · ' + pore.habitat + '.' : ''
    return ['Subsolo · 1,5 m', subsurface ?? 'Sonda em operação',
      'Cabo ' + fmt(1 + 0.5 * s.probe.length) + ' de 12 m. ' + reading, ...manual]
  }
  const back = action(order('return'), ['Ver carga', 'bag'])
  if (screen === 'base' && item) {
    const enter = s.options.find((o) => o.code === 'entrar/v' + item.id)
    return ['Base · ' + meters(s, item), 'Contêiner', enter ? 'O orbe está perto da porta.' :
      'Aproxime o orbe da porta para entrar no abrigo.', ...action(enter, back)]
  }
  if (screen === 'base') return ['Base · ' + fmt(base.distance) + ' m', gear.atBase ? 'Bancada externa' : 'Módulo de pouso',
    s.pilot.auto && s.pilot.recovery ? objective : 'Amostras na mala · ' + gear.samples + '. Acumulador · ' + fmt(gear.chargeJ) + ' de ' + gear.capacityJ + ' J.',
    ...action(order('craft'), back)]
  if (screen === 'research' && !signal) return ['Investigação', 'Nenhum sinal ao alcance',
    'Os instrumentos procuram afloramentos durante a exploração.', ...(s.pilot.auto ? manual : ['Retomar piloto', 'auto'])]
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

export function mission({ command, lock, modal, lab }) {
  let state, scene, selected, chosen, current
  const tabs = [...document.querySelectorAll('[data-screen]')]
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
    if (screen === 'crew') return $('crew').click()
    if (screen === 'build') return $('bag').click()
    if (screen === 'findings') {
      if (!state.expedition.science) return $('observatory').click()
      findings(state, (key) => select('research', key))
      return modal('research')
    }
    selected = screen
    chosen = id
    update(state, scene)
    if (!$('task').open) modal('task')
  }
  function wait() {
    state = null
    if ($('task').open) $('task').close()
    for (const id of ['destinations', 'vitals', 'status']) $(id).hidden = true
  }
  function update(s, map) {
    if (s.sceneId !== state?.sceneId || s.player !== state?.player) {
      selected = chosen = null
      if ($('task').open) $('task').close()
    }
    state = s
    scene = map
    if (!s.id || !s.expedition) return wait()
    const { science, target, firmware, legacy } = s.expedition
    const signals = science?.signals ?? []
    const signal = signals.find((o) => o.id === (chosen ?? target)) ?? (chosen ? null : signals[0])
    const item = scene.items.find((o) => o.id === chosen)
    text('planet', legacy ? 'Orbe Vivo' : 'Nival')
    text('power', fmt(s.body.solar) + ' W')
    text('health', Math.round(s.body.integridade) + '%')
    text('heat', Math.round(s.body.temperatura) + ' °C')
    const pilot = firmware.factory ? 'Piloto de fábrica' : 'Firmware v' + firmware.version
    const automatic = s.pilot.auto && !s.pilot.evacuating && !s.body.desligado && !s.paused
    text('pilot', 'Comandos · ' + (automatic ? pilot : s.status))
    $('destinations').hidden = $('vitals').hidden = $('status').hidden = false
    if (!selected) return
    const [phaseLabel, title, tip, label, operation, code] = task(s, selected, signal, item)
    current = { operation, code }
    text('phase', phaseLabel)
    text('goal', title)
    text('guidance', tip)
    const busy = s.plan?.kind === 'pesquisa' && operation === 'tool' && code.split('/')[1] === s.plan.op &&
      (!s.plan.signal || s.plan.signal === signal?.id)
    text('order', busy ? s.plan.label + ' em curso · ' + Math.max(1, Math.ceil(s.plan.until - s.t)) + ' s' : label)
    $('stop').disabled = $('brake').disabled
    $('order').disabled = busy || operation === 'tool' && $('tool').disabled
    text('stop', s.pilot.auto || s.plan ? 'Frear' : 'Automático')
  }
  for (const tab of tabs) tab.onclick = () => select(tab.dataset.screen)
  $('radio-button').onclick = () => modal('uplink')
  $('status').onclick = $('steer').onclick = () => modal('controls')
  $('station-menu').onclick = (e) => {
    if (e.target.closest('button') && $('station-menu').matches(':popover-open')) $('station-menu').hidePopover()
  }
  $('task').onclose = () => { selected = chosen = current = null }
  $('order').onclick = () => {
    if (!state || !current) return
    const { operation, code } = current
    if (operation === 'controls') return modal('controls')
    if (operation === 'bag') return $('bag').click()
    if (operation === 'research' || operation === 'findings') return select(operation)
    $('task').close()
    lock(() => command(operation, { code }))
  }
  $('stop').onclick = () => {
    if (!state) return
    $('task').close()
    lock(() => command(state.pilot.auto || state.plan ? 'brake' : 'auto'))
  }
  return { link, wait, update, select }
}
