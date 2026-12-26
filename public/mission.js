import { journey, reconnaissance } from './journey.js'
import { icon, mountIcons, node, picture, pointCompass, reception, row, text } from './panels.js'
import { description, dist, label, stamp, UNIT } from './land.js'

const $ = (id) => document.getElementById(id)
const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format
const meters = (s, p) => fmt(dist(s.body, p) / UNIT) + ' m'

function link(data) {
  $('menu-radio').hidden = !data
  $('radio-button').disabled = !data
  const { seconds, signal, age, distance } = data ?? {}
  text('signal', signal ?? '')
  const status = data ? reception(data) : 'Rádio'
  text('reception', status)
  text('image-age', status)
  $('radio-button').setAttribute('aria-label', 'Rádio da estação · ' + status)
  $('radio-button').classList.toggle('degraded', !!data && signal !== 'Conectado')
  if (!data) return
  text('age', age == null ? '—' : age < 1 ? Math.round(age * 1000) + ' ms' : fmt(age) + ' s')
  $('flight-out').parentElement.hidden = $('flight-total').parentElement.hidden = !seconds
  text('flight-out', fmt(seconds) + ' s')
  text('flight-total', '≥ ' + fmt(2 * seconds) + ' s')
  text('range-info', seconds ? fmt(distance) + ' km' : 'Enlace direto')
  $('radio-state').classList.toggle('weak', signal !== 'Conectado')
  text('radio-warning', signal === 'Sinal interrompido' ? 'Imagem parada. As entregas aguardam sinal.' :
    signal === 'Sinal fraco' ? 'A resposta pode demorar mais.' : '')
  text('link-detail', seconds ? 'A idade da imagem inclui a viagem do sinal e a espera para suavizar o movimento.' :
    'A estação mostra a última imagem recebida. Sem sinal, o orbe continua sozinho.')
  if (age == null) {
    $('flight').hidden = !seconds
    if (!seconds) {
      text('travel', 'Conectando ao orbe')
      text('arrival', 'Aguardando sinal dos sensores.')
      return
    }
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
  text('counts', String(confirmed))
  $('science-check').hidden = !confirmed
  text('science-next', competition.next)
  text('signal-count', String(science.signals.length))
  text('record-count', String(records.length))
  text('science-distance', fmt(metrics.distance) + ' m')
  const rows = science.signals.map((o) => {
    const sample = node('section')
    const name = node('button')
    name.append(picture('amostra'), node('span', '', o.composition ?? 'Sinal mineral'),
      node('small', '', meters(s, o)), icon('next'))
    name.onclick = () => { $('research').close(); select(o.id) }
    sample.append(name, node('small', 'stage', o.stage + (o.available ? '' : ' · porção extraída')))
    for (const [key, label, unit] of fields) {
      if (o[key] != null) sample.append(row('scan', label, fmt(o[key]) + ' ' + unit))
    }
    if (o.evidence.length) {
      const evidence = node('details')
      evidence.append(node('summary', '', 'Medições · ' + o.evidence.length))
      for (const entry of o.evidence)
        evidence.append(row('time', entry.instrument, stamp(s.clock - s.t + entry.at)))
      sample.append(evidence)
    }
    return sample
  })
  if (!rows.length) rows.push(node('p', '', 'Nenhum sinal detectado.'))
  $('samples').replaceChildren(...rows)
  const results = records.map((r) => row('flag', r.title + ' · ' + roster(r.players), stamp(s.clock - s.t + r.at)))
  if (!results.length) results.push(node('p', '', 'Nenhum marco registrado.'))
  $('recognition').replaceChildren(...results)
  const stats = [
    row('scan', 'Análises avançadas', advanced), row('flag', 'Primeiros registros', firsts),
    row('solar', 'Energia', fmt(metrics.energy) + ' J'),
  ]
  if (efficiency) {
    stats.push(row('solar', 'Menor consumo até a análise · ' + roster(efficiency.players), fmt(efficiency.joules) + ' J'))
    if (efficiency.mine != null) stats.push(row('solar', 'Seu consumo até a análise', fmt(efficiency.mine) + ' J'))
  }
  $('science-metrics').replaceChildren(...stats)
}

const headings = { explore: 'Missão', base: 'Base', research: 'Investigar', inspect: 'Inspecionar' }

function taskVisual(s, screen, signal, item) {
  const { base, engineering: gear, science } = s.expedition
  const inBase = screen === 'base' || s.inside && screen !== 'research'
  const image = inBase ? 'base' : screen === 'research' && signal ? 'amostra' :
    screen === 'inspect' && item ? item.type : 'orbe'
  const art = $('task-art')
  if (art.dataset.type !== image) {
    art.dataset.type = image
    const symbol = ['maquina', 'ruina', 'monte', 'carcaca', 'grama', 'planta'].includes(image) ? icon('scan') : picture(image)
    art.replaceChildren(symbol)
  }
  text('task-heading', headings[screen])
  const heading = screen === 'explore' || screen === 'base' && base && !item
  $('task-bearing').hidden = !heading || !!s.inside
  if (heading && !s.inside) pointCompass('task-bearing', inBase ? base.bearing : s.telemetria.rumo)
  const facts = $('task-data')
  const metrics = []
  if (s.inside && s.expedition.phase === 'prepare') {
    metrics.push(['volume', 'Armário', String(s.expedition.locker.length)])
  } else if (screen === 'base' && gear && !s.inside && !item && !s.probe) {
    metrics.push(['volume', 'Amostras', String(gear.samples)],
      ['solar', 'Acumulador', fmt(gear.chargeJ) + ' / ' + fmt(gear.capacityJ) + ' J'])
  } else if (screen === 'research' && signal) {
    const measuring = s.plan?.kind === 'pesquisa' && s.plan.signal === signal.id && s.plan.op === 'measure'
    metrics.push(['pulse', 'Densidade', signal.density != null ? fmt(signal.density) + ' g/cm³' :
      measuring ? 'Em medição' : 'Sem leitura'])
    if (signal.density != null) metrics.push(['scan', 'Espectro',
      signal.stage === 'confirmada' ? 'Confirmado' : measuring ? 'Em medição' : 'Sem leitura'])
    if (signal.advanced) metrics.push(['layers', 'Resistência', fmt(signal.strength) + ' MPa'])
  } else if (screen === 'explore' && science?.climate && !s.inside && !s.probe) {
    metrics.push(['heat', 'Solo', fmt(science.climate.temperature) + ' °C'],
      ['layers', 'Pressão', fmt(science.climate.pressure) + ' hPa'])
  }
  const layout = metrics.map(([, label]) => label).join('/')
  if (facts.dataset.layout !== layout) {
    facts.dataset.layout = layout
    facts.replaceChildren(...metrics.map((m) => row(...m)))
  } else {
    metrics.forEach((m, i) => {
      const value = facts.children[i].lastChild
      if (value.textContent !== m[2]) value.textContent = m[2]
    })
  }
}

const links = {
  program: ['chip', 'Ver laboratório'], build: ['volume', 'Ver carga'],
  research: ['scan', 'Ver sinal'], findings: ['book', 'Ver descobertas'],
}

function task(s, screen, signal, item) {
  const { science, engineering: gear, base, objective, competition, phase, firmware } = s.expedition
  if (screen === 'inspect') {
    if (!item) return ['Última imagem', 'Fora de vista', 'O orbe já se afastou deste objeto.', 'program']
    return ['Superfície · ' + meters(s, item), item.name ?? label[item.type] ?? 'Objeto',
      description[item.type] ?? '', 'program']
  }
  if (!science) return ['Missão original', s.status, objective, 'program']
  if (screen === 'explore' && !s.probe) {
    const inside = s.inside && phase === 'prepare'
    const progress = competition.advanced + ' de 3 análises'
    const jev = s.expedition.jev
    const mission = jev?.sortie && firmware.factory ? 'O orbe volta após 40 m ou 150 s. Toque no indicador superior para definir outro objetivo.' :
      firmware.factory ? 'O orbe explora sozinho. Ele volta ao abrigo após analisar três minerais diferentes.' :
      'O firmware v' + firmware.version + ' decide o próximo passo. Acompanhe a rota no mapa.'
    if (s.pilot.evacuating) return ['Alerta', s.status, 'O orbe aguarda o fim do alerta para continuar.', 'build']
    if (firmware.source?.trim() === reconnaissance && competition.advanced >= 3) {
      const returning = phase === 'return' && s.pilot.recovery
      return [Math.floor(firmware.distance ?? 0) + ' m percorridos', returning ? 'Voltando à base' : 'Reconhecimento',
        returning ? 'O orbe procura a porta do abrigo.' : 'O orbe explora até atingir a meta de 20 m e retorna sozinho.', 'findings']
    }
    if (s.inside && !inside) return ['Abrigo', s.status, s.pilot.recovery || mission, 'program']
    if (inside) return ['Partida automática', 'Preparando o minirrobô', 'O orbe retira as peças do armário, monta o minirrobô e sai pela porta.', 'build']
    return [progress, science.biome === 'Sem leitura' ? 'Superfície de Nival' : science.biome, mission,
      signal && !signal.advanced ? 'research' : 'findings']
  }
  if (screen === 'research') {
    if (!signal) return ['Investigação', 'Nenhum sinal ao alcance', '', 'program']
    return [signal.stage + ' · ' + meters(s, signal), signal.composition ?? 'Sinal mineral', '',
      signal.advanced ? 'findings' : 'program']
  }
  if (s.inside) {
    const preparing = phase === 'prepare' && firmware.factory
    return ['Base · Abrigo', 'Contêiner de pouso', preparing ? 'O orbe prepara o minirrobô.' :
      s.pilot.recovery || 'Orbe abrigado.', 'build']
  }
  if (s.probe) {
    const { pore, subsurface } = science
    const reading = pore ? fmt(pore.temperature) + ' °C · ' + fmt(pore.pressure) + ' hPa · ' + pore.habitat : ''
    return ['Subsolo · 1,5 m', subsurface ?? 'Sonda em operação',
      'Cabo ' + fmt(1 + 0.5 * s.probe.length) + ' de 12 m. ' + reading, 'program']
  }
  if (screen === 'base' && item) return ['Base · ' + meters(s, item), 'Contêiner', '', 'build']
  if (screen === 'base') return ['Base · ' + fmt(base.distance) + ' m', gear.atBase ? 'Bancada externa' : 'Módulo de pouso',
    s.pilot.recovery || '', 'build']
  return ['Nival', s.status, objective, 'program']
}

export function mission({ modal, lab, transmit }) {
  let state, scene, selected, chosen, destination
  const tabs = [...document.querySelectorAll('[data-screen]')]
  mountIcons()
  const guide = journey({ select, modal, transmit })
  function select(screen, id) {
    if (!state?.id) return
    if (screen === 'program') {
      if ($('task').open) $('task').close()
      return lab.open(state)
    }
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
    guide.update(null)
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
    guide.update(s)
    const { science, target, legacy } = s.expedition
    const signals = science?.signals ?? []
    const signal = signals.find((o) => o.id === (chosen ?? target)) ?? (chosen ? null : signals[0])
    const item = scene.items.find((o) => o.id === chosen) ?? scene.landmarks?.find((o) => o.id === chosen)
    text('planet', legacy ? 'Orbe Vivo' : 'Nival')
    text('power', fmt(s.body.solar) + ' W')
    text('health', Math.round(s.body.integridade) + '%')
    text('heat', Math.round(s.body.temperatura) + ' °C')
    text('pilot', 'A bordo')
    $('destinations').hidden = $('vitals').hidden = $('status').hidden = false
    if (!selected) return
    const [phaseLabel, title, tip, next] = task(s, selected, signal, item)
    taskVisual(s, selected, signal, item)
    text('phase', phaseLabel)
    text('goal', title)
    text('guidance', tip)
    $('guidance').hidden = !tip
    if (destination !== next) {
      destination = next
      const [symbol, caption] = links[next]
      $('task-open').replaceChildren(icon(symbol), caption)
    }
  }
  for (const tab of tabs) tab.onclick = () => select(tab.dataset.screen)
  $('radio-button').onclick = $('menu-radio').onclick = () => modal('uplink')
  $('mission-menu').onclick = guide.open
  $('onboard-lab').onclick = () => {
    $('onboard').close()
    select('program')
  }
  $('station-menu').onclick = (e) => {
    if (e.target.closest('button') && $('station-menu').matches(':popover-open')) $('station-menu').hidePopover()
  }
  $('task').onclose = () => { selected = chosen = destination = null }
  $('task-open').onclick = () => { if (destination) select(destination) }
  return { link, wait, update, select, progress: guide.update }
}
