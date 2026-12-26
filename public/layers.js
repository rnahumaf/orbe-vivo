import { cell, UNIT } from './land.js'
import { text } from './panels.js'

// Cada linha do atlas usa [coluna, linha, instante, fratura, °C, hidratação, potencial].
// As cores entre as paradas da legenda interpolam valores, nunca posições.
const ramps = [
  [],
  ['#75a1bb', '#d39cdf', '#f5a299', '#ffd990'],
  ['#65b0fa', '#90dbdc', '#ffcd74', '#ff7059'],
  ['#4774a0', '#478cd4', '#3fd4eb', '#baffea'],
  ['#555e9e', '#946ec4', '#e990b3', '#f7d76c'],
]
const colors = ramps.map((ramp) => {
  if (!ramp.length) return []
  const stops = ramp.map((hex) => hex.slice(1).match(/../g).map((v) => parseInt(v, 16)))
  return Array.from({ length: 101 }, (_, value) => {
    const t = value * (stops.length - 1) / 100
    const a = Math.floor(t), b = Math.ceil(t)
    const rgb = stops[a].map((v, i) => Math.round(v + (stops[b][i] - v) * (t - a)))
    return 'rgb(' + rgb.join() + ')'
  })
})

export function collectSamples(table, page, state, spans) {
  for (const row of page.samples ?? []) {
    const key = row[0] + ',' + row[1]
    if (row[2] <= state.t && !(table.get(key)?.[2] > row[2])) table.set(key, row)
  }
  // Em missões anteriores, só restam os perfis recentes e os laudos.
  // O índice de fluxo térmico "heat" não é uma medição em graus.
  function recover(row) {
    if (row?.depth !== 0 || !(row.at <= state.t)) return
    const key = cell(row.x * UNIT, row.y * UNIT)
    if (table.has(key)) return
    const [x, y] = key.split(',').map(Number)
    if (!spans.some(([a, b, n]) => y === b && x >= a && x < a + n)) return
    table.set(key, [x, y, row.at, row.fracture, null, row.hydration, row.grade])
  }
  const science = state.expedition?.science
  for (const row of science?.transect ?? []) recover(row)
  for (const signal of science?.signals ?? []) recover(signal.survey)
}

export function layerScale(table, layer) {
  const column = layer + 2
  let low = Infinity, high = -Infinity, count = 0
  for (const row of table.values()) {
    if (!Number.isFinite(row[column])) continue
    count++
    low = Math.min(low, row[column])
    high = Math.max(high, row[column])
  }
  if (layer !== 2) { low = 0; high = 100 }
  return { low, high, count, color(row) {
    if (!Number.isFinite(row[column])) return
    const percent = low === high ? 50 : Math.round(100 * (row[column] - low) / (high - low))
    return colors[layer][percent]
  } }
}

export function layers(samples, repaint) {
  const buttons = [...document.querySelectorAll('#layers button')]
  const ramp = document.querySelector('#layer-scale i')
  let active = 0, scale
  function select(layer) {
    active = layer
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === layer)))
    ramp.style.background = layer ? 'linear-gradient(90deg,' + ramps[layer].join() + ')' : ''
    refresh()
  }
  buttons.forEach((button, i) => {
    button.title = button.getAttribute('aria-label')
    button.onclick = () => select(i)
  })
  function refresh() {
    scale = active ? layerScale(samples, active) : null
    const range = scale?.count && scale.low !== scale.high
    const label = (v) => v.toLocaleString('pt-BR') + (active === 2 ? ' °C' : '')
    text('layer-name', active ? buttons[active].title : 'Visão geral')
    text('layer-low', !active ? '' : !scale.count ? 'Sem medições' : label(scale.low))
    text('layer-high', range ? label(scale.high) : '')
    ramp.hidden = !range
    repaint()
  }
  return { refresh, get scale() { return scale }, reset: () => select(0) }
}
