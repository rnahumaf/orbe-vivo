import { icon, mountIcons, node, picture, pointCompass, row, text } from './panels.js'
import { description, dist, label, stamp, UNIT } from './land.js'

const $ = (id) => document.getElementById(id)
const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format
const meters = (s, p) => fmt(dist(s.body, p) / UNIT) + ' m'

function link(data) {
  $('radio-button').disabled = !data
  const { seconds, signal, age, distance } = data ?? {}
  text('signal', signal ?? '')
  const ageLabel = age == null ? 'Aguardando' : 'Imagem há ' + Math.floor(age) + ' s'
  const strength = signal === 'Sinal fraco' ? 'Fraco · ' : signal === 'Sinal interrompido' ? 'Sem sinal · ' : ''
  text('reception', !data ? 'Rádio' : strength + ageLabel)
  text('drive-age', strength + ageLabel)
  $('radio-button').setAttribute('aria-label', 'Rádio da estação · ' + strength + ageLabel)
  $('radio-button').classList.toggle('degraded', !!data && signal !== 'Conectado')
  if (!data) return
  text('age', age == null ? '—' : Math.floor(age) + ' s')
  text('flight-out', fmt(seconds) + ' s')
  text('flight-total', '≥ ' + fmt(2 * seconds) + ' s')
  text('range-info', fmt(distance) + ' km')
  $('radio-state').classList.toggle('weak', signal !== 'Conectado')
  text('radio-warning', signal === 'Sinal interrompido' ? 'Imagem parada. As entregas aguardam sinal.' :
    signal === 'Sinal fraco' ? 'A resposta pode demorar mais.' : '')
  text('link-detail', 'A idade da imagem inclui a viagem do sinal e a espera para suavizar o movimento.')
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

const headings = { explore: 'Explorar', base: 'Base', research: 'Investigar', inspect: 'Inspecionar' }

function taskVisual(s, screen, signal, item) {
  const { base, engineering: gear, science } = s.expedition
  const inBase = s.inside || screen === 'base'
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
  } else if (screen === 'explore' && science?.climate && !s.inside && !s.probe) {
    metrics.push(['heat', 'Solo', fmt(science.climate.temperature) + ' °C'],
      ['layers', 'Pressão', fmt(science.climate.pressure) + ' hPa'])
  }
  if (facts.dataset.screen !== screen || facts.childElementCount !== metrics.length) {
    facts.dataset.screen = screen
    facts.replaceChildren(...metrics.map((m) => row(...m)))
  } else {
    metrics.forEach((m, i) => {
      const value = facts.children[i].lastChild
      if (value.textContent !== m[2]) value.textContent = m[2]
    })
  }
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
    const tip = preparing ? s.pilot.auto ? 'O piloto prepara o minirrobô.' : 'Retire peças para montar o minirrobô.' :
      s.pilot.recovery || 'Orbe abrigado.'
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
    s.pilot.auto && s.pilot.recovery ? objective : '',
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
  const { biome } = science
  const move = signal ? ['Investigar sinal', 'research'] : s.pilot.auto ? manual : ['Retomar piloto', 'auto']
  return ['Superfície', biome === 'Sem leitura' ? 'Superfície de Nival' : biome, competition.advanced ? competition.next : objective, ...move]
}

export function mission({ command, lock, modal, lab }) {
  let state, scene, selected, chosen, current
  const tabs = [...document.querySelectorAll('[data-screen]')]
  mountIcons()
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
    taskVisual(s, selected, signal, item)
    text('phase', phaseLabel)
    text('goal', title)
    text('guidance', tip)
    $('guidance').hidden = !tip
    $('steer').hidden = operation === 'controls'
    const busy = s.plan?.kind === 'pesquisa' && operation === 'tool' && code.split('/')[1] === s.plan.op &&
      (!s.plan.signal || s.plan.signal === signal?.id)
    text('order', busy ? s.plan.label + ' em curso · ' + Math.max(1, Math.ceil(s.plan.until - s.t)) + ' s' : label)
    $('stop').disabled = $('brake').disabled
    $('order').disabled = busy || operation === 'tool' && $('tool').disabled
    const stop = $('stop')
    const action = s.pilot.auto || s.plan ? 'Frear' : 'Automático'
    if (stop.textContent !== action) stop.replaceChildren(icon(action === 'Frear' ? 'stop' : 'auto'), action)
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
