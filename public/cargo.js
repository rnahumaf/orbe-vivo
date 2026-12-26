import { icon, node, picture } from './panels.js'
import { aoAlcance, bagLoad, description, itemVolumeL, itemWeightKg, label } from './land.js'
import { especies } from './nature.js'
import { guiaCultivo, kitInicial, receitas } from './receitas.js'

const $ = (id) => document.getElementById(id)
const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format
const names = { peca: 'Peça', circuito: 'Placa', capsula: 'Cápsula', amostra: 'Amostra' }
const title = (type) => names[type] ?? label[type] ?? 'Componente'
const count = (items, type) => items.filter((it) => it.type === type).length
const probe = { insumos: ['amostra'] }

function button(key, cls, text, run) {
  const el = node('button', cls, text)
  el.dataset.key = key
  el.onclick = run
  return el
}

function stats(body) {
  const load = bagLoad(body.items, body.bagWorn)
  for (const [name, value, max, unit] of [
    ['weight', load.weightKg, load.maxKg, 'kg'], ['volume', load.volumeL, load.maxVol, 'L'],
  ]) {
    $('cargo-' + name).textContent = fmt(value) + ' / ' + fmt(max) + ' ' + unit
    const bar = $(name + '-bar')
    bar.max = max
    bar.value = value
    bar.classList.toggle('full', value >= 0.9 * max)
    bar.setAttribute('aria-valuetext', fmt(value) + ' de ' + fmt(max) + ' ' + unit)
  }
  $('cargo-energy').textContent = fmt(load.energyMult) + '×'
}

function statusCard(type, caption, text, value, total) {
  const card = node('div', 'cargo-status')
  const info = node('div')
  info.append(node('small', '', caption), node('b', '', text))
  const ring = node('div', 'cargo-ring')
  ring.style.setProperty('--fill', (value / total * 100) + '%')
  ring.append(node('span', '', value + '/' + total))
  ring.setAttribute('role', 'img')
  ring.setAttribute('aria-label', type === 'explorador' ? value + ' de ' + total + ' peças retiradas' :
    value + ' de ' + total + ' leituras restantes')
  card.append(picture(type), info, ring)
  return card
}

function summarize(s, scene) {
  const { locker = [], phase, firmware, engineering } = s.expedition
  const preparing = phase === 'prepare' && s.pilot.auto && firmware.factory
  const boxes = scene.items.filter((o) => o.type === 'conteiner' && o.estoque && aoAlcance(s.body, o))
  // A carga só muda quando outra imagem chega. O armário pertence ao
  // orbe, enquanto cada depósito depende do alcance da porta.
  const stocks = []
  if (locker.length || preparing) stocks.push({ name: 'Armário', items: locker })
  if (!preparing) for (const box of boxes)
    stocks.push({ name: 'Depósito' + (boxes.length > 1 ? ' ' + box.id : ''), items: box.estoque })
  const recipes = s.recipes.filter((type) => receitas[type])
  if (engineering?.tool || engineering?.samples || engineering?.spent) recipes.push('microssonda')
  // Variações de carga da bateria não alteram o painel.
  const gear = engineering && { tool: engineering.tool, samples: engineering.samples,
    craftJ: engineering.craftJ, atBase: engineering.atBase }
  return { bag: s.body.items, carrier: s.body.bagWorn ? 'Mala' : 'Pinças',
    recipes, preparing, stocks, gear,
    legacy: s.expedition.legacy }
}

export function cargoPanel({ modal, openLab, estadoBroto }) {
  const dialog = $('carga'), content = $('cargo-content'), body = $('cargo-body')
  const items = $('cargo-items'), projects = $('cargo-projects'), back = $('cargo-back')
  let data, tab, selected, last, index, previousScroll, previousKey, expanded
  const stock = () => data.stocks[index] ?? data.stocks[0]

  function inspect(type, key) {
    previousScroll = body.scrollTop
    previousKey = key
    expanded = content.querySelector('details')?.open
    selected = type
    draw()
    body.scrollTop = 0
    back.focus({ preventScroll: true })
  }
  function quantity(n, cls) {
    return node('span', n ? 'cargo-quantity ' + cls : 'cargo-none', n || '–')
  }
  function inventory() {
    const { bag, carrier, preparing, gear, stocks } = data
    const store = stock()
    if (stocks.length > 1) {
      const switcher = node('div', 'cargo-switch')
      for (const [i, o] of stocks.entries()) {
        const change = button('stock-' + i, '', o.name, () => {
          index = i
          draw()
          restoreFocus(change.dataset.key)
        })
        change.setAttribute('aria-pressed', String(o === store))
        switcher.append(change)
      }
      content.append(switcher)
    }
    const types = new Set([...bag, ...(store?.items ?? [])].map((it) => it.type))
    if (types.size) {
      const list = node('div', 'cargo-matrix' + (store ? ' compare' : ''))
      const header = node('div', 'cargo-columns')
      header.append(node('span', '', 'Peça'), node('span', '', carrier))
      if (store) header.append(node('span', '', store.name))
      list.append(header)
      for (const type of types) {
        const here = count(bag, type), there = store ? count(store.items, type) : 0
        const row = button(type, 'cargo-row', null, () => inspect(type, type))
        const name = node('span', 'cargo-cell')
        name.append(picture(type), title(type))
        row.append(name, quantity(here, 'carried'))
        if (store) row.append(quantity(there, 'stored'))
        row.setAttribute('aria-label', title(type) + ', ' + carrier + ' ' + here + (store ? ', ' + store.name + ' ' + there : ''))
        list.append(row)
      }
      content.append(list)
    } else content.append(node('p', 'cargo-empty', carrier + ' sem carga.'))

    if (preparing) {
      const total = kitInicial.length, taken = total - store.items.length
      content.append(statusCard('explorador', 'Piloto automático', 'Minirrobô', taken, total))
    } else if (gear?.tool) {
      content.append(statusCard('microssonda', 'Leituras restantes', 'Microssonda', gear.tool.durability, gear.tool.maxDurability))
    } else if (gear?.samples) {
      content.append(node('p', 'cargo-tip', gear.atBase ? 'Amostra na bancada externa.' : 'Amostra a bordo.'))
    }
  }

  function itemDetail(type) {
    const { bag, carrier } = data
    const store = stock()
    const intro = node('div', 'cargo-intro')
    intro.append(picture(type), node('p', '', description[type] ?? title(type)))
    content.append(intro)
    const groups = [{ name: carrier, items: bag }, ...(store ? [store] : [])]
    let visible = false
    for (const group of groups) {
      const parts = group.items.filter((it) => it.type === type)
      if (!parts.length) continue
      visible = true
      content.append(node('h3', '', group.name + ' · ' + parts.length))
      for (const o of parts) {
        const row = node('div', 'cargo-part'), info = node('div')
        const attributes = []
        if (o.born != null || o.kg != null) {
          attributes.push(fmt(itemWeightKg(o)) + ' kg', fmt(itemVolumeL(o)) + ' L')
        }
        if (o.pinca) attributes.push('Pinça ' + o.pinca)
        if (o.volts) attributes.push(fmt(o.wh) + ' Wh')
        if (o.carga != null) attributes.push(fmt(o.carga) + '%')
        if (o.type === 'broto') attributes.push(especies[o.especie], estadoBroto(o))
        if (o.durability != null) attributes.push(o.durability + '/' + o.maxDurability + ' leituras')
        info.append(node('b', '', o.name ?? label[type]), node('small', '', attributes.join(' · ')))
        row.append(info)
        content.append(row)
      }
    }
    if (!visible) content.append(node('p', 'cargo-empty', 'A peça saiu deste estoque.'))
  }

  function project(type) {
    const recipe = type === 'microssonda' ? probe : receitas[type]
    const required = new Map()
    for (const part of recipe.insumos) required.set(part, (required.get(part) ?? 0) + 1)
    let ready = 0
    for (const [part, n] of required) ready += Math.min(n, count(data.bag, part))
    return { recipe, required, ready, complete: ready === recipe.insumos.length }
  }
  function projectList() {
    function entry(type) {
      const { complete, ready, recipe } = project(type)
      const row = button(type, 'cargo-project', null, () => inspect(type, type))
      const text = node('span')
      text.append(node('b', '', label[type]), node('small', '', complete ? 'Componentes completos' :
        ready + ' de ' + recipe.insumos.length + ' componentes'))
      const materials = node('span', 'cargo-materials')
      for (const part of new Set(recipe.insumos)) materials.append(picture(part))
      row.append(picture(type), text, materials)
      if (complete) row.classList.add('available')
      return row
    }
    for (const type of data.recipes) content.append(entry(type))
    const others = Object.keys(receitas).filter((type) => !data.recipes.includes(type))
    if (data.gear && !data.recipes.includes('microssonda')) others.push('microssonda')
    if (others.length) {
      const more = node('details')
      more.append(node('summary', '', 'Outros projetos · ' + others.length), ...others.map(entry))
      content.append(more)
    }
    if (data.legacy) {
      const guide = node('details')
      guide.append(node('summary', '', 'Cultivo'), node('p', '', guiaCultivo))
      content.append(guide)
    }
  }
  function projectDetail(type) {
    const { recipe, required, ready, complete } = project(type)
    const intro = node('div', 'cargo-intro')
    const info = node('div')
    info.append(node('small', '', data.carrier === 'Mala' ? 'Componentes na mala' : 'Componentes nas pinças'),
      node('strong', '', ready + ' de ' + recipe.insumos.length))
    intro.append(picture(type), info)
    if (complete) intro.append(icon('check'))
    content.append(intro)
    for (const [part, n] of required) {
      const have = count(data.bag, part)
      const row = node('div', 'cargo-part')
      row.append(picture(part), node('b', '', title(part)),
        node('span', 'cargo-quantity ' + (have >= n ? 'carried' : 'stored'), Math.min(n, have) + '/' + n))
      content.append(row)
    }
    if (type === 'microssonda') {
      const { gear } = data
      content.append(node('p', 'cargo-tip', 'Bancada externa · 480 g · ' + fmt(gear.craftJ) + ' J'))
    }
    const lab = button('lab', 'cargo-action primary', 'Ver laboratório', () => {
      dialog.close()
      openLab()
    })
    lab.prepend(icon('chip'))
    content.append(lab)
  }

  function restoreFocus(key) {
    if (!key) return
    const target = [...content.querySelectorAll('[data-key]')].find((el) => el.dataset.key === key)
    const focus = target ?? (tab === 'projects' ? projects : items)
    focus.focus({ preventScroll: true })
  }
  function draw() {
    const plans = tab === 'projects'
    $('titulo-carga').textContent = selected ? label[selected] : 'Carga e montagem'
    back.hidden = !selected
    $('cargo-tabs').hidden = !!selected
    $('cargo-stats').hidden = plans || !!selected
    projects.textContent = 'Projetos (' + data.recipes.length + ')'
    projects.setAttribute('aria-pressed', String(plans))
    items.setAttribute('aria-pressed', String(!plans))
    content.replaceChildren()
    if (plans) selected ? projectDetail(selected) : projectList()
    else selected ? itemDetail(selected) : inventory()
  }
  function switchTo(next) {
    if (next === tab) return
    tab = next
    selected = null
    draw()
    body.scrollTop = 0
  }
  projects.onclick = () => switchTo('projects')
  items.onclick = () => switchTo('items')
  back.onclick = () => {
    selected = null
    draw()
    if (expanded && content.querySelector('details')) content.querySelector('details').open = true
    body.scrollTop = previousScroll
    restoreFocus(previousKey)
  }
  function update(s, scene) {
    const next = summarize(s, scene)
    const key = JSON.stringify([next, selected === 'broto' && Math.floor(s.t)])
    if (key === last) return
    last = key
    data = next
    const focused = document.activeElement?.dataset.key
    const top = body.scrollTop
    const sections = [...content.querySelectorAll('details')].map((o) => o.open)
    stats(s.body)
    draw()
    content.querySelectorAll('details').forEach((o, i) => { o.open = !!sections[i] })
    body.scrollTop = top
    restoreFocus(focused)
  }
  function open(s, scene) {
    tab = 'items'
    selected = last = null
    index = 0
    content.replaceChildren()
    update(s, scene)
    modal('carga')
    body.scrollTop = 0
  }
  return { open, update }
}
