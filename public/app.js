import { row } from './panels.js'
import { laboratory } from './lab.js'
import { expeditionMap } from './map.js'
import { mission } from './mission.js'
import { connectStation } from './link.js'
import { measureFrames } from './benchmark.js'
import { applyDelta } from './delta.js'
import { observeHistory } from './observatory.js'
import { onboard } from './console.js'
import { diary } from './diary.js'
import { especies, protecaoRestante } from './nature.js'
import { cargoPanel } from './cargo.js'
import { camera } from './illustration.js'
import { objectiveActivity, objectivePanel } from './objective.js'
import { motionCamera } from './orientation.js'
import { bagLoad, HAND_MAX_ITEMS, stamp, label, clamp } from './land.js'
import { createSoundscape } from './audio.js'

const $ = (id) => document.getElementById(id)
const all = (selector) => [...document.querySelectorAll(selector)]
const token = document.querySelector('meta[name="orbe"]').content
const canvas = $('view'),
  viewport = camera(canvas),
  motion = motionCamera(viewport.orient),
  sound = createSoundscape()
const num = (n) => n.toLocaleString('pt-BR')
let state,
  scene,
  lastMap
let lastScene = '',
  lastError = '',
  lastDiary = '',
  lastSpokenN = 0,
  ultimoRadio = null,
  next = 1,
  locked = false
let syncing = false,
  epoch = 0

function node(tag, content, cls) {
  const el = document.createElement(tag)
  if (content !== undefined) el.textContent = content
  if (cls) el.className = cls
  return el
}
const network = token === 'LOCAL_SESSION' ? connectStation(() => sync(), connection) : null
document.body.classList.toggle('cloud', !!network)
let credential = network ? null : sessionStorage.getItem('orbe-player')
const compact = matchMedia('(max-width: 780px)')
function updateText(id, text) {
  const el = $(id)
  if (el.textContent !== text) el.textContent = text
}
function connection(text) {
  $('signal').textContent = text
  notify(text)
  if (text) sound.silence()
}
function signal(now) {
  motion(now)
  objective(now)
  $('visor-toggle').hidden = !now.id || !!now.waiting
  document.body.classList.toggle('waiting', !!now.waiting)
  $('waiting').hidden = !now.waiting
  $('observatory').disabled = !now.link || !!now.waiting
  deck.link(now.link)
  receipt(now.link)
  if (!now.waiting) return
  chart.update(now)
  deck.wait()
  $('welcome').textContent = ''
  $('cover').hidden = true
  $('pilot').textContent = now.paused ? 'Pausado' : 'Aguardando sinal'
  $('time').textContent = 'Orbe ' + String(now.player).padStart(2, '0')
  $('pause').disabled = false
  $('pause').hidden = !!network || now.player !== 1
  $('pause').textContent = now.paused ? 'Retomar' : 'Pausar'
  $('crew').hidden = true
  if ($('onboard').open) $('onboard').close()
  sound.silence()
}
let timer, receiptKey
function flash(message) {
  if ($('receipt').textContent === message) return
  clearTimeout(timer)
  updateText('receipt', message)
  $('receipt').hidden = !message
  if (message) timer = setTimeout(() => { $('receipt').hidden = true }, 3800)
}
function receipt(link, force = false) {
  const recent = link?.receipts.at(-1)
  const labels = { pulse: 'Pulso', brake: 'Freio', auto: 'Piloto', firmware: 'Firmware', objective: 'Objetivo', tool: 'Comando' }
  const format = (r) => (labels[r.op] ?? 'Envio') + ' ' + r.id + ' · ' + r.status + (r.error ? ' · ' + r.error : '')
  const key = link?.receipts.map(format).join('\n') ?? ''
  if (!force && key === receiptKey) return
  receiptKey = key
  // O histórico conserva o recibo do rádio. Na tela, mostre o que o
  // piloto fez quando a confirmação chegou à reprodução, uma vez só.
  const action = recent?.op === 'objective' && recent.status === 'recebido' && objectiveActivity(state)
  flash(action ? 'Objetivo ' + recent.id + ' · ' + action : recent ? format(recent) : '')
  const rows = link?.receipts.slice().reverse().map((r) => {
    const symbol = r.error ? 'alert' : r.status === 'recebido' ? 'check' : 'time'
    const entry = row(symbol, (labels[r.op] ?? 'Envio') + ' ' + r.id, r.status)
    if (r.error) {
      entry.classList.add('refused')
      entry.lastChild.textContent += ' · ' + r.error
    }
    return entry
  })
  $('receipts').replaceChildren(...(rows ?? []))
  if (!rows?.length) updateText('receipts', 'Nenhuma transmissão.')
}
observeHistory(api)
const lab = laboratory({ command, lock, modal })
const chart = expeditionMap(api, viewport.cover)
const deck = mission({ modal, lab, transmit: (args) => lock(() => command('firmware', args)) })
const objective = objectivePanel({
  modal,
  transmit: (args, done) => lock(async () => {
    await command('objective', args)
    done()
  }),
})
const board = onboard(api, lock, modal)
function estadoBroto(o) {
  const segundos = Math.ceil(protecaoRestante(o, state.t))
  return `${Math.round(o.vigor)}% de vigor · ${segundos ? 'cápsula por ' + segundos + ' s' : 'raízes expostas'}`
}
function listaCarga(itens) {
  const quantidades = new Map()
  for (const o of itens) {
    const nome = o.type === 'broto' ? `Broto de ${especies[o.especie]} (${estadoBroto(o)})`
      : o.type === 'pilha' && o.carga != null ? `Bateria (${Math.round(o.carga)}%)` : label[o.type]
    const part = o.name && ['chapa', 'circuito', 'fio'].includes(o.type) ? nome + ' (' + o.name + ')' : o.name ?? nome
    const chave = part + (o.pinca ? ' · Pinça ' + o.pinca : '') +
      (o.volts ? ' · ' + num(o.wh) + ' Wh' : '')
    quantidades.set(chave, (quantidades.get(chave) ?? 0) + 1)
  }
  return Array.from(quantidades, ([nome, n]) => n > 1 ? `${n}× ${nome}` : nome).join(', ')
}
const cargo = cargoPanel({ modal, estadoBroto, openLab: () => deck.select('program') })
$('bag').onclick = () => cargo.open(state, scene)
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
  const output = document.querySelector('dialog[open]:not(#entry, #lab) > p.error[role=status]')
  if (output) output.textContent = text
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
  const transmitted = op === 'firmware' || op === 'objective'
  if (transmitted) flash('Enviando à estação…')
  let response
  try {
    response = await api('command', { op, args, run: state?.id, serial,
      nonce: network ? crypto.randomUUID() : undefined })
  } catch (error) {
    if (transmitted) receipt(state?.link, true)
    throw error
  }
  if (network || transmitted) {
    if (response.link) {
      state = { ...state, link: response.link }
      if (network) network.state = { ...network.state, link: response.link }
      receipt(state.link)
      deck.progress(state)
    }
    notify()
    return state
  }
  epoch++
  state = received(response)
  notify()
  if (redraw) {
    signal(response)
    if (!response.waiting && scene && response.sceneId === scene.id) refresh()
    lastScene = ''
    await sync(true)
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
  if (id !== 'task' && $('task').open) $('task').close()
  const dialog = $(id)
  dialog.querySelector('.error').textContent = ''
  dialog.showModal()
}
all('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()))
$('sound').onclick = () => {
  const on = sound.toggle()
  $('sound').setAttribute('aria-pressed', String(on))
  $('sound').textContent = on ? 'Som ativo' : 'Som'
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
            ' m',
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
      ' será encerrada de forma definitiva. O histórico e o resumo ficarão preservados.'
    modal('confirm')
  })
$('restart').onclick = () =>
  lock(async () => {
    if (state.id !== resetId) throw new Error('A missão atual mudou.')
    await command('reset')
    $('confirm').close()
    level = 0
    updateText('scale', levels[level][0])
    paint()
  })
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
  document.body.classList.toggle('previa', !alive)
  updateText('time', (state.sceneId ? 'Orbe ' + String(state.player).padStart(2, '0') : 'Nival') +
    ' · ' + stamp(state.clock) + (compact.matches ? '' : ' · ' + state.weather))
  $('pause').disabled = !alive
  $('pause').textContent = state.paused && alive ? 'Retomar' : 'Pausar'
  $('cover').hidden = alive
  board.update(state)
  chart.update(state)
  deck.update(state, scene)
  lab.update(state)
  if (state.meteo.alert && !ultimoRadio) sound.radio()
  ultimoRadio = state.meteo.alert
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
    : 'Primeiro pouso em Nival'
  $('help').textContent = state.ended
    ? 'A missão terminou por ' + state.ended + '. Consulte o histórico para rever o diário.'
    : 'O piloto vai retirar as peças do armário, montar um minirrobô e sair para explorar.'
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
  if ($('carga').open) cargo.update(state, scene)
  if (!lastError) notify()
  sound.update(state, state.body, 0)
  if (state.percepcoes) log.observe(state.percepcoes)
  paint()
}

const levels = [['Padrão', 1], ['Próximo', 1.62], ['Distante', 0.54]]
function firstPerson(on) {
  $('visor-toggle').setAttribute('aria-pressed', String(on))
  canvas.setAttribute('aria-label', on ? 'Visor do orbe em primeira pessoa' : 'Orbe de exploração em Nival')
  viewport.first(on)
}
$('visor-toggle').onclick = () => firstPerson($('visor-toggle').getAttribute('aria-pressed') !== 'true')
let level = 0
function paint() {
  if (scene && state?.body) viewport.update(scene, state, levels[level][1])
}
$('zoom-mode').onclick = () => {
  level = (level + 1) % levels.length
  updateText('scale', levels[level][0])
  paint()
}
canvas.onclick = (event) => {
  if (!state?.id || state.waiting) return
  const hit = viewport.pick(event.offsetX, event.offsetY)
  if (hit) deck.select(hit.screen, hit.id)
}
canvas.onpointermove = (e) => {
  if (e.pointerType === 'mouse')
    canvas.style.cursor = state?.id && viewport.pick(e.offsetX, e.offsetY) ? 'pointer' : ''
}

// O renderer usa a textura pública. Não altere a base dos deltas do rádio.
function received(view) {
  return view.texture == null ? view : { ...view, seed: view.texture }
}

let previousId = -1
async function sync(force = false) {
  if (syncing && !force) return
  syncing = true
  if (force) epoch++
  const run = epoch
  try {
    const lerSensores = log.key === 'percepcoes'
    const now = network ? network.state : await updateStream('state', lerSensores ? '&percepcoes' : '')
    if (run !== epoch) return
    if (!now) return
    const metadata = network && !force && now.playback && now.playback === state?.playback && network.scene === lastMap
    state = received(now)
    signal(now)
    if (metadata) {
      chart.update(state)
      deck.progress(state)
      return lab.update(state)
    }
    if (now.waiting) {
      if (previousId !== now.sceneId) {
        log.reset(now.sceneId)
        streams.delete('scene')
        scene = lastMap = null
      }
      return
    }
    const changed = previousId !== state.sceneId
    if (changed) {
      firstPerson(false)
      previousId = state.sceneId
      if (state.id && state.body) measureFrames()
      lastSpokenN = 0
      ultimoRadio = null
      log.reset(state.sceneId)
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
    const newScene = key !== lastScene || force
    if (newScene || lastDiary !== diaryKey) {
      const [map, page, rows] = await Promise.all([
        newScene ? updateStream('scene', '&mode=global' + (state.link ? '&at=' + state.t : '')) : scene,
        state.sceneId && lastDiary !== diaryKey ? pageOf(state.sceneId, channel, 0, log.newest) : null,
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
      lastScene = key
      lastDiary = page?.after ? '' : diaryKey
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
