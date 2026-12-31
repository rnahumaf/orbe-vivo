import { recipes } from './workshop.js'
import { entrance, chamber } from './ramp.js'
import { profile } from '../public/vida/companion.js'

const places = [
  ['Cápsula', 0, 0], ['Margem', 3.8, -6.4], ['Passagem', 7.2, -3.1],
  ['Entrada', entrance.x, entrance.z], ['Gruta', chamber.x, chamber.z],
]
export function landmark([x, y, z]) {
  if (x > 9 && y < 0 && x < 17) return 'Galeria'
  const dist = ([, a, b]) => Math.hypot(x - a, z - b)
  return places.reduce((a, b) => dist(a) < dist(b) ? a : b)[0]
}
function element(name, text) {
  const node = document.createElement(name)
  if (text) node.textContent = text
  return node
}

const uses = {
  barro: 'Para tijolos, mosaicos e muretas',
  cascalho: 'Para tijolos',
  basalto: 'Para marcos de trilha',
  quartzo: 'Para mosaicos',
  calcita: 'Para estrelas de calcita',
  magnetita: 'Para estrelas de calcita',
}
const titles = ['Matérias-primas', 'Objetos']
const empty = ['A mochila ainda está vazia. O Orbe encontra materiais pelo caminho.',
  'Aqui ficam as peças que o Orbe construiu e ainda pode usar.']

export function inventory(panel, collector, story) {
  const summary = element('div'), group = element('div'), list = element('div')
  const about = element('details'), facts = element('div')
  summary.className = 'storage'
  group.className = 'filters'
  list.className = 'samples'
  list.id = 'backpack'
  list.setAttribute('role', 'tabpanel')
  list.tabIndex = 0
  group.setAttribute('role', 'tablist')
  group.setAttribute('aria-label', 'Conteúdo do inventário')
  about.append(element('summary', 'Sobre o Orbe · Rodas, vínculo e visitas'), facts)
  panel.append(summary, group, list, about)
  let active = 0, key, info
  const buttons = titles.map((title, index) => {
    const button = element('button', title)
    button.id = 'backpack-tab-' + index
    button.setAttribute('role', 'tab')
    button.setAttribute('aria-controls', list.id)
    button.addEventListener('click', () => {
      active = index
      refresh()
      panel.scrollTop = 0
    })
    button.addEventListener('keydown', event => {
      const next = { Home: 0, End: 1, ArrowLeft: 1 - index, ArrowRight: 1 - index }[event.key]
      if (next === undefined) return
      event.preventDefault()
      buttons[next].click()
      buttons[next].focus()
    })
    group.append(button)
    return button
  })
  function refresh() {
    const p = profile(story.life.bond)
    const details = JSON.stringify(p)
    if (details !== info) {
      info = details
      summary.textContent = 'Dia ' + p.day + ' · ' + p.stage + ' · ' + p.relationship
      const rows = [
        ['Vínculo', p.relationship],
        ...p.parts.map((n, i) => [i ? 'Roda direita' : 'Roda esquerda', n ? 'Peça ' + (n + 1) : 'Original']),
        ['Rodas', p.wear >= 100 ? 'Hora de trocar' : p.wear >= 70 ? 'Gastando' : 'Em bom estado'],
        ['Visitas', String(p.visits)],
      ]
      facts.replaceChildren(...rows.map(([title, value]) => {
        const row = element('div')
        row.append(element('span', title), element('b', value))
        return row
      }))
    }
    const version = [collector.lab.version, collector.context.cuts, active].join('/')
    if (version === key) return
    key = version
    for (const [i, b] of buttons.entries()) {
      b.setAttribute('aria-selected', String(active === i))
      b.tabIndex = active === i ? 0 : -1
    }
    list.setAttribute('aria-labelledby', buttons[active].id)
    const { materiais, objetos } = collector.inventory()
    const items = active ? objetos : materiais
    const rows = []
    for (const id of Object.keys(active ? recipes : uses)) {
      if (!items[id]) continue
      const row = element('div')
      const title = active ? recipes[id].nome : id[0].toUpperCase() + id.slice(1)
      row.append(element('span', title), element('b', '×' + items[id]),
        element('small', active ? recipes[id].uso : uses[id]))
      rows.push(row)
    }
    list.replaceChildren(...(rows.length ? rows : [element('small', empty[active])]))
  }
  return { refresh }
}
