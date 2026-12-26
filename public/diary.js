const labels = {
  falar: 'Orbe',
  voz: 'Você',
  piloto: 'Piloto automático',
  explorador: 'Rádio de exploração',
  alerta: 'Alerta meteorológico',
  aviso: 'Aviso',
  afloramento: 'Sinal mineral',
  medida: 'Medição',
  amostra: 'Amostra',
  firmware: 'Firmware',
  tunel: 'Subsolo',
  sinal: 'Sinal da equipe',
  reparo: 'Reparo',
  descoberta: 'Espécie descoberta',
  achado: 'Escavação',
  canteiro: 'Canteiro',
  extracao: 'Transporte',
  plantio: 'Plantio',
  rega: 'Rega',
  maturacao_observada: 'Maturação',
  perda_observada: 'Perda vegetal',
  descendente: 'Proliferação',
  orbita: 'Estação Aurora',
  transmitir: 'Orbe → Aurora',
  percepcao: 'Percepção',
  refletir: 'Reflexão',
  planejar: 'Plano',
  decisao: 'Controle',
  vida: 'Missão',
  pausa: 'Pausa',
  fim: 'Encerramento',
  evocacao: 'Lembrança',
  habito: 'Hábito',
  entrada: 'Entrada',
  saida: 'Saída',
  estoque: 'Depósito',
  desconstrucao: 'Desmontagem',
  construcao: 'Montagem',
  receita_aprendida: 'Descoberta',
}
const empty = {
  conversa: 'As transmissões do orbe aparecerão aqui.',
  decisoes: 'As decisões locais aparecerão aqui.',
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
    ['Som', o.som],
    ['Atmosfera', `O₂ ${o.oxigenioPercentual.toLocaleString('pt-BR')}% · Vento ${o.ventoKmH} km/h`],
    ['Pressão', o.instrumentos.pressure + ' hPa · Umidade ' + o.instrumentos.humidity + '%'],
    ['Rajadas', o.instrumentos.gust + ' km/h · Poeira no ar ' + Math.round(o.instrumentos.dust * 100) + '%'],
    ['Painel', o.corpo.potenciaSolarW + ' W · Poeira acumulada ' + o.corpo.poeiraPercentual + '%'],
    ['Rodas', o.corpo.esquerdaRPM + ' rpm à esquerda · ' + o.corpo.direitaRPM + ' rpm à direita'],
    ['Relevo', o.corpo.altitudeM.toLocaleString('pt-BR') + ' m · Inclinação ' + o.corpo.inclinacaoGraus.toLocaleString('pt-BR') + '°'],
    ...(o.sonda ? [['Sonda', 'Profundidade 1,5 m · ' + o.sonda.trajeto.join(' → ')]] : []),
    ...(o.visao.sinaisDifusos ? [['Leitura ' + o.visao.leitura, o.visao.sinaisDifusos]] : []),
    ['Tato', o.tato.join(' · ')],
    ['Chassi', o.corpo.temperaturaC.toFixed(1).replace('.', ',') + ' °C · ' + o.luz],
    ['Motor', `${o.corpo.motorRPM} rpm · Ventoinha ${o.corpo.ventoinhaRPM} rpm`],
    ...(o.canteirosLembrados ?? []).map((c, i) => [
      `Canteiro ${i + 1}`,
      `${distance(c)} · Umidade: ${c.umidade.toLocaleString('pt-BR')}% · Observado há ${Math.floor(c.observadoHaS)} s`,
    ]),
    ...o.corpo.carga.filter((it) => it.tipo === 'broto').map((it) => [
      'Transporte ' + it.sinal,
      `${it.aspecto} · Vigor ${Math.round(it.vigor)}% · Proteção: ${Math.ceil(it.protecaoRestanteS)} s`,
    ]),
    ...o.objetos.map((item) => [
      item.sinal,
      [
        distance(item),
        item.aspecto,
        item.estimativa,
        item.hipotese && `Hipótese: ${item.hipotese}`,
        item.alcance ? 'ao alcance' : 'distante',
        item.portatil ? 'portátil' : null,
        item.material,
        item.pesoKg && item.pesoKg.toLocaleString('pt-BR') + ' kg',
        item.carga != null && `Carga: ${Math.round(item.carga)}%`,
        item.geracaoPorSegundo != null && `Geração: ${item.geracaoPorSegundo.toLocaleString('pt-BR')}%/s`,
        item.vigor != null && `Vigor: ${Math.round(item.vigor)}% · Umidade: ${item.umidade.toLocaleString('pt-BR')}%`,
        item.fase,
        item.sobEstufa && 'Sob estufa',
        item.deposito && `Depósito: ${item.deposito.length} itens`,
        item.ampolas != null && `Água: ${item.ampolas} de 3`,
      ]
        .filter(Boolean)
        .join(' · '),
    ]),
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
      const entry = line(row.tempo + ' · ' + (labels[row.tipo] ?? row.tipo), row.texto, row.tipo)
      if (row.foto?.startsWith('data:image/png;base64,')) {
        const img = document.createElement('img')
        img.src = row.foto
        img.alt = 'Câmera do ' + row.texto
        entry.classList.add('photo')
        entry.append(img)
      }
      fragment.append(entry)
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
      // A missão e os avisos acima da lista também mudam nesta atualização.
      // Meça a altura depois de preenchê-los, antes do primeiro evento de rolagem.
      queueMicrotask(() => bottom(item))
    }
  }
  reset(0)
  new ResizeObserver(() => bottom(active)).observe(root)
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
