import { connectStation } from './link.js'
import { memoryWindow } from './atlas.js'
import { measureFrames } from './benchmark.js'
import { fold } from './planet.js'
import { applyDelta } from './delta.js'
import { observeHistory } from './observatory.js'
import { controls } from './console.js'
import { groups, sensory } from './pixels.js'
import { diary, reconcile } from './diary.js'
import { especies, protecaoRestante } from './nature.js'
import { guiaCultivo, receitas } from './receitas.js'
import { camera } from './camera.js'
import { bagLoad, HAND_MAX_ITEMS, stamp, label, LIMITE_DEPOSITO, clamp, dist, UNIT } from './land.js'
import { createSoundscape } from './audio.js'
import {
  DEFAULT_PITCH,
  ROTATION_STEP,
  angleLabel,
  clampPitch,
  normalizeAngle,
  pitchLabel,
  rotateToWorld,
} from './view.js'

const $ = (id) => document.getElementById(id)
const all = (selector) => [...document.querySelectorAll(selector)]
const token = document.querySelector('meta[name="orbe"]').content
const canvas = $('view'),
  viewport = camera(canvas),
  sound = createSoundscape()
const cash = (n, precision = 2) =>
  'US$ ' +
  Number(n).toLocaleString('pt-BR', { minimumFractionDigits: precision, maximumFractionDigits: precision })
const num = (n) => n.toLocaleString('pt-BR')
let state,
  scene,
  lastMap,
  budget,
  tab = 'global',
  scale = 1,
  rotation = 0,
  pitch = DEFAULT_PITCH,
  center,
  gesture,
  peekMode = false,
  peek = null,
  showDay = false,
  cinema = false
let lastScene = '',
  lastPanel = '',
  lastError = '',
  lastDiary = '',
  lastUsage = '',
  lastSpokenN = 0,
  ultimoRadio = null,
  next = 1,
  locked = false
let syncing = false,
  epoch = 0,
  ultimoPonto,
  lastHudTick = 0

function node(tag, content, cls) {
  const el = document.createElement(tag)
  if (content !== undefined) el.textContent = content
  if (cls) el.className = cls
  return el
}
const network = token === 'LOCAL_SESSION' ? connectStation(() => sync(), connection) : null
const atlas = memoryWindow(api, paint)
const transmittedMode = (mode) => mode === 'known' ? 'global' : mode
document.body.classList.toggle('cloud', !!network)
let credential = network ? null : sessionStorage.getItem('orbe-player')
let range
const compact = matchMedia('(max-width: 780px)')
function updateText(id, text) {
  const el = $(id)
  if (el.textContent !== text) el.textContent = text
}
function showControls(open) {
  $('controls').open = open
  document.body.classList.toggle('driving', open)
  $('show-controls').classList.toggle('primary', open)
  $('show-radio').classList.toggle('primary', !open)
}
$('show-controls').onclick = () => showControls(true)
$('show-radio').onclick = () => showControls(false)
compact.onchange = () => showControls(compact.matches)
showControls(compact.matches)
function connection(text) {
  $('signal').textContent = text
  notify(text)
  if (text) sound.silence()
}
function signal(now) {
  document.body.classList.toggle('waiting', !!now.waiting)
  $('waiting').hidden = !now.waiting
  $('controls').hidden = !now.id || now.waiting
  $('observatory').disabled = !now.link || !!now.waiting
  updateText('signal', now.link ? now.link.signal +
    (now.link.age == null ? '' : ' · imagem há ' + Math.floor(now.link.age) + ' s') : '')
  updateText('range-info', now.link ? num(now.link.distance / 1e6) + ' milhões de km · ' +
    Math.round(now.link.seconds) + ' s por trecho' : '')
  updateText('model-state', now.ready ? range ? 'Intervalo selecionado' : '' : 'Sem modelo conectado')
  receipt(now.link)
  if (!now.waiting) return
  $('welcome').textContent = ''
  $('cover').hidden = true
  $('status').textContent = now.paused ? 'Pausado' : 'Aguardando sinal'
  $('time').textContent = 'Orbe ' + String(now.player).padStart(2, '0')
  $('pause').disabled = false
  $('pause').hidden = !!network || now.player !== 1
  $('pause').textContent = now.paused ? 'Retomar' : 'Pausar'
  $('crew').hidden = true
  $('cmd').hidden = true
  sound.silence()
}
function receipt(link) {
  const recent = link?.receipts.at(-1)
  const labels = { pulse: 'Pulso', brake: 'Freio', auto: 'Piloto', voice: 'Mensagem', tool: 'Pinças' }
  const format = (r) => labels[r.op] + ' ' + r.id + ' · ' + r.status + (r.error ? ' · ' + r.error : '')
  updateText('receipt', recent ? format(recent) : '')
  $('receipt').title = link?.receipts.map(format).join('\n') || ''
}
observeHistory(api, (selection) => {
  range = selection
  if (compact.matches) showControls(false)
  $('voice').focus()
  $('voice').placeholder = 'Pergunte sobre o intervalo'
})
const renderControls = controls(command, api, lock, modal)
function estadoBroto(o) {
  const segundos = Math.ceil(protecaoRestante(o, state.t))
  return `${Math.round(o.vigor)}% de vigor · ${segundos ? 'cápsula por ' + segundos + ' s' : 'raízes expostas'}`
}
function listaCarga(itens) {
  const quantidades = new Map()
  for (const o of itens) {
    const nome = o.type === 'broto' ? `Broto de ${especies[o.especie]} (${estadoBroto(o)})`
      : o.type === 'pilha' ? `Pilha (${Math.round(o.carga)}%)` : label[o.type]
    const chave = (o.name ?? nome) + (o.pinca ? ' · Pinça ' + o.pinca : '') +
      (o.volts ? ' · ' + num(o.wh) + ' Wh' : '')
    quantidades.set(chave, (quantidades.get(chave) ?? 0) + 1)
  }
  return Array.from(quantidades, ([nome, n]) => n > 1 ? `${n}× ${nome}` : nome).join(', ')
}
$('guia-cultivo').textContent = guiaCultivo
for (const [tipo, receita] of Object.entries(receitas)) {
  const linha = $('montagens').insertRow()
  linha.id = 'montagem-' + tipo
  linha.insertCell().append(node('b', label[tipo]), node('small', receita.uso))
  linha.insertCell().textContent = listaCarga(receita.insumos.map((type) => ({ type })))
}
function atualizarCarga() {
  const p = state.body, carga = bagLoad(p.items, p.bagWorn)
  $('massa').textContent = `${p.bagWorn ? 'Mala' : 'Pinças'} · ${num(carga.weightKg)} de ${num(carga.maxKg)} kg · ` +
    `${num(carga.volumeL)} de ${carga.maxVol} L · Consumo de energia: ${num(carga.energyMult)}×`
  $('inventario').textContent = listaCarga(p.items) || 'Sem carga.'
  for (const tipo of Object.keys(receitas))
    $('montagem-' + tipo).classList.toggle('aprendida', state.recipes.includes(tipo))
}
$('bag').onclick = () => {
  atualizarCarga()
  modal('carga')
}
async function api(path, body) {
  if (network) return network.request(path, body)
  const response = await fetch('/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Orbe': token, 'Content-Type': 'application/json', ...(credential ? { 'X-Player': credential } : {}) },
    body: body ? JSON.stringify(body) : null,
    cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}
const streams = new Map()
async function updateStream(name, query = '') {
  const last = streams.get(name)
  const response = await api(name + '?since=' + (last?.version ?? 0) + query)
  const snapshot = applyDelta(last?.snapshot, response)
  if ((streams.get(name)?.version ?? 0) < response.version) streams.set(name, { snapshot, version: response.version })
  return snapshot
}
function notify(text = '') {
  lastError = text
  const dialog = document.querySelector('dialog[open]')
  if (dialog && dialog.id !== 'entry') dialog.querySelector('.error').textContent = text
  const meteo = state?.meteo
  const warning = meteo?.alert ? meteo.alert + (meteo.eta ? ' em cerca de ' + meteo.eta + ' s' : '') +
    (state.inside ? ' · Sob cobertura' : state.body.desligado ? ' · Sem potência solar' : ' · ' + state.status) : ''
  $('notice').textContent = text || warning || state?.reason || ''
  $('notice').hidden = !$('notice').textContent
}
function failure(error) {
  notify(
    error instanceof TypeError
      ? 'Servidor local indisponível. Verifique se o Orbe Vivo está aberto.'
      : error.message,
  )
}
async function command(op, args = {}, redraw = true) {
  const serial = (state?.link?.cursor ?? 0) + 1
  const transmitted = ['pulse', 'tool', 'voice', 'brake', 'auto'].includes(op)
  if (transmitted) $('receipt').textContent = 'Enviando à estação…'
  let response
  try {
    response = await api('command', { op, args, run: state?.id, serial,
      nonce: network ? crypto.randomUUID() : undefined })
  } catch (error) {
    if (transmitted) receipt(state?.link)
    throw error
  }
  if (network || transmitted) {
    if (response.link) {
      state = { ...state, link: response.link }
      if (network) network.state = { ...network.state, link: response.link }
      receipt(state.link)
    }
    notify()
    return state
  }
  epoch++
  state = response
  notify()
  if (redraw) {
    signal(response)
    if (!response.waiting && scene && response.sceneId === scene.id) refresh()
    lastScene = ''
    await sync(true, op === 'pulse' ? response.t : undefined)
  }
  return response
}
async function lock(fn) {
  if (locked) return
  locked = true
  try {
    await fn()
  } catch (e) {
    failure(e)
  } finally {
    locked = false
  }
}
function modal(id) {
  const dialog = $(id)
  dialog.querySelector('.error').textContent = ''
  dialog.showModal()
}
all('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()))
$('settings').onclose = () => {
  $('secret').value = ''
  notify()
}
const keyInfo = () => {
  $('connection').textContent = state.ready
    ? 'Conexão verificada. A chave fica apenas na memória local.'
    : state.hasKey
      ? 'Há uma chave no Windows. Deixe em branco para verificá-la ou informe outra.'
      : 'Informe uma chave. Ela não será incluída no histórico.'
}
async function openBudget() {
  budget = await api('budget')
  $('limit').value = budget.limit
  $('model').value = budget.model
  $('autonomous').checked = !!budget.autonomous
  $('generation').checked = !!budget.generation
  keyInfo()
  drawBudget()
  modal('settings')
}
$('budget').onclick = () => lock(openBudget)
$('sound').onclick = () => {
  const on = sound.toggle()
  $('sound').setAttribute('aria-pressed', String(on))
  $('sound').textContent = on ? 'Som ativo' : 'Som'
}
function setCinema(on) {
  cinema = Boolean(on)
  document.body.classList.toggle('cinema', cinema)
  $('cinema').setAttribute('aria-pressed', String(cinema))
  $('cinema').textContent = cinema ? 'Sair da imersão' : 'Imersão'
}
$('cinema').onclick = () => setCinema(!cinema)
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && cinema && !document.querySelector('dialog[open]')) setCinema(false)
})

$('model-access').onsubmit = (e) => {
  e.preventDefault()
  lock(async () => {
    $('connection').textContent = 'Conferindo com o OpenRouter…'
    const key = $('secret').value
    $('secret').value = ''
    try {
      await command('connect', { key })
    } finally {
      keyInfo()
    }
  })
}
$('prefs').onsubmit = (e) => {
  e.preventDefault()
  lock(async () => {
    await command('settings', { limit: $('limit').valueAsNumber, model: $('model').value,
      autonomous: $('autonomous').checked, generation: $('generation').checked })
    notify('Preferências salvas.')
  })
}
function drawBudget() {
  const { today, limit, used, groups, held } = budget
  const [year, month, day] = today.split('-').map(Number)
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const rows = groups.filter((g) => !showDay || g.day === today)
  const daily = groups.reduce((a, g) => a + (g.day === today ? g.cost : 0), 0)
  $('day').setAttribute('aria-pressed', String(showDay))
  $('month').setAttribute('aria-pressed', String(!showDay))
  $('total').textContent = cash(used, 4)
  $('today').textContent = cash(daily, 4)
  $('forecast').textContent = cash((used / day) * days)
  $('meter').max = limit
  $('meter').value = used + held
  $('balance').textContent =
    'Restam ' +
    cash(Math.max(0, limit - used - held), 4) +
    ' de ' +
    cash(limit) +
    (held ? ' · ' + cash(held, 4) + ' em reserva ou sem confirmação' : '')
  const totals = new Map()
  for (const g of rows) {
    const key = g.model + g.cause
    const group = totals.get(key) || { ...g, cost: 0, calls: 0 }
    group.cost += g.cost
    group.calls += g.calls
    totals.set(key, group)
  }
  const body = $('charges')
  body.replaceChildren()
  for (const r of totals.values()) {
    const tr = body.insertRow()
    for (const value of [r.cause, r.model.split('/')[1], num(r.calls), cash(r.cost, 6)])
      tr.insertCell().textContent = value
  }
  if (!body.children.length) {
    const td = body.insertRow().insertCell()
    td.colSpan = 4
    td.textContent = 'Nenhuma chamada no período.'
  }
}
$('day').onclick = () => {
  showDay = true
  drawBudget()
}
$('month').onclick = () => {
  showDay = false
  drawBudget()
}

async function download(id) {
  const response = await fetch('/export?id=' + id, { headers: { 'X-Orbe': token } })
  if (!response.ok) throw new Error('Não foi possível abrir o registro.')
  const url = URL.createObjectURL(await response.blob()),
    link = node('a')
  link.href = url
  link.download = 'run-' + String(id).padStart(6, '0') + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
$('runs').onclick = () =>
  lock(async () => {
    const rows = await api('runs')
    const history = $('history')
    history.replaceChildren()
    if (!rows.length) history.append(node('p', 'Nenhuma missão iniciada.'))
    for (const r of rows) {
      if (r.locked) {
        history.append(node('p', 'Missão ' + r.id + ' · Relatório após a transmissão final.'))
        continue
      }
      const line = node('div', undefined, 'life-row'),
        info = node('div')
      info.append(
        node('b', 'Missão ' + r.id + ' · ' + (r.reason || 'Em andamento')),
        node(
          'small',
          new Date(r.start).toLocaleString('pt-BR') +
            ' · ' +
            r.decisions +
            ' decisões · ' +
            r.distance.toFixed(1).replace('.', ',') +
            ' m · ' +
            cash(r.usd, 5),
        ),
      )
      const btn = node('button', 'Exportar JSON')
      btn.onclick = () => lock(() => download(r.id))
      line.append(info, btn)
      history.append(line)
    }
    modal('archive')
  })
async function start() {
  await command('start')
}
$('start').onclick = () => lock(start)
$('pause').onclick = () =>
  lock(async () => {
    await command(state.paused ? 'resume' : 'pause')
  })
let resetId
$('reset').onclick = () =>
  lock(async () => {
    $('archive').close()
    if (!state.id) return start()
    resetId = state.id
    $('warning').textContent =
      'A missão ' +
      state.id +
      ' será encerrada de forma definitiva. O histórico e o resumo ficarão preservados. O orçamento mensal continuará o mesmo.'
    modal('confirm')
  })
$('restart').onclick = () =>
  lock(async () => {
    if (state.id !== resetId) throw new Error('A missão atual mudou.')
    await command('reset')
    $('confirm').close()
    selectTab('global')
  })
$('chat').onsubmit = (e) => {
  e.preventDefault()
  lock(async () => {
    const text = $('voice').value
    if (!text.trim()) return
    await command('voice', { text, mode: $('intent').value, range })
    range = null
    $('voice').placeholder = 'Mensagem'
    if ($('voice').value === text) $('voice').value = ''
    if (tab === 'path') selectTab('global')
    log.select('conversa')
    await sync(true)
  })
}

const pageOf = (id, key, before = 0, after = 0) =>
  api('diary?id=' + id + '&channel=' + key + '&before=' + before + '&after=' + after)
const log = diary(
  (id, key, before) => lock(async () => log.display(id, key, await pageOf(id, key, before), before)),
  () => sync(true),
)

function showPage(channel, page) {
  const latestSpeech = page.rows.findLast((r) => r.tipo === 'falar')
  if (latestSpeech && latestSpeech.n > lastSpokenN) {
    lastSpokenN = latestSpeech.n
    if (log.newest) {
      viewport.setOverlay({ whisper: { text: latestSpeech.texto, at: performance.now() } })
      sound.playSpeak()
    }
  }
  log.display(state.sceneId, channel, page)
}

// A leitura do diário pode demorar mais que um pacote de movimento.
// Uma consulta por vez, limitada à sequência da imagem já recebida.
let reading
async function readRadio(channel, key) {
  if (reading || lastDiary === key) return
  const { sceneId, sequence, player } = state
  const current = () => !state.waiting && sceneId === state.sceneId && player === state.player && log.key === channel
  reading = true
  try {
    const page = await pageOf(sceneId, channel, sequence + 1, log.newest)
    if (!current()) return
    showPage(channel, page)
    lastDiary = page.after ? '' : key
  } catch (error) {
    if (current() && !document.body.classList.contains('disconnected')) failure(error)
  } finally { reading = false }
}

function selectTab(mode) {
  tab = mode
  if (network) {
    network.mode = mode
    network.request('mode?mode=' + transmittedMode(mode)).catch(failure)
  }
  $('mode').value = mode
  log.select(sensory(mode) ? 'percepcoes' : 'conversa', mode === 'path')
  $('details').hidden = mode !== 'path'
  $('side-title').hidden = mode !== 'path'
  $('world').classList.toggle('sensor', sensory(mode))
  $('zoom').hidden = sensory(mode) || mode === 'visor'
  const showRealHud = mode === 'global' || mode === 'known'
  $('atmo-hud').hidden = !showRealHud
  $('scale-hud').hidden = !showRealHud
  if (!showRealHud) {
    $('inspect-hud').hidden = true
    $('abrigo').hidden = true
    peek = null
    peekMode = false
  }
  center = null
  lastPanel = ''
  lastScene = ''
  refresh()
}
$('mode').onchange = () => {
  selectTab($('mode').value)
  sync(true)
}
function side() {
  if (!scene || !state?.body) return
  if (tab !== 'path') {
    if (state.percepcoes) log.observe(state.percepcoes)
    return
  }
  const key = JSON.stringify(state.notes)
  if (key === lastPanel) return
  lastPanel = key
  const rows = groups(state.notes).map((g, i) => [
    i + 1 + ' · ' + g.x.toFixed(0) + ', ' + g.y.toFixed(0) + ' px',
    g.events.map((e) => e.instant + '   ' + e.label).join('\n'),
  ])
  reconcile($('details'), rows.length ? rows : [['Sem percurso', 'As observações aparecerão aqui.']])
}

// Clima e escala da superfície.
viewport.setOverlay({
  onFrame(info, ponto) {
    if (!info || !scene || !state?.body) return
    const now = performance.now()
    if (now - lastHudTick < 140 && ponto?.x === ultimoPonto?.x && ponto?.y === ultimoPonto?.y) return
    ultimoPonto = ponto
    lastHudTick = now

    const showHud = tab === 'global' || tab === 'known' || tab === 'visor'
    $('atmo-hud').hidden = !showHud
    $('scale-hud').hidden = !showHud || tab === 'visor'
    if (!showHud) {
      $('inspect-hud').hidden = true
      return
    }

    updateText('atmo-icon', info.atmo.chuva ? '☂' : info.atmo.dia < 0.1 ? '☾' : state.vento >= 50 ? '≋' : '☀')
    updateText('atmo-text', (tab === 'known' ? 'Memória' : info.atmo.periodo) +
      ` · ${state.vento} km/h · O₂ ${num(state.oxigenio)}%`)
    if (tab === 'visor') return

    // Barra de escala física calibrada (16 px = 1 metro)
    const pxPerWorld = viewport.clientWidth / Math.max(1, viewport.width)
    const pxPerMeter = pxPerWorld * UNIT
    const limite = Math.min(100, viewport.clientWidth * 0.22)
    const meters = [10, 5, 2, 1, 0.5, 0.25, 0.1].find((m) => m * pxPerMeter <= limite) ?? 0.1
    $('scale-bar').style.width = Math.round(meters * pxPerMeter) + 'px'
    updateText('scale-label', meters < 1 ? meters * 100 + ' cm' : meters + ' m')

    // Inspeção sob o ponteiro, separada dos sensores do Orbe.
    const picked = ponto ? viewport.pick(ponto.x, ponto.y) : null
    if (picked) {
      updateText('inspect-title', picked.title)
      updateText('inspect-detail', picked.detail)
      $('inspect-hud').hidden = false
    } else {
      $('inspect-hud').hidden = true
    }
  },
})

const hint = {
  terreno: 'Areia em ocre, crosta em bege, cascalho em cinza, detritos em ferrugem e vegetais em verde.',
  objetos: 'Amarelo ao alcance · turquesa distante · centro verde para vegetais e escuro para obstáculos.',
  termica:
    'Superfície em °C · azul <20 · celeste 20–24 · verde 24–28 · amarelo 28–32 · laranja 32–36 · vermelho ≥36.',
}
function indicador(id, titulo, valor, alerta) {
  const n = clamp(Math.round(valor), 0, 100)
  const el = $(id)
  el.textContent = `${titulo} ${n}%`
  el.style.setProperty('--pct', n + '%')
  el.classList.toggle('alerta', alerta)
}
function refresh() {
  if (!state?.body || !scene) return
  const alive = Boolean(state.id),
    p = state.body
  const local = tab === 'global'
  document.body.classList.toggle('previa', !alive)
  updateText('time', network && compact.matches ? 'Orbe ' + String(state.player).padStart(2, '0') :
    (state.sceneId ? 'Orbe ' + String(state.player).padStart(2, '0') : 'Prévia') +
    ' · Dia ' +
    state.day +
    ' ' +
    stamp(state.clock) +
    ' · ' +
    state.weather)
  updateText('status', state.status)
  $('pause').disabled = !alive
  $('pause').textContent = state.paused && alive ? 'Retomar' : 'Pausar'
  $('cover').hidden = alive
  $('progresso').hidden = !state.sceneId
  renderControls(state)
  if (state.meteo.alert && !ultimoRadio) sound.radio()
  ultimoRadio = state.meteo.alert
  $('especies').textContent = state.missao.descobertas.length
  $('especies').title = state.missao.descobertas.map((k) => especies[k]).join(', ')
  $('plantios').textContent = state.missao.plantios
  $('descendentes').textContent = state.missao.descendentes.length
  const brotos = p.items.filter((o) => o.type === 'broto')
  $('transporte').hidden = !brotos.length
  if (brotos.length) {
    const urgente = brotos.sort((a, b) =>
      protecaoRestante(a, state.t) - protecaoRestante(b, state.t) || a.vigor - b.vigor)[0]
    $('transporte').textContent = `Broto de ${especies[urgente.especie]} · ${estadoBroto(urgente)}`
    $('transporte').classList.toggle('urgente', protecaoRestante(urgente, state.t) < 20)
  }
  $('welcome').textContent = state.ended
    ? 'Missão ' + state.sceneId + ' encerrada'
    : 'Vida entre as ruínas'
  $('help').textContent = state.ended
    ? 'A missão terminou por ' + state.ended + '. Consulte o histórico para rever o diário.'
    : 'Explore o planeta com um orbe solar. Procure água, platina e sinais de vida. Convide outros jogadores pela opção Equipe.'
  $('start').textContent = 'Iniciar missão ' + next

  indicador('solar', 'Solar', p.solar / 36 * 100, p.solar < 2)
  $('solar').textContent = 'Solar ' + num(p.solar) + ' W'
  $('solar').title = 'Demanda ' + num(p.demanda) + ' W · Poeira ' + Math.round(p.dust * 100) + '%'
  indicador('integridade', 'Integridade', p.integridade, p.integridade < 60)
  indicador('oxidacao', 'Oxidação', p.oxidacao, p.oxidacao > 15)
  $('oxidacao').title = `Umidade do chassi: ${Math.round(p.umidade)}%`
  const tempEl = $('temperatura')
  tempEl.textContent = 'Chassi ' + p.temperatura.toFixed(1).replace('.', ',') + ' °C'
  tempEl.title = `Exposição: ${state.exposure} · Ventoinha: ${num(state.telemetria.ventoinhaRPM)} rpm`
  tempEl.style.setProperty('--pct', clamp(p.temperatura / 65 * 100, 0, 100) + '%')
  tempEl.classList.toggle('warm', p.temperatura >= 55)
  tempEl.classList.toggle('cool', p.temperatura < 30)
  const carga = bagLoad(p.items, p.bagWorn)
  $('bag').textContent = p.bagWorn
    ? `Mala · ${num(carga.weightKg)}/${carga.maxKg} kg`
    : `Pinças · ${p.items.length}/${HAND_MAX_ITEMS} itens`
  $('bag').title = listaCarga(p.items) || 'Ver carga e guia de montagem'
  if ($('carga').open) atualizarCarga()
  if (budget) $('spend').textContent = 'OpenRouter · ' + cash(budget.used, 4) + ' de ' + cash(budget.limit)
  for (const el of all('#chat input,#chat button')) el.disabled = !alive
  $('voice').disabled = !alive
  $('chat').querySelector('button').disabled = $('voice').disabled
  if (p.inside) {
    peekMode = false
    peek = null
  }
  $('peek-toggle').setAttribute('aria-pressed', String(peekMode || Boolean(peek)))
  $('peek-toggle').disabled = !local || Boolean(p.inside)
  const alvo = state.inside ?? peek
  $('abrigo').hidden = !alvo || !(local || (tab === 'known' && state.inside))
  if (alvo) {
    const conteiner = scene.items.find((o) => o.id === alvo.id)
    const estoque = conteiner?.estoque ?? []
    $('deposito').textContent = (state.inside ? 'Abrigado' : 'Contêiner') +
      (conteiner?.estoque ? ` · v${alvo.id} · ${estoque.length}/${LIMITE_DEPOSITO} · ${listaCarga(estoque) || 'Depósito vazio'}` : ' · Aproxime-se da porta para ler o estoque.')
    $('fechar-deposito').hidden = Boolean(state.inside)
    if (!conteiner && peek) peek = null
  }
  $('world').classList.toggle('action', peekMode)
  $('scale').textContent = Math.round(scale * 100) + '%'
  updateRotationUi()
  $('hint').hidden = tab === 'visor' || alive && local && !peekMode
  $('hint').textContent = sensory(tab)
      ? hint[tab]
      : tab === 'path'
        ? 'Traçado percorrido e observações por local'
        : tab === 'known'
          ? 'Último registro de cada lugar · áreas escuras sem registro'
          : peekMode
            ? 'Clique em um contêiner para ver os itens guardados.'
            : 'Arraste para explorar · Role para ampliar · Gire e incline com o botão direito'
  canvas.title = $('hint').hidden ? $('hint').textContent : ''
  viewport.setOverlay({ peek: local ? peek : null })
  if (!lastError) notify()
  sound.update(state, focus())
  side()
  paint()
}
function focus() {
  return center || viewport.center || state.body
}
function paint() {
  if (!scene || !state?.body) return
  const mapped = atlas.view(scene, state, tab, center ?? state.body, viewport.width)
  viewport.update(mapped, state, tab, scale, center, rotation, pitch)
}
function updateRotationUi() {
  const yawLbl = angleLabel(rotation)
  const pLbl = pitchLabel(pitch)
  updateText('rotate-reset', Math.abs(pitch - DEFAULT_PITCH) > 0.03 ? yawLbl + ' · ' + pLbl : yawLbl)
  $('rotate-reset').setAttribute(
    'aria-label',
    'Orientação ' + yawLbl + ', inclinação ' + pLbl + '. Restaurar câmera 3D padrão',
  )
}
function setOrbit(nextYaw, nextPitch = pitch) {
  rotation = normalizeAngle(nextYaw)
  pitch = clampPitch(nextPitch)
  updateRotationUi()
  paint()
}
function setRotation(value) {
  setOrbit(value, pitch)
}
function rotateBy(delta) {
  setOrbit(rotation + delta, pitch)
}
window.addEventListener('keydown', (e) => {
  if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA' || document.querySelector('dialog[open]'))
    return
  if (sensory(tab) || tab === 'visor') return
  if (e.key === 'q' || e.key === 'Q') rotateBy(0.12)
  else if (e.key === 'e' || e.key === 'E') rotateBy(-0.12)
  else if (e.key === 'r' || e.key === 'R') setOrbit(rotation, pitch - 0.08)
  else if (e.key === 'f' || e.key === 'F') setOrbit(rotation, pitch + 0.08)
})
new ResizeObserver(paint).observe(canvas)
$('peek-toggle').onclick = () => {
  if (peekMode || peek) {
    peek = null
    peekMode = false
  } else {
    peekMode = true
    const p = focus()
    const near = (scene?.items || [])
      .filter((o) => o.type === 'conteiner')
      .sort((a, b) => dist(a, p) - dist(b, p))[0]
    if (near && dist(near, p) < 160) peek = { id: near.id }
  }
  refresh()
}
$('fechar-deposito').onclick = () => {
  peek = null
  peekMode = false
  refresh()
}
$('center').onclick = () => {
  center = null
  viewport.locate()
  paint()
}
function zoom(factor) {
  if (sensory(tab) || tab === 'visor') return
  scale = clamp(scale * factor, 0.45, 5.5)
  refresh()
}
$('less').onclick = () => zoom(0.8)
$('more').onclick = () => zoom(1.25)
$('rotate-left').onclick = () => rotateBy(ROTATION_STEP)
$('rotate-right').onclick = () => rotateBy(-ROTATION_STEP)
$('rotate-reset').onclick = () => setOrbit(0, DEFAULT_PITCH)
canvas.onwheel = (e) => {
  e.preventDefault()
  zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1)
}
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.onpointerleave = () => {
  viewport.setOverlay({ ponteiro: null })
  $('inspect-hud').hidden = true
}
const fingers = new Map()
function pair() {
  const [a, b] = fingers.values()
  const dx = b.clientX - a.clientX, dy = b.clientY - a.clientY
  return { span: Math.max(8, Math.hypot(dx, dy)), angle: Math.atan2(dy, dx) }
}
canvas.onpointerdown = (e) => {
  if (!state?.body || !scene || sensory(tab) || tab === 'visor') return
  if (e.pointerType === 'touch') {
    if (fingers.size === 2) return
    canvas.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, e)
    if (fingers.size === 2) {
      gesture = { kind: 'pinch', scale, rotation, ...pair() }
      return
    }
  }
  if (gesture) return
  const rotating = e.button === 2 || (e.button === 0 && e.shiftKey)
  if (rotating) {
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
    gesture = { kind: 'rotate', x: e.clientX, y: e.clientY, rotation, pitch }
    return
  }
  if (e.button !== 0) return
  canvas.setPointerCapture(e.pointerId)
  gesture = { kind: 'map', x: e.clientX, y: e.clientY, center: { ...focus() }, rotation, pitch }
}
canvas.onpointermove = (e) => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, e)
  if (gesture?.kind === 'pinch') {
    const { span, angle } = pair()
    scale = clamp(gesture.scale * span / gesture.span, 0.45, 5.5)
    setOrbit(gesture.rotation + angle - gesture.angle)
    return
  }
  if (state?.body && scene && !sensory(tab) && tab !== 'visor')
    viewport.setOverlay({ ponteiro: { clientX: e.clientX, clientY: e.clientY } })
  if (gesture?.kind === 'rotate') {
    const turnYaw = ((e.clientX - gesture.x) / Math.max(1, canvas.clientWidth)) * Math.PI * 2.2
    const turnPitch = ((e.clientY - gesture.y) / Math.max(1, canvas.clientHeight)) * 1.65
    setOrbit(gesture.rotation - turnYaw, gesture.pitch + turnPitch)
    return
  }
  if (!gesture) return
  {
    const dx = ((e.clientX - gesture.x) * viewport.width) / canvas.clientWidth
    const dy = ((e.clientY - gesture.y) * viewport.height) / canvas.clientHeight / (tab === 'path' ? 1 : Math.sin(gesture.pitch))
    const shift = rotateToWorld(-dx, -dy, gesture.rotation)
    const x = gesture.center.x + shift.x, y = gesture.center.y + shift.y
    center = tab === 'known' ? fold(x, y) : {
      x: clamp(x, state.body.x - 520, state.body.x + 520),
      y: clamp(y, state.body.y - 520, state.body.y + 520),
    }
    paint()
  }
}
async function finishDrag(e, cancel) {
  fingers.delete(e.pointerId)
  if (!gesture) return
  if (gesture.kind === 'pinch') {
    gesture = null
    refresh()
    return
  }
  if (gesture.kind === 'rotate') {
    canvas.style.cursor = ''
    gesture = null
    refresh()
    return
  }
  const action = gesture
  gesture = null
  if (!cancel && tab === 'global' && Math.hypot(e.clientX - action.x, e.clientY - action.y) < 6) {
    const point = viewport.pontoNoMapa(e)
    const hit = viewport.pick(point.x, point.y)
    if (hit?.enterable && (peekMode || peek)) peek = peek?.id === hit.id ? null : { id: hit.id }
    else if (peekMode) peek = null
  }
  refresh()
}
canvas.onpointerup = (e) => finishDrag(e, false)
canvas.onpointercancel = (e) => finishDrag(e, true)

let previousId = -1
async function sync(force = false, after) {
  if (syncing && !force) return
  syncing = true
  if (force) epoch++
  const run = epoch
  try {
    const lerSensores = tab !== 'path' && log.key === 'percepcoes'
    const confirmed = after == null ? '' : '&after=' + after
    const now = network ? network.state : await updateStream('state', confirmed + (lerSensores ? '&percepcoes' : ''))
    if (run !== epoch) return
    if (!now) return
    const metadata = network && !force && now.playback && now.playback === state?.playback && network.scene === lastMap
    state = now
    signal(now)
    if (metadata) return
    if (now.waiting) {
      if (previousId !== now.sceneId) {
        log.reset(now.sceneId)
        streams.delete('scene')
        scene = lastMap = null
      }
      return
    }
    if (after != null && scene?.id === now.sceneId) {
      renderControls(now)
      paint()
    }
    const changed = previousId !== state.sceneId
    if (changed) {
      previousId = state.sceneId
      atlas.reset()
      if (network && state.body) measureFrames()
      lastSpokenN = 0
      ultimoRadio = null
      $('radio').open = !state.sceneId
      peek = null
      peekMode = false
      log.reset(state.sceneId)
      viewport.setOverlay({ whisper: null })
      center = null
      lastScene = ''
    }
    const key = [
      state.sceneId,
      state.ambienteEm,
      state.inside?.id,
      state.body.desligado,
      state.plan?.kind,
      state.weather,
      state.turn,
      state.changed,
      tab !== 'global' ? state.posicaoEm : 0,
      state.paused,
      state.ended,
    ].join(':')
    const channel = log.key
    const diaryKey = [state.sceneId, channel, state.sequence].join(':')
    if (network) {
      const map = network.scene
      if (map?.id !== state.sceneId) return
      if (lastMap !== map) {
        scene = { known: {}, seen: {}, route: [], ...map, seed: state.seed }
        lastMap = map
      }
      refresh()
      if (state.sceneId) void readRadio(channel, diaryKey)
      return
    }
    const usageKey = state.usageRevision + ':' + new Date().toISOString().slice(0, 10)
    const newScene = key !== lastScene || force
    if (newScene || lastDiary !== diaryKey || lastUsage !== usageKey) {
      const [map, page, usage, rows] = await Promise.all([
        newScene ? updateStream('scene', '&mode=' + transmittedMode(tab) + (state.link ? '&at=' + state.t : '')) : scene,
        state.sceneId && lastDiary !== diaryKey ? pageOf(state.sceneId, channel, 0, log.newest) : null,
        lastUsage !== usageKey ? api('budget') : null,
        !state.id && newScene ? api('runs') : null,
      ])
      if (run !== epoch) return
      if (map?.id !== state.sceneId) return
      if (newScene && lastMap !== map) {
        scene = { known: {}, seen: {}, route: [], ...map, seed: state.seed }
        lastMap = map
      }
      if (rows) next = (rows[0]?.id ?? 0) + 1
      if (page) showPage(channel, page)
      if (usage) {
        budget = usage
        if ($('settings').open) drawBudget()
      }
      lastScene = key
      lastDiary = page?.after ? '' : diaryKey
      lastUsage = usageKey
    }
    refresh()
  } catch (error) {
    failure(error)
  } finally {
    if (run === epoch) syncing = false
  }
}
async function poll() {
  await sync()
  const moving = ['pulso', 'deslocamento', 'passagem'].includes(state?.plan?.kind)
  setTimeout(poll, state?.paused ? 1200 : moving ? 95 : 155)
}
const invite = !network && new URLSearchParams(location.hash.slice(1)).get('convite')
if (network) network.start()
else document.body.classList.remove('opening')
if (!network && invite) {
  history.replaceState(null, '', location.pathname)
  try {
    const joined = await api('command', { op: 'join', args: { ticket: invite } })
    credential = joined.secret
    sessionStorage.setItem('orbe-player', credential)
    poll()
  } catch (error) {
    failure(error)
  }
} else if (!network) poll()
