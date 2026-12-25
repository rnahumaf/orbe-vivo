import { groups, sensory } from './pixels.js'
import { diary, reconcile } from './diary.js'
import { fruit } from './nature.js'
import { camera } from './camera.js'
import { bagLoad, BAG_MAX_KG, HAND_MAX_ITEMS, stamp, label, clamp, dist, UNIT, enterableBuilding } from './land.js'
import { buildingFloors, buildingSpec } from './city.js'
import { createSoundscape } from './audio.js'
import {
  DEFAULT_PITCH,
  ROTATION_STEP,
  angleLabel,
  clampPitch,
  normalizeAngle,
  pitchLabel,
  rotateToWorld,
  unprojectGround,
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
  budget,
  tab = 'global',
  scale = 1,
  rotation = 0,
  pitch = DEFAULT_PITCH,
  center,
  gesture,
  move = false,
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
  next = 1,
  locked = false
let syncing = false,
  epoch = 0,
  pointerWorld = null,
  lastHudTick = 0

function node(tag, content, cls) {
  const el = document.createElement(tag)
  if (content !== undefined) el.textContent = content
  if (cls) el.className = cls
  return el
}
async function api(path, body) {
  const response = await fetch('/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Orbe': token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : null,
    cache: 'no-store',
  })
  if (response.status === 403) throw new Error('A sessão mudou. Recarregue a página.')
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}
function notify(text = '') {
  lastError = text
  const dialog = document.querySelector('dialog[open]')
  if (dialog) dialog.querySelector('.error').textContent = text
  $('notice').textContent = text || state?.reason || ''
  $('notice').hidden = !$('notice').textContent
}
function failure(error) {
  notify(
    error instanceof TypeError
      ? 'Servidor local indisponível. Verifique se o Orbe Vivo está aberto.'
      : error.message,
  )
}
async function command(op, args = {}, refresh = true) {
  const response = await api('command', { op, args, run: state?.id })
  epoch++
  state = response
  notify()
  if (refresh) {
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

$('access').onsubmit = (e) => {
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
    await command('settings', { limit: $('limit').valueAsNumber, model: $('model').value })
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
    if (!rows.length) history.append(node('p', 'Nenhuma vida iniciada.'))
    for (const r of rows) {
      const line = node('div', undefined, 'life-row'),
        info = node('div')
      info.append(
        node('b', 'Run ' + r.id + ' · ' + (r.reason || 'Em andamento')),
        node(
          'small',
          new Date(r.start).toLocaleString('pt-BR') +
            ' · ' +
            r.decisions +
            ' decisões · ' +
            r.distance.toFixed(1) +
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
async function ensureKey() {
  if (state.ready) return
  if (!state.hasKey) {
    await openBudget()
    throw new Error('Conecte uma chave para começar.')
  }
  try {
    await command('connect')
  } catch (e) {
    await openBudget()
    throw e
  }
}
async function start() {
  await ensureKey()
  await command('start')
}
$('start').onclick = () => lock(start)
$('pause').onclick = () =>
  lock(async () => {
    if (state.paused) await ensureKey()
    await command(state.paused ? 'resume' : 'pause')
  })
let resetId
$('reset').onclick = () =>
  lock(async () => {
    $('archive').close()
    if (!state.id) return start()
    await ensureKey()
    resetId = state.id
    $('warning').textContent =
      'O Run ' +
      state.id +
      ' será encerrado de forma definitiva. O histórico e o resumo ficarão preservados. O orçamento mensal continuará o mesmo.'
    modal('confirm')
  })
$('restart').onclick = () =>
  lock(async () => {
    if (state.id !== resetId) throw new Error('A vida atual mudou.')
    await command('reset')
    $('confirm').close()
    selectTab('global')
  })
$('chat').onsubmit = (e) => {
  e.preventDefault()
  lock(async () => {
    const text = $('voice').value
    if (!text.trim()) return
    await command('voice', { text })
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

function selectTab(mode) {
  tab = mode
  $('mode').value = mode
  log.select(sensory(mode) ? 'percepcoes' : undefined, mode === 'path')
  $('details').hidden = mode !== 'path'
  $('side-title').hidden = mode !== 'path'
  $('world').classList.toggle('sensor', sensory(mode))
  $('zoom').hidden = sensory(mode)
  const showRealHud = mode === 'global' || mode === 'known'
  $('atmo-hud').hidden = !showRealHud
  $('scale-hud').hidden = !showRealHud
  if (!showRealHud) {
    $('inspect-hud').hidden = true
    $('floor-hud').hidden = true
    peek = null
    peekMode = false
  }
  move = false
  $('place').value = ''
  center = null
  lastPanel = ''
  lastScene = ''
  refresh()
}
$('mode').onchange = () => selectTab($('mode').value)
function side() {
  if (!scene) return
  if (tab !== 'path') return log.observe(scene.obs)
  const key = JSON.stringify(state.notes)
  if (key === lastPanel) return
  lastPanel = key
  const rows = groups(state.notes).map((g, i) => [
    i + 1 + ' · ' + g.x.toFixed(0) + ', ' + g.y.toFixed(0) + ' px',
    g.events.map((e) => e.instant + '   ' + e.label).join('\n'),
  ])
  reconcile($('details'), rows.length ? rows : [['Sem percurso', 'As observações aparecerão aqui.']])
}

// Atualiza o HUD flutuante ambiental, barra de escala e som espacial a cada quadro
viewport.setOverlay({
  onFrame(info, camFocus) {
    if (!info || !scene || !state) return
    sound.update(scene, state, camFocus, info)
    const now = performance.now()
    if (now - lastHudTick < 140) return
    lastHudTick = now

    const showHud = tab === 'global' || tab === 'known'
    $('atmo-hud').hidden = !showHud
    $('scale-hud').hidden = !showHud
    if (!showHud) {
      $('inspect-hud').hidden = true
      return
    }

    const icon =
      state.weather === 'Chuva'
        ? '🌧'
        : info.atmo.nightAmt > 0.55
          ? '🌙'
          : state.weather === 'Nublado'
            ? '⛅'
            : info.atmo.golden > 0.35
              ? '🌅'
              : '☀'
    $('atmo-icon').textContent = icon
    $('atmo-text').textContent =
      (tab === 'known' ? 'Memória · ' : '') +
      info.atmo.period +
      ' · ' +
      state.weather +
      ' · ' +
      state.exposure

    // Barra de escala física calibrada (16 px = 1 metro)
    const pxPerWorld = canvas.clientWidth / Math.max(1, viewport.width)
    const pxPerMeter = pxPerWorld * UNIT
    const meters = pxPerMeter > 85 ? 1 : pxPerMeter > 36 ? 2 : pxPerMeter > 16 ? 5 : 10
    $('scale-bar').style.width = Math.round(meters * pxPerMeter) + 'px'
    $('scale-label').textContent = meters + ' m'

    // Inspetor naturalista sob o ponteiro
    const picked = pointerWorld ? viewport.pick(pointerWorld.x, pointerWorld.y) : null
    if (picked) {
      $('inspect-title').textContent = picked.title
      $('inspect-detail').textContent = picked.detail
      $('inspect-hud').hidden = false
    } else {
      $('inspect-hud').hidden = true
    }
  },
})

const hint = {
  terreno: 'Grama em verde, terra em marrom, barro escuro, água em azul e caminhos em ocre.',
  objetos: 'Amarelo ao alcance · verde-água distante · rosa para animais · centro escuro para sólidos.',
  termica:
    'Superfície em °C · azul <20 · celeste 20–24 · verde 24–28 · amarelo 28–32 · laranja 32–36 · vermelho ≥36.',
}
function refresh() {
  if (!state || !scene) return
  const alive = Boolean(state.id),
    p = state.body
  const local = tab === 'global'
  $('time').textContent =
    (state.sceneId ? 'Run ' + state.sceneId : 'Prévia') +
    ' · Dia ' +
    state.day +
    ' ' +
    stamp(state.clock) +
    ' · ' +
    state.weather
  $('status').textContent = state.status
  $('pause').disabled = !alive
  $('pause').textContent = state.paused ? 'Retomar' : 'Pausar'
  $('cover').hidden = alive
  $('welcome').textContent = state.ended
    ? 'Run ' + state.sceneId + ' encerrado'
    : next === 1
      ? 'O primeiro despertar'
      : 'Um novo despertar'
  $('help').textContent = state.ended
    ? 'A vida terminou por ' + state.ended + '. O histórico está em Runs.'
    : 'O mundo começa quando você iniciar. A vida usa o OpenRouter e salva localmente as percepções, mensagens e decisões.'
  $('start').textContent = 'Iniciar Run ' + next

  const energyPct = clamp(Math.round(p.energy), 0, 100)
  const reservePct = clamp(Math.round(p.reserve), 0, 100)
  const healthPct = clamp(Math.round(p.health), 0, 100)
  const joyPct = clamp(Math.round((state.joy ?? 0.28) * 100), 0, 100)
  $('energy').textContent = 'Energia ' + energyPct + '%'
  $('energy').style.setProperty('--pct', energyPct + '%')
  $('reserve').textContent = 'Reserva ' + reservePct + '%'
  $('reserve').style.setProperty('--pct', reservePct + '%')
  $('health').textContent = 'Saúde ' + healthPct + '%' + (p.ill ? ' · indisposição' : '')
  $('health').style.setProperty('--pct', healthPct + '%')
  $('health').classList.toggle('ill', Boolean(p.ill))
  $('joy').textContent = 'Alegria ' + joyPct + '%'
  $('joy').style.setProperty('--pct', joyPct + '%')

  const tempEl = $('temperature')
  tempEl.textContent = 'Corpo ' + p.temperature.toFixed(1).replace('.', ',') + ' °C · ' + state.exposure
  tempEl.style.setProperty('--pct', clamp(((p.temperature - 33) / 6) * 100, 10, 100) + '%')
  tempEl.classList.toggle('warm', p.temperature >= 37.3)
  tempEl.classList.toggle('cool', p.temperature <= 35.3)

  const bagLimit = state.bagLimit ?? 100
  const wearingBag = p.bagWorn !== false
  const load = bagLoad(p.items, wearingBag)
  const itemCounts = new Map()
  for (const o of p.items) {
    const nm = o.type === 'fruto' ? fruit[o.species].name : o.traits?.form || label[o.type] || o.type
    itemCounts.set(nm, (itemCounts.get(nm) ?? 0) + 1)
  }
  const grouped = [...itemCounts.entries()].map(([nm, qty]) => (qty > 1 ? qty + '× ' + nm : nm))
  const shortList = grouped.length > 5 ? grouped.slice(0, 5).join(', ') + ' (+' + (grouped.length - 5) + ')' : grouped.join(', ')
  const recipesCount = (state.recipes || []).length
  const kgTxt = load.weightKg.toFixed(1).replace('.', ',')
  const bagStatus = wearingBag
    ? `Mala ${kgTxt}/${BAG_MAX_KG} kg (${p.items.length}/${bagLimit})`
    : `Sem mala (${p.droppedBag ? p.droppedBag.weightKg.toFixed(1).replace('.', ',') + ' kg no chão' : 'solta'}) · Mãos ${p.items.length}/${HAND_MAX_ITEMS}`
  $('bag').textContent =
    bagStatus +
    ' · ' +
    p.coins +
    ' moedas' +
    (recipesCount ? ' · ' + recipesCount + (recipesCount === 1 ? ' receita' : ' receitas') : '') +
    (shortList ? ' · ' + shortList : '')
  $('bag').title =
    (wearingBag
      ? `Mala (${kgTxt}/${BAG_MAX_KG} kg · ${load.volumeL.toFixed(1).replace('.', ',')} L · esforço ${Math.round(load.energyMult * 100)}%)`
      : 'Caminhando sem mala para economizar energia') +
    (grouped.length ? ': ' + grouped.join(', ') : '')
  if (budget) $('spend').textContent = 'OpenRouter · ' + cash(budget.used, 4) + ' de ' + cash(budget.limit)
  for (const el of all('#chat input,#chat button')) el.disabled = !alive
  $('move').disabled = $('place').disabled = $('feed-orbe').disabled = !local || !alive || state.inFlight
  $('pet-orbe').disabled = $('tickle-orbe').disabled = !alive
  $('move').setAttribute('aria-pressed', String(move))
  $('peek-toggle').setAttribute('aria-pressed', String(peekMode || Boolean(peek)))
  $('peek-toggle').disabled = !local
  const activeInside = state.inside
  if (activeInside) {
    const fl = activeInside.floor === 0 ? 'Térreo' : activeInside.floor + 1 + 'º andar'
    const furn = state.inFurniture ? ' · em ' + (label[state.inFurniture.type] ?? state.inFurniture.type) : ''
    $('floor-label').textContent = 'Interior: ' + activeInside.name + ' · ' + fl + furn
    $('floor-down').hidden = $('floor-up').hidden = $('floor-close').hidden = true
    $('floor-hud').hidden = tab !== 'global' && tab !== 'known'
  } else if (peek && local) {
    const fl = peek.floor === 0 ? 'Térreo' : peek.floor + 1 + 'º andar'
    $('floor-label').textContent = 'Corte 3D: ' + peek.name + ' · ' + fl + '/' + peek.totalFloors
    $('floor-down').hidden = $('floor-up').hidden = peek.totalFloors <= 1
    $('floor-down').disabled = peek.floor <= 0
    $('floor-up').disabled = peek.floor >= peek.totalFloors - 1
    $('floor-close').hidden = false
    $('floor-hud').hidden = false
  } else {
    $('floor-hud').hidden = true
  }
  $('world').classList.toggle('action', move || peekMode || !!$('place').value)
  $('scale').textContent = Math.round(scale * 100) + '%'
  updateRotationUi()
  $('hint').hidden = alive && local && !move && !peekMode && !$('place').value
  $('hint').textContent = !alive
    ? 'Cenário de prévia · sem consumo'
    : sensory(tab)
      ? hint[tab]
      : tab === 'path'
        ? 'Traçado percorrido e observações por local'
        : tab === 'known'
          ? 'Último registro de cada lugar · áreas escuras sem registro'
          : move
            ? 'Clique no destino ou arraste o bichinho.'
            : peekMode
              ? 'Clique em qualquer casa, loja, cabana ou prédio para abrir o interior em corte 3D.'
              : $('place').value
                ? 'Clique no local para colocar o objeto.'
                : 'Arraste para explorar · role para ampliar · botão direito segurado gira 360° e inclina em 3D'
  canvas.title = $('hint').hidden ? $('hint').textContent : ''
  viewport.setOverlay({ place: $('place').value, move, peek: local ? peek : null })
  if (!lastError) notify()
  side()
  paint()
}
function focus() {
  return center || viewport.center || state.body
}
function paint() {
  if (!scene || !state) return
  viewport.update(scene, state, tab, scale, center, rotation, pitch)
}
function updateRotationUi() {
  const yawLbl = angleLabel(rotation)
  const pLbl = pitchLabel(pitch)
  $('rotate-reset').textContent = Math.abs(pitch - DEFAULT_PITCH) > 0.03 ? yawLbl + ' · ' + pLbl : yawLbl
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
  if (sensory(tab)) return
  if (e.key === 'q' || e.key === 'Q') rotateBy(0.12)
  else if (e.key === 'e' || e.key === 'E') rotateBy(-0.12)
  else if (e.key === 'r' || e.key === 'R') setOrbit(rotation, pitch - 0.08)
  else if (e.key === 'f' || e.key === 'F') setOrbit(rotation, pitch + 0.08)
})
new ResizeObserver(paint).observe(canvas)
$('move').onclick = () => {
  move = !move
  peekMode = false
  $('place').value = ''
  refresh()
}
$('place').onchange = () => {
  move = false
  peekMode = false
  refresh()
}
$('peek-toggle').onclick = () => {
  if (peekMode || peek) {
    peek = null
    peekMode = false
  } else {
    peekMode = true
    const p = focus()
    const near = (scene?.items || [])
      .filter((o) => enterableBuilding(o.type))
      .sort((a, b) => dist(a, p) - dist(b, p))[0]
    if (near && dist(near, p) < 160) {
      const spec = buildingSpec(near)
      const floors = scene?.interiors?.[near.id]?.totalFloors ?? buildingFloors(near)
      peek = {
        buildingId: near.id,
        name: spec?.name || label[near.type] || near.type,
        floor: 0,
        totalFloors: floors,
      }
    }
  }
  move = false
  $('place').value = ''
  refresh()
}
$('floor-down').onclick = () => {
  if (!peek || peek.floor <= 0) return
  peek = { ...peek, floor: peek.floor - 1 }
  refresh()
}
$('floor-up').onclick = () => {
  if (!peek || peek.floor >= peek.totalFloors - 1) return
  peek = { ...peek, floor: peek.floor + 1 }
  refresh()
}
$('floor-close').onclick = () => {
  peek = null
  peekMode = false
  refresh()
}
function triggerCare(btn, kind) {
  lock(async () => {
    btn.classList.add('care-pop')
    setTimeout(() => btn.classList.remove('care-pop'), 220)
    viewport.setOverlay({ carePulse: { kind, at: performance.now() } })
    sound.playCare(kind)
    await command('care', { kind })
  })
}
$('feed-orbe').onclick = () => triggerCare($('feed-orbe'), 'alimentar')
$('pet-orbe').onclick = () => triggerCare($('pet-orbe'), 'carinho')
$('tickle-orbe').onclick = () => triggerCare($('tickle-orbe'), 'cocegas')
$('center').onclick = () => {
  center = null
  viewport.locate()
  paint()
}
function zoom(factor) {
  if (sensory(tab)) return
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
function coords(e) {
  const rect = canvas.getBoundingClientRect(),
    p = focus()
  const vx = ((e.clientX - rect.left - rect.width / 2) * viewport.width) / rect.width
  const vy = ((e.clientY - rect.top - rect.height / 2) * viewport.height) / rect.height
  const world = unprojectGround(vx, vy, p, rotation, pitch)
  return { x: Math.round(world.x), y: Math.round(world.y) }
}
canvas.onpointerleave = () => {
  pointerWorld = null
  viewport.setOverlay({ pointerWorld: null })
  $('inspect-hud').hidden = true
}
canvas.onpointerdown = (e) => {
  if (sensory(tab) || gesture) return
  const rotating = e.button === 2 || (e.button === 0 && e.shiftKey)
  if (rotating) {
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
    gesture = { kind: 'rotate', x: e.clientX, y: e.clientY, rotation, pitch }
    return
  }
  if (e.button !== 0) return
  const point = coords(e)
  const carry =
    state.id &&
    tab === 'global' &&
    !state.inFlight &&
    !$('place').value &&
    (move || dist(point, state.body) < 10)
  const place = $('place').value
  canvas.setPointerCapture(e.pointerId)
  gesture = {
    kind: 'map',
    x: e.clientX,
    y: e.clientY,
    center: { ...focus() },
    rotation,
    pitch,
    wasFollowing: !center,
    origin: { x: state.body.x, y: state.body.y, cancel: true },
    carry,
    place,
    point,
    run: state.id,
  }
  if (carry) {
    gesture.hold = command('hold', {}, false).catch((error) => {
      failure(error)
      return null
    })
    center = { ...focus() }
  }
}
canvas.onpointermove = (e) => {
  if (gesture?.kind === 'rotate') {
    const turnYaw = ((e.clientX - gesture.x) / Math.max(1, canvas.clientWidth)) * Math.PI * 2.2
    const turnPitch = ((e.clientY - gesture.y) / Math.max(1, canvas.clientHeight)) * 1.65
    setOrbit(gesture.rotation - turnYaw, gesture.pitch + turnPitch)
    return
  }
  if (state && scene && !sensory(tab)) {
    pointerWorld = coords(e)
    viewport.setOverlay({ pointerWorld })
  }
  if (!gesture || gesture.kind === 'rotate' || gesture.place) return
  if (gesture.carry) {
    gesture.point = coords(e)
    state = { ...state, body: { ...state.body, held: true, ...gesture.point } }
    paint()
  } else {
    const dx = ((e.clientX - gesture.x) * viewport.width) / canvas.clientWidth
    const dy = ((e.clientY - gesture.y) * viewport.height) / canvas.clientHeight / Math.max(0.25, Math.sin(gesture.pitch))
    const shift = rotateToWorld(-dx, -dy, gesture.rotation)
    center = {
      x: clamp(gesture.center.x + shift.x, -1340, 1440),
      y: clamp(gesture.center.y + shift.y, -1340, 1440),
    }
    paint()
  }
}
async function finishDrag(e, cancel) {
  if (!gesture) return
  if (gesture.kind === 'rotate') {
    canvas.style.cursor = ''
    gesture = null
    refresh()
    return
  }
  const action = gesture
  const point = coords(e)
  gesture = null
  try {
    if (action.carry) {
      if (!(await action.hold) || state.id !== action.run || !state.body.held) return
      try {
        await command('drop', cancel ? action.origin : point)
      } catch (err) {
        if (state.id === action.run) await command('drop', action.origin)
        throw err
      }
      move = false
    } else if (action.place && !cancel) {
      await command('place', { ...point, item: action.place })
      sound.playPlace(action.place)
    } else if (!cancel && tab === 'global' && Math.hypot(e.clientX - action.x, e.clientY - action.y) < 6) {
      const hit = viewport.pick(point.x, point.y)
      if (hit?.enterable && (peekMode || peek)) {
        if (peek?.buildingId === hit.id) {
          peek = null
        } else {
          peek = { buildingId: hit.id, name: hit.title, floor: 0, totalFloors: hit.floors || 1 }
        }
      } else if (peekMode && !hit?.enterable) {
        peek = null
      }
    }
  } catch (err) {
    failure(err)
  } finally {
    if (action.carry && action.wasFollowing) center = null
    refresh()
  }
}
canvas.onpointerup = (e) => finishDrag(e, false)
canvas.onpointercancel = (e) => finishDrag(e, true)

let previousId = -1
async function sync(force = false) {
  if (syncing && !force) return
  syncing = true
  if (force) epoch++
  const run = epoch
  try {
    const now = await api('state')
    if (run !== epoch) return
    if (gesture?.carry) return
    state = now
    const changed = previousId !== state.sceneId
    if (changed) {
      previousId = state.sceneId
      lastSpokenN = 0
      log.reset(state.sceneId)
      viewport.setOverlay({ whisper: null })
      center = null
      lastScene = ''
    }
    const needPath = tab === 'path' || sensory(tab)
    const key = [
      state.sceneId,
      log.key,
      state.generating,
      Math.floor(state.t / 10),
      state.turn,
      state.changed,
      needPath ? state.routeSize : 0,
      state.paused,
      state.ended,
    ].join(':')
    const channel = log.key
    const diaryKey = [state.sceneId, channel, state.sequence].join(':')
    const usageKey = state.usageRevision + ':' + new Date().toISOString().slice(0, 10)
    const newScene = key !== lastScene || force
    if (newScene || lastDiary !== diaryKey || lastUsage !== usageKey) {
      const [map, page, usage, rows] = await Promise.all([
        newScene ? api('scene') : scene,
        state.sceneId && lastDiary !== diaryKey ? pageOf(state.sceneId, channel, 0, log.newest) : null,
        lastUsage !== usageKey ? api('budget') : null,
        !state.id && newScene ? api('runs') : null,
      ])
      if (run !== epoch) return
      if (map.id !== state.sceneId) return
      scene = map
      if (rows) next = (rows[0]?.id ?? 0) + 1
      if (page) {
        const hadHistory = lastSpokenN > 0
        const latestSpeech = [...page.rows].reverse().find((r) => r.tipo === 'falar')
        if (latestSpeech && latestSpeech.n > lastSpokenN) {
          lastSpokenN = latestSpeech.n
          if (hadHistory) {
            viewport.setOverlay({ whisper: { text: latestSpeech.texto, at: performance.now() } })
            sound.playSpeak()
          }
        }
        log.display(state.sceneId, channel, page)
      }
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
  setTimeout(poll, state?.paused ? 1200 : 85)
}
poll()
