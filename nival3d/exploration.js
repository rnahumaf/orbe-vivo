import { surveyMap } from './survey-map.js'
import { inventory } from './inventory.js'

const byId = (id) => document.getElementById(id)
const pad = (value) => String(value).padStart(2, '0')

export function exploration({ soil, work, land, pose, story }) {
  const controls = byId('shortcuts'),
    panel = byId('explore')
  const buttons = [...controls.querySelectorAll('button')]
  const chat = controls.querySelector('[aria-controls="chat"]')
  const collector = work.collector
  const { life } = story
  const map = surveyMap(byId('survey'), land, soil, collector, life.trail)
  const thought = byId('thought'), memories = byId('memories')
  let count = 0
  function diary() {
    const plan = life.plan || 'Ainda estou escolhendo o que fazer.'
    if (byId('plan').textContent !== plan) byId('plan').textContent = plan
    while (count < life.diary.length) {
      const row = life.diary[count++]
      const item = document.createElement('li'), label = document.createElement('small')
      label.textContent = 'Dia ' + row.day + ' · ' + row.kind
      item.append(label, document.createTextNode(row.text))
      memories.prepend(item)
    }
  }
  const items = inventory(byId('inventory'), collector, story)
  const footer = panel.closest('footer')
  const viewport = window.visualViewport
  let active,
    previous = -Infinity
  function refresh() {
    if (active === 'diary') diary()
    if (active === 'inventory') items.refresh()
    if (active !== 'map') return
    map.draw(pose)
    const flow = byId('flow')
    const { direcao, chegouAoCanion, passagemAberta } = soil.water.report()
    flow.hidden = !passagemAberta && !direcao && !chegouAoCanion
    flow.textContent = direcao ? 'Água correndo ' + direcao :
      chegouAoCanion ? 'A água chegou ao cânion. A corrente parou.' : 'Canal aberto, sem corrente.'
    const minutes = Math.floor(land.weather.hour * 60)
    const marked = collector.lab.placed?.length
    byId('map-info').textContent = life.place + ' · Caminho do Orbe'
    byId('climate').textContent = pad(Math.floor(minutes / 60)) + 'h' + pad(minutes % 60) +
      (marked ? ' · Pontos dourados marcam construções' : ' · A linha mostra por onde ele passou')
  }
  function toggle(id) {
    const last = active
    active = id === active ? null : id
    panel.hidden = !active
    document.body.classList.toggle('reading-panel', !!active)
    for (const b of buttons) {
      const name = b.getAttribute('aria-controls')
      const show = name === active
      b.setAttribute('aria-expanded', String(show))
      byId(name).hidden = !show
      if (show) byId('explore-title').textContent = b.textContent.trim()
      if (!active && name === last) b.focus({ preventScroll: true })
    }
    if (active === 'chat') {
      chat.classList.remove('unread')
      ui.onChat?.()
    }
    refresh()
  }
  function fit() {
    const inset = Math.max(0, innerHeight - viewport.offsetTop - viewport.height)
    footer.style.setProperty('--keyboard', inset + 'px')
    footer.style.setProperty('--visible', viewport.height + 'px')
    footer.classList.toggle('compact', viewport.height < 375)
  }
  const ui = {
    get offset() {
      if (!active) return null
      return innerWidth >= 760 || (innerWidth >= 580 && innerHeight <= 480)
        ? { x: panel.offsetWidth / 2, y: 0 }
        : { x: 0, y: innerHeight * (innerHeight < 650 ? .35 : .285) }
    },
    newSpeech() {
      if (active !== 'chat') chat.classList.add('unread')
    },
    update(current, now) {
      pose = current
      map.trace(pose.center)
      const line = life.thought || life.plan
      if (thought.lastElementChild.textContent !== line) {
        thought.hidden = !line
        thought.lastElementChild.textContent = line
      }
      const reading = byId('reading')
      if (!reading.classList.contains('lost')) {
        const action = pose.drilling ? 'Escavando' : pose.grip ? 'Construindo' : pose.scan ? 'Examinando' :
          pose.speed > .05 ? 'A caminho' : 'Observando'
        const label = action + ' · ' + life.place + ' · Dia ' + (1 + Math.floor(life.bond.age))
        if (reading.querySelector('span').textContent !== label) reading.querySelector('span').textContent = label
      }
      if (!active || Math.abs(now - previous) < (active === 'map' ? 160 : 900)) return
      previous = now
      refresh()
    },
  }
  for (const button of buttons)
    button.addEventListener('click', () => toggle(button.getAttribute('aria-controls')))
  byId('close-panel').addEventListener('click', () => toggle(null))
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && active && !document.querySelector('dialog[open]') && !event.isComposing) toggle(null)
  })
  if (viewport) {
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    fit()
  }
  controls.hidden = false
  return ui
}
