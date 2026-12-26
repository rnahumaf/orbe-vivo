import { stamp } from './land.js'

const metrics = {
  solar: ['Potência solar', 'W'], demand: ['Demanda', 'W'], temperature: ['Chassi', '°C'],
  integrity: ['Integridade', '%'], wear: ['Oxidação', '%'], traction: ['Tração', '%'],
  dust: ['Poeira', '%'], speed: ['Velocidade', 'm/s'], distance: ['Percurso', 'm'],
  pitch: ['Inclinação', '°'], pressure: ['Pressão', 'hPa'], gust: ['Rajadas', 'km/h'],
  humidity: ['Umidade do ar', '%'], wet: ['Umidade do solo', '%'],
}
const $ = (id) => document.getElementById(id)
export function observeHistory(api, ask) {
  const dialog = $('observations'), graph = $('graph'), slider = $('moment')
  const keys = [$('metric'), $('comparison')]
  let samples = [], points, timer, visit = 0
  for (const select of keys) {
    for (const [id, [title]] of Object.entries(metrics)) select.add(new Option(title, id))
    select.onchange = draw
  }
  keys[1].value = 'temperature'
  async function load() {
    const current = visit
    try {
      const data = await api('records?since=' + (samples.at(-1)?.at ?? -1))
      if (!dialog.open || current !== visit) return
      const pin = slider.valueAsNumber === Number(slider.max) || !samples.length
      const at = points?.[slider.valueAsNumber]?.at
      samples = samples.concat(data).slice(-1500)
      filter(pin ? undefined : at)
    } catch (e) {
      if (dialog.open && current === visit) dialog.querySelector('.error').textContent = e.message
    } finally {
      if (dialog.open && current === visit) timer = setTimeout(load, 4000)
    }
  }
  function filter(at) {
    points = samples.filter((o) => o.at >= samples.at(-1).at - Number($('period').value))
    slider.max = Math.max(0, points.length - 1)
    slider.value = at == null ? slider.max : Math.max(0, points.findIndex((p) => p.at >= at))
    draw()
  }
  function draw() {
    const index = slider.valueAsNumber, p = points?.[index]
    const ctx = graph.getContext('2d')
    ctx.clearRect(0, 0, graph.width, graph.height)
    $('ask').disabled = !p
    if (!p) {
      $('point').textContent = 'Aguardando medições…'
      $('value1').value = $('value2').value = ''
      return
    }
    const start = points[0].at, duration = points.at(-1).at - start || 1
    const x = (o) => 10 + (o.at - start) / duration * 980
    keys.forEach(({ value: key }, n) => {
      const numbers = points.map((o) => o[key])
      const min = Math.min(...numbers), max = Math.max(...numbers)
      const value = $('value' + (n + 1))
      value.value = p[key].toLocaleString('pt-BR') + ' ' + metrics[key][1]
      value.title = 'Escala de ' + min + ' a ' + max
      ctx.strokeStyle = n === 0 ? '#7edebc' : '#ffbd72'
      ctx.lineWidth = 3
      ctx.beginPath()
      points.forEach((o) => ctx.lineTo(x(o), max === min ? 150 + n * 10 : 300 - (o[key] - min) / (max - min) * 280))
      ctx.stroke()
    })
    ctx.fillStyle = '#ffffff99'
    for (const o of points) if (o.event) ctx.fillRect(x(o), 6, 3, 12)
    ctx.fillRect(x(p), 0, 2, 320)
    $('point').textContent = stamp(p.at + 28800) + ' · ' + p.weather + (p.event ? ' · ' + p.event : '')
    for (const [id, sign] of [['event-back', -1], ['event-next', 1]]) {
      let i = index + sign
      while (points[i] && !points[i].event) i += sign
      $(id).disabled = !points[i]
      $(id).onclick = () => { slider.value = i; draw() }
    }
  }
  $('period').onchange = () => filter()
  slider.oninput = draw
  function select(e) {
    if (!points?.length) return
    const r = graph.getBoundingClientRect()
    const at = points[0].at + (points.at(-1).at - points[0].at) * ((e.clientX - r.left) / r.width)
    slider.value = points.reduce((i, o, j) => Math.abs(o.at - at) < Math.abs(points[i].at - at) ? j : i, 0)
    draw()
  }
  graph.onpointermove = graph.onpointerdown = select
  $('ask').onclick = () => {
    dialog.close()
    ask({ start: points[0].at, end: points[slider.valueAsNumber].at })
  }
  $('observatory').onclick = () => {
    visit++
    clearTimeout(timer)
    samples = points = []
    dialog.querySelector('.error').textContent = ''
    dialog.showModal()
    draw()
    load()
  }
  dialog.onclose = () => { if (!dialog.open) clearTimeout(timer) }
}
