import { UNIT } from './land.js'
import { local } from './planet.js'
import { spacing } from './soil.js'
import { reception, text } from './panels.js'
import { collectSamples, layers } from './layers.js'

const $ = (id) => document.getElementById(id)
const ink = '#091323', mint = '#92f8d3', blue = '#acbeff'

// Os limites vêm das observações e dos pontos da rota, nunca do terreno
// gerado. Em telas altas, oriente os percursos compridos pelo eixo maior.
export function projectChart(state, route, spans, width, height) {
  const origin = state.body
  let left = origin.x, right = left, top = origin.y, bottom = top
  function include(point) {
    const p = local(origin, point)
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
    return p
  }
  const base = state.expedition?.base
  const home = base && include(base)
  const signals = (state.expedition?.science?.signals ?? []).map((o) =>
    ({ ...include(o), confirmed: o.stage === 'confirmada' }))
  const points = route.map(([x, y, cut]) => ({ ...include({ x, y }), cut }))
  const bands = spans.map(([x, y, n]) => {
    const a = include({ x: x * spacing, y: y * spacing })
    const b = include({ x: (x + n) * spacing, y: (y + 1) * spacing })
    return [a, b]
  })
  const w = Math.max(UNIT * 6, right - left), h = Math.max(UNIT * 6, bottom - top)
  const fit = (x, y) => Math.min(Math.max(60, width - 90) / x, Math.max(50, height - 86) / y)
  const turn = fit(h, w) > fit(w, h) * 1.18
  const scale = turn ? fit(h, w) : fit(w, h)
  const cx = (left + right) / 2, cy = (top + bottom) / 2
  const xy = ({ x, y }) => [width / 2 + scale * (turn ? y - cy : x - cx),
    height / 2 + scale * (turn ? cx - x : y - cy)]
  return { xy, scale, turn, bands, points, signals, home, origin }
}

function draw(canvas, state, route, spans, samples, layer) {
  const w = canvas.clientWidth, h = canvas.clientHeight
  if (!w || !h || !state?.body) return
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const ctx = canvas.getContext('2d')
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const { xy, scale, turn, bands, points, signals, home, origin } = projectChart(state, route, spans, w, h)
  ctx.save()
  const surveyed = new Path2D()
  for (const [a, b] of bands) {
    const [u, v] = xy(a), [x, y] = xy(b)
    surveyed.rect(u, v, x - u, y - v)
  }
  ctx.clip(surveyed)
  const ocean = ctx.createLinearGradient(0, 0, w, h)
  ocean.addColorStop(0, '#153647')
  ocean.addColorStop(0.5, '#21586b')
  ocean.addColorStop(1, '#183b50')
  ctx.fillStyle = ocean
  ctx.fillRect(0, 0, w, h)
  ctx.beginPath()
  for (let i = 0; i <= w + h; i += 7) { ctx.moveTo(i, 0); ctx.lineTo(i - h, h) }
  ctx.strokeStyle = '#acdfe817'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()

  ctx.beginPath()
  for (const p of points) {
    if (p.cut) ctx.moveTo(...xy(p))
    else ctx.lineTo(...xy(p))
  }
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.lineWidth = layer ? 2 : 4
  ctx.strokeStyle = '#112a3a'
  ctx.stroke()
  ctx.setLineDash([6, 5])
  ctx.lineWidth = layer ? 1.3 : 2.2
  ctx.strokeStyle = '#ffd08a'
  ctx.stroke()
  ctx.setLineDash([])

  function circle(x, y, r, fill, stroke) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1.6
    ctx.stroke()
  }
  if (layer?.count) {
    ctx.save()
    ctx.clip(surveyed)
    const radius = Math.max(2.3, Math.min(7, scale * spacing * 0.44))
    for (const sample of samples.values()) {
      const color = layer.color(sample)
      if (!color) continue
      const p = { x: (sample[0] + 0.5) * spacing, y: (sample[1] + 0.5) * spacing }
      circle(...xy(local(origin, p)), radius, color, ink)
    }
    ctx.restore()
  }
  function name(x, y, label, preferLeft = false) {
    ctx.font = '600 13px system-ui, sans-serif'
    const space = 30 + ctx.measureText(label).width
    const alignLeft = x < space || !preferLeft && x + space < w
    ctx.textAlign = alignLeft ? 'left' : 'right'
    const tx = x + (alignLeft ? 26 : -26)
    ctx.strokeStyle = ink
    ctx.lineWidth = 4
    ctx.strokeText(label, tx, y + 4)
    ctx.fillStyle = '#f3fff6'
    ctx.fillText(label, tx, y + 4)
  }
  for (const signal of signals) {
    const [x, y] = xy(signal)
    ctx.beginPath()
    ctx.moveTo(x, y - 9)
    ctx.lineTo(x + 7, y)
    ctx.lineTo(x, y + 9)
    ctx.lineTo(x - 7, y)
    ctx.closePath()
    ctx.fillStyle = signal.confirmed ? mint : ink
    ctx.strokeStyle = signal.confirmed ? ink : mint
    ctx.lineWidth = 2
    ctx.fill()
    ctx.stroke()
  }
  const [ox, oy] = xy(origin)
  let leftLabel = false
  if (home) {
    let [x, y] = xy(home)
    // Uma linha ancora o símbolo do módulo quando o orbe está à porta.
    if (Math.hypot(x - ox, y - oy) < 44) {
      const dx = ox > w / 2 ? -1 : 1
      const dy = oy > h / 2 ? -1 : 1
      ctx.strokeStyle = blue
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(x, y)
      x = ox + dx * 48
      y = oy + dy * 33
      ctx.lineTo(x, y)
      ctx.stroke()
    }
    circle(x, y, 17, '#13223c', blue)
    ctx.beginPath()
    ctx.moveTo(x - 8, y - 1)
    ctx.lineTo(x, y - 8)
    ctx.lineTo(x + 8, y - 1)
    ctx.lineTo(x + 8, y + 8)
    ctx.lineTo(x - 8, y + 8)
    ctx.closePath()
    ctx.moveTo(x, y + 2)
    ctx.lineTo(x, y + 8)
    ctx.stroke()
    name(x, y, 'Base', x < ox)
    leftLabel = x > ox
  }
  circle(ox, oy, 21, layer ? '#132e3926' : '#132e39b0', mint)
  circle(ox, oy, 8, mint, '#f9fffc')
  name(ox, oy, 'Orbe', leftLabel)

  ctx.fillStyle = ctx.strokeStyle = '#afc9d7'
  ctx.textAlign = 'center'
  ctx.font = '12px system-ui, sans-serif'
  ctx.fillText('N', w - 18, 15)
  ctx.beginPath()
  ctx.moveTo(w - 18, 29)
  ctx.lineTo(w - (turn ? 28 : 18), turn ? 29 : 21)
  ctx.lineTo(w - 23, turn ? 24 : 26)
  ctx.moveTo(w - (turn ? 28 : 18), turn ? 29 : 21)
  ctx.lineTo(w - (turn ? 23 : 13), turn ? 34 : 26)
  ctx.stroke()
  const limit = Math.min(86, w * 0.27) / (UNIT * scale)
  const meters = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter((m) => m <= limit).at(-1) ?? 1
  const length = Math.min(w - 16, meters * UNIT * scale)
  ctx.fillRect(8, h - 5, length, 2)
  ctx.fillText(meters + ' m', 8 + length / 2, h - 10)
}

export function expeditionMap(request, cover) {
  const dialog = $('chart'), canvas = $('chart-view'), open = $('map-open')
  let state, identity, generation = 0, loading, timer, drawing, next = 0
  let route = [], spans = [], cursor = 0, last = -Infinity, lastPosition, loaded = false
  // Trocas de camada e leituras novas atualizam os pontos e a legenda
  // na mesma tarefa. Só o movimento e o redimensionamento ficam para o quadro.
  const samples = new Map(), controls = layers(samples, render)
  function render() {
    if (drawing) cancelAnimationFrame(drawing)
    drawing = null
    if (dialog.open) draw(canvas, state, route, spans, samples, controls.scale)
  }
  function paint() {
    if (dialog.open && !drawing) drawing = requestAnimationFrame(render)
  }
  function schedule() {
    if (!dialog.open || !state?.body || timer || loading === generation) return
    if (!cursor && state.t - last < 3) return
    if (!cursor && state.posicaoEm != null && state.posicaoEm === lastPosition && state.t - last < 30) return
    timer = setTimeout(read, Math.max(0, next - Date.now()))
  }
  async function read() {
    timer = null
    if (!dialog.open || !state?.body) return
    const token = loading = generation, instant = state.t, position = state.posicaoEm
    next = Date.now() + 650
    try {
      const result = await request('chart?cursor=' + cursor + '&at=' + instant)
      if (generation !== token || !dialog.open) return
      if (!result) {
        text('chart-info', 'Aguardando o mapa pelo rádio…')
        return
      }
      if (!cursor) {
        route = result.route
        lastPosition = position
        last = instant
      }
      for (const band of result.spans) {
        const key = band.join(',')
        if (!known.has(key)) { known.add(key); spans.push(band) }
      }
      collectSamples(samples, result, state, spans)
      controls.refresh()
      // A primeira leitura inclui as regiões arquivadas. Nas atualizações
      // seguintes basta unir a memória ativa ao que já foi desenhado.
      cursor = loaded ? 0 : result.next ?? 0
      loaded = !cursor
      text('chart-info', cursor ? 'Lendo setores…' : !spans.length ? 'Terreno ainda não observado' : '')
    } catch {
      if (generation !== token) return
      next = Date.now() + 2500
      text('chart-info', 'Aguardando conexão…')
    } finally {
      if (generation === token) { loading = null; schedule() }
    }
  }
  const known = new Set()
  function reset() {
    generation++
    clearTimeout(timer)
    timer = null
    cursor = 0
    loaded = false
    last = -Infinity
    lastPosition = null
    known.clear()
    samples.clear()
    route = []
    spans = []
    canvas.width = 0
  }
  function update(s) {
    const id = s?.id ? s.sceneId + '/' + s.player : null
    if (identity !== id || s?.t < state?.t) {
      reset()
      controls.reset()
      if (dialog.open) dialog.close()
      identity = id
    }
    const changed = state?.body?.x !== s?.body?.x || state?.body?.y !== s?.body?.y ||
      state?.expedition?.science?.signals.length !== s?.expedition?.science?.signals.length
    state = s
    open.hidden = !id
    if (!dialog.open || !s) return
    text('chart-world', s.expedition?.legacy ? 'Orbe Vivo' : 'Nival')
    text('chart-age', reception(s.link))
    if (!s.body) text('chart-info', 'Aguardando a primeira imagem…')
    if (changed) paint()
    schedule()
  }
  open.onclick = () => {
    text('chart-info', 'Lendo o mapa…')
    dialog.showModal()
    cover(true)
    update(state)
    controls.refresh()
  }
  dialog.onclick = (e) => {
    if (!e.target.closest('#layers, #layer-scale')) dialog.close()
  }
  dialog.onclose = () => {
    if (dialog.open) return
    reset()
    cover(false)
  }
  new ResizeObserver(paint).observe(canvas)
  return { update }
}
