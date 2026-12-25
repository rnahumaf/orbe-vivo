const labels = {
  falar: 'Orbe',
  voz: 'Você',
  carinho: 'Carinho',
  cocegas: 'Cócegas',
  alimento: 'Alimento',
  brincadeira: 'Brincadeira',
  percepcao: 'Percepção',
  refletir: 'Reflexão',
  planejar: 'Plano',
  decisao: 'Jev',
  vida: 'Run',
  pausa: 'Pausa',
  fim: 'Encerramento',
  evocacao: 'Lembrança',
  habito: 'Hábito',
  entrada: 'Entrada',
  saida: 'Saída',
  escada: 'Escada',
  entrou_movel: 'Móvel',
  saiu_movel: 'Móvel',
  desconstrucao: 'Desmontagem',
  culinaria: 'Culinária',
  receita_aprendida: 'Descoberta',
}
const empty = {
  conversa: 'Suas mensagens, as falas e as reflexões do Orbe aparecerão aqui.',
  decisoes: 'As escolhas do Jev aparecerão aqui.',
  percepcoes: 'Nenhuma percepção registrada.',
}
function line(title, text, type = '') {
  const clean = String(text ?? '').replace(/\s*\n+\s*/g, ' · ')
  const row = document.createElement('div')
  row.className = 'entry ' + type
  row.title = title + ' — ' + text
  const head = document.createElement('small')
  head.textContent = title
  row.append(head, document.createTextNode(clean))
  row.onclick = () => row.classList.toggle('expanded')
  return row
}

const distance = (o) => o.distanciaM.toLocaleString('pt-BR') + '\u00a0m'
export function readouts(o) {
  return [
    ['Audição', o.som],
    ['Olfato', o.odor],
    ['Tato', o.tato.join(' · ')],
    ['Corpo', o.corpo.temperaturaC.toFixed(1).replace('.', ',') + ' °C · ' + o.luz],
    ...o.objetos.map((item) => [
      item.sinal,
      [
        distance(item),
        item.aspecto,
        item.forma,
        item.hipotese,
        item.detalhe,
        item.alcance ? 'ao alcance' : 'distante',
        item.portatil ? 'portátil' : null,
        item.material,
        item.massaG ? item.massaG + ' g' : null,
        item.construir,
      ]
        .filter(Boolean)
        .join(' · '),
    ]),
    ...(o.fauna ?? []).map((item) => [item.sinal, item.aspecto + ' · ' + distance(item)]),
  ]
}

// Mantém os nós das observações. Uma atualização do relógio não substitui uma linha selecionada.
export function reconcile(container, rows) {
  const existing = new Map(Array.from(container.children, (node) => [node.dataset.key, node]))
  let at = container.firstElementChild
  for (const [title, text] of rows) {
    const clean = String(text ?? '').replace(/\s*\n+\s*/g, ' · ')
    let row = existing.get(title)
    if (!row) {
      row = line(title, text)
      row.dataset.key = title
    } else if (row.lastChild.data !== clean) {
      row.lastChild.data = clean
      row.title = title + ' — ' + text
    }
    if (row !== at) container.insertBefore(row, at)
    at = row.nextElementSibling
    existing.delete(title)
  }
  for (const node of existing.values()) node.remove()
}
export function diary(load, changed) {
  const byId = (id) => document.getElementById(id)
  const root = byId('feed'),
    nav = byId('channel'),
    latest = byId('latest')
  const lists = new Map()
  let active, run
  const bottom = (entry) => {
    if (!entry.follow || entry.el.hidden || root.hidden || !getSelection()?.isCollapsed) return
    entry.el.scrollTop = entry.el.scrollHeight
  }
  function showLive() {
    latest.hidden = root.hidden || active.follow
  }
  const readings = document.createElement('div')
  let lastReadings
  for (const button of nav.querySelectorAll('button')) {
    const key = button.dataset.list
    const el = document.createElement('div')
    el.setAttribute('role', 'log')
    el.setAttribute('aria-label', button.textContent)
    el.className = 'log'
    const earlier = document.createElement('button')
    earlier.textContent = 'Registros anteriores'
    const blank = document.createElement('small')
    blank.className = 'empty'
    blank.textContent = empty[key]
    const lines = document.createElement('div')
    el.append(earlier, blank, lines)
    if (key === 'percepcoes') el.append(readings)
    root.append(el)
    const item = { key, el, earlier, blank, lines, button }
    lists.set(key, item)
    button.onclick = () => {
      if (item !== active) {
        select(key)
        changed()
      }
    }
    earlier.onclick = () => load(run, key, item.before)
    el.onscroll = () => {
      if (item !== active || root.hidden) return
      item.follow = el.scrollHeight - el.scrollTop - el.clientHeight < 18
      showLive()
    }
  }
  latest.onclick = () => {
    active.follow = true
    bottom(active)
    showLive()
  }
  function select(key = active?.key, hide = false) {
    active = lists.get(key)
    nav.hidden = root.hidden = hide
    for (const item of lists.values()) {
      item.el.hidden = item !== active
      item.button.setAttribute('aria-pressed', String(item === active))
    }
    showLive()
    bottom(active)
  }
  function reset(id) {
    run = id
    readings.replaceChildren()
    lastReadings = null
    for (const item of lists.values()) {
      item.lines.replaceChildren()
      Object.assign(item, { follow: true, top: 0, before: 0, loaded: false })
      item.earlier.hidden = true
      item.blank.hidden = false
    }
    select(active?.key ?? 'conversa', root.hidden)
  }
  function display(id, key, page, older = 0) {
    if (id !== run) return
    const item = lists.get(key)
    if (older && older !== item.before) return
    const { el, lines } = item
    const height = el.scrollHeight
    const fragment = document.createDocumentFragment()
    for (const row of page.rows) {
      if (!older && row.n <= item.top) continue
      fragment.append(line(row.tempo + ' · ' + (labels[row.tipo] ?? row.tipo), row.texto, row.tipo))
      item.top = Math.max(item.top, row.n)
    }
    if (!item.loaded || older) {
      item.before = page.before
      item.earlier.hidden = !item.before
      item.loaded = true
    }
    if (!fragment.childElementCount) return
    item.blank.hidden = true
    if (older) {
      const oldTop = el.scrollTop
      lines.prepend(fragment)
      el.scrollTop = oldTop + el.scrollHeight - height
    } else {
      lines.append(fragment)
      bottom(item)
    }
  }
  reset(0)
  return {
    select,
    reset,
    display,
    get key() {
      return active.key
    },
    get newest() {
      return active.top
    },
    observe(o) {
      if (root.hidden || active.key !== 'percepcoes') return
      active.blank.hidden = true
      const rows = readouts(o)
      const key = JSON.stringify(rows)
      if (key === lastReadings) return
      lastReadings = key
      reconcile(readings, rows)
      bottom(active)
    },
  }
}
