import { icon, row, text } from './panels.js'
import { compileFirmware, EXAMPLES, firmwareContext, LIMITS, SDK, trainFirmware } from './firmware.js'

const format = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format
const metrics = [
  ['energy', 'Energia', ' J'], ['distance', 'Percurso', ' m'], ['efficiency', 'Descobertas por kJ', ''],
  ['survival', 'Sobrevivência', '%'], ['idle', 'Tempo ocioso', ' s'],
  ['discoveries', 'Descobertas', ''], ['crafted', 'Fabricações', ''], ['errors', 'Erros', ''],
]
const opNames = {
  approach: 'Aproximar', measure: 'Medir', collect: 'Coletar', return: 'Voltar à base', craft: 'Fabricar',
  probe: 'Usar microssonda', clean: 'Limpar', wait: 'Aguardar', explore: 'Explorar', factory: 'Delegar à fábrica',
  tool: 'Usar ferramenta', launch: 'Lançar minirrobô', install: 'Ativação', error: 'Falha',
}

export function laboratory({ command, lock }) {
  const dialog = document.createElement('dialog')
  dialog.id = 'lab'
  dialog.className = 'panel'
  dialog.setAttribute('aria-labelledby', 'lab-heading')
  // Só a estrutura é HTML. Código, diagnósticos e resultados são sempre texto.
  dialog.innerHTML = `
    <div class="hd">
      <button id="lab-home" data-icon="back" aria-label="Voltar ao laboratório" hidden></button>
      <h2 id="lab-heading">Laboratório do orbe</h2>
      <button id="lab-back" data-icon="close" data-close aria-label="Voltar à missão" autofocus></button>
    </div>
    <div id="lab-pilot" class="panel-hero">
      <img src="./viajante.svg" alt="">
      <div><small>Firmware a bordo</small><strong id="lab-active"></strong></div>
      <div data-icon="chip"></div>
    </div>
    <nav id="lab-menu" aria-label="Laboratório">
      <button class="panel-row" data-icon="code" data-page="edit"><span>Editar código</span></button>
      <button class="panel-row" data-icon="pulse" data-page="simulation"><span>Simulação</span></button>
      <button class="panel-row" data-icon="radio" data-page="transmission"><span>Transmissão</span></button>
    </nav>
    <article id="lab-edit" hidden>
      <div class="lab-row">
        <h3>Rascunho</h3>
        <select id="lab-examples" aria-label="Carregar exemplo ou versão ativa"></select>
      </div>
      <p id="lab-objective"></p>
      <textarea id="lab-code" aria-label="Código do firmware" autocapitalize="off" autocomplete="off"
        autocorrect="off" spellcheck="false" wrap="soft" rows="14"></textarea>
      <div class="lab-row lab-actions">
        <button id="lab-check" data-icon="check">Validar</button>
        <button id="lab-train" data-icon="play">Simular</button>
        <button id="lab-send" class="primary" data-icon="send"><span id="lab-send-title">Transmitir</span></button>
      </div>
      <p id="lab-diagnostic" role="status"></p>
      <div class="lab-row">
        <button id="lab-guide" aria-expanded="false" aria-controls="lab-help" data-icon="book">SDK</button>
        <button id="lab-import" data-icon="down">Importar</button>
        <input type="file" id="lab-file" hidden accept=".orbe,.txt,text/plain">
        <button id="lab-export" data-icon="signalup">Exportar contexto</button>
      </div>
      <pre id="lab-help" hidden></pre>
    </article>
    <article id="lab-simulation" hidden>
      <div class="lab-row">
        <button id="lab-run" class="primary" data-icon="play">Simular</button>
        <button data-page="edit" data-icon="code">Editar código</button>
      </div>
      <p id="lab-result">3 percursos locais de até 90 s.</p>
      <table>
        <thead><tr><th>Métrica</th><th>Fábrica</th><th>Rascunho</th></tr></thead>
        <tbody></tbody>
      </table>
      <small>Médias por percurso e totais de descobertas, fabricações e erros.</small>
    </article>
    <article id="lab-transmission" hidden>
      <div id="lab-report"></div>
      <p id="lab-info"></p>
      <div class="lab-row">
        <select id="lab-version" aria-label="Versão para restaurar"></select>
        <button id="lab-restore" data-icon="restore">Restaurar</button>
      </div>
      <details>
        <summary class="panel-row" data-icon="time"><span>Decisões a bordo</span></summary>
        <p id="lab-history"></p>
      </details>
      <button data-page="edit" data-icon="code">Editar e transmitir</button>
    </article>
    <p id="lab-radio" role="status"></p>`
  document.body.append(dialog)
  const el = (name) => dialog.querySelector('#lab-' + name)
  const code = el('code'), examples = el('examples'), versions = el('version')
  const baseline = trainFirmware(null)
  let current, identity, sent, lastVersions, historyKey, sending = false

  const pages = { menu: 'Laboratório do orbe', edit: 'Editar código', simulation: 'Simulação', transmission: 'Transmissão' }
  const choices = dialog.querySelectorAll('[data-page]')
  function show(page, focus = true) {
    const previous = dialog.dataset.page
    dialog.dataset.page = page
    for (const name of Object.keys(pages)) el(name).hidden = name !== page
    el('heading').textContent = pages[page]
    el('pilot').hidden = page === 'edit' || page === 'simulation'
    el('home').hidden = page === 'menu'
    dialog.scrollTop = 0
    if (focus) {
      const target = page === 'menu' ? el('menu').querySelector('[data-page="' + previous + '"]') : el('home')
      target?.focus({ preventScroll: true })
    }
  }
  el('home').onclick = () => show('menu')
  for (const button of choices) {
    if (button.classList.contains('panel-row')) button.append(icon('next'))
    button.onclick = () => show(button.dataset.page)
  }

  examples.add(new Option('Carregar exemplo…', ''))
  examples.add(new Option('Código ativo', 'active'))
  EXAMPLES.forEach(({ name }, i) => examples.add(new Option(name, String(i))))
  el('help').textContent = SDK
  const values = metrics.map(([key, label, unit]) => {
    const row = dialog.querySelector('tbody').insertRow()
    row.insertCell().textContent = label
    row.insertCell().textContent = format(baseline[key]) + unit
    return [row.cells[1], row.insertCell()]
  })

  function diagnostic(text, error = false) {
    el('diagnostic').textContent = text
    el('diagnostic').classList.toggle('error', error)
    code.setAttribute('aria-invalid', String(error))
  }
  function results(report) {
    metrics.forEach(([key, , unit], i) => {
      const [base, draft] = values[i]
      const max = Math.max(baseline[key], report?.[key] ?? 0, 0.001)
      base.style.setProperty('--bar', report ? 100 * baseline[key] / max + '%' : '0%')
      draft.style.setProperty('--bar', report ? 100 * report[key] / max + '%' : '0%')
      draft.textContent = report ? format(report[key]) + unit : '—'
    })
    el('result').textContent = report ? report.crafted + ' de ' + report.runs + ' percursos com fabricação.' :
      '3 percursos locais de até 90 s.'
  }
  function validate(focus = false) {
    try {
      const program = compileFirmware(code.value)
      diagnostic('Válido · ' + program.rules.length + ' regras · ' + program.instructions + ' de ' + LIMITS.instructions + ' instruções.')
      return true
    } catch (error) {
      diagnostic(error.message, true)
      const line = /^Linha (\d+)/.exec(error.message)
      if (focus && line) {
        const lines = code.value.split('\n')
        const i = Number(line[1]) - 1
        const start = lines.slice(0, i).reduce((n, part) => n + part.length + 1, 0)
        code.focus()
        code.setSelectionRange(start, start + lines[i].length)
      }
      return false
    }
  }
  function load(source) {
    code.value = source
    results()
    validate()
    code.scrollTop = code.scrollLeft = 0
  }
  code.oninput = () => {
    results()
    diagnostic('Rascunho alterado. Valide ou simule para conferir.')
  }
  examples.onchange = () => {
    if (!examples.value) return
    const source = examples.value === 'active' ? current.expedition.firmware.source : EXAMPLES[Number(examples.value)].source
    if (source) load(source)
    else diagnostic('O piloto de fábrica é nativo. Selecione um exemplo para começar.')
    examples.value = ''
  }
  el('check').onclick = () => validate(true)
  el('run').onclick = el('train').onclick = () => {
    if (el('edit').hidden) show('edit')
    if (!validate(true)) return
    const report = trainFirmware(code.value)
    results(report)
    show('simulation')
    diagnostic('Simulação concluída · ' + report.crafted + ' de ' + report.runs + ' percursos com fabricação.')
  }
  el('guide').onclick = () => {
    const guide = el('help')
    guide.hidden = !guide.hidden
    el('guide').setAttribute('aria-expanded', String(!guide.hidden))
    if (!guide.hidden) guide.scrollIntoView({ block: 'nearest' })
  }
  const input = el('file')
  el('import').onclick = () => input.click()
  input.onchange = async () => {
    const file = input.files[0], owner = identity
    input.value = ''
    if (!file) return
    try {
      if (file.size > LIMITS.bytes) throw new Error('Arquivo acima de 4.096 bytes.')
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      if (identity !== owner) return
      compileFirmware(text)
      load(text)
    } catch (error) {
      diagnostic(error instanceof TypeError ? 'Use um arquivo de texto UTF-8.' : error.message, true)
    }
  }
  el('export').onclick = () => {
    const content = JSON.stringify(firmwareContext(current), null, 2)
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'orbe-contexto.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    diagnostic('Contexto do firmware ativo gerado sem comentários, mensagens ou memória privada.')
  }

  function send(args) {
    if (!current?.id || sending) return
    const owner = identity
    lock(async () => {
      sending = true
      el('send').disabled = el('restore').disabled = true
      el('radio').textContent = 'Validando na estação…'
      try {
        const response = await command('firmware', args)
        if (owner !== identity) return
        sent = response.link.cursor
        radio(response.link)
      } catch (error) {
        if (owner === identity) {
          sent = undefined
          el('radio').textContent = error.message
        }
      } finally {
        sending = false
        if (owner === identity) buttons()
      }
    })
  }
  el('send').onclick = () => { if (validate(true)) send({ source: code.value }) }
  el('restore').onclick = () => send(versions.value === '0' ? { factory: true } : { version: Number(versions.value) })

  function radio(link) {
    const receipt = link?.receipts.find((r) => r.id === sent && r.op === 'firmware')
    if (!receipt) return
    el('radio').textContent = receipt.error || (receipt.status === 'recebido' ?
      'Ativação confirmada pelo orbe.' : !link.seconds ? 'Aguardando confirmação do orbe.' :
      'Firmware ' + receipt.status + '. A confirmação leva pelo menos ' +
      format(2 * link.seconds) + ' s desde o envio.')
  }
  function buttons() {
    const blocked = sending || !current?.link || !!current.ended || !!current.paused
    el('send').disabled = blocked
    el('restore').disabled = blocked || Number(versions.value) === current.expedition.firmware.version
  }
  versions.onchange = buttons
  function update(s) {
    if (!dialog.open) return
    if (!s?.id || !s.expedition || s.id + '/' + s.player !== identity) return dialog.close()
    current = s
    const { firmware: fw, metrics: m, objective } = s.expedition
    const version = fw.factory ? 'Fábrica' : 'v' + fw.version
    text('lab-active', version)
    text('lab-objective', objective)
    text('lab-info', s.paused ? 'Retome a missão para transmitir.' : '')
    const report = [
      ['route', 'Percurso', format(m.distance) + ' m'], ['solar', 'Energia', format(m.energy) + ' J'],
      ['scan', 'Descobertas', m.discoveries], ['time', 'Ocioso', format(m.idle) + ' s'],
      ['alert', 'Erros', fw.errors],
    ]
    report.forEach(([symbol, label, value], i) => {
      const entry = el('report').children[i]
      if (!entry) el('report').append(row(symbol, label, value))
      else if (entry.lastChild.textContent !== String(value)) entry.lastChild.textContent = value
    })
    text('lab-send-title', s.link.seconds ? 'Transmitir · ' + format(s.link.seconds) + ' s' : 'Transmitir')
    const key = fw.versions.map((v) => v.version).join('/') + ':' + fw.version
    if (lastVersions !== key) {
      lastVersions = key
      versions.replaceChildren(new Option('Piloto de fábrica', '0'))
      for (const v of fw.versions.slice().reverse()) versions.add(new Option('Firmware v' + v.version, String(v.version)))
      if (fw.factory && fw.versions.length) versions.selectedIndex = 1
    }
    const last = fw.history.at(-1)
    const lastKey = [last?.at, fw.version, fw.errors, fw.decisions].join('/')
    if (lastKey !== historyKey) {
      historyKey = lastKey
      const rows = fw.history.slice().reverse().map((o) =>
        format(o.at) + ' s · ' + (opNames[o.op] ?? o.op) + (o.line ? ' · linha ' + o.line : ''))
      if (fw.lastError) rows.push('Último erro · ' + fw.lastError)
      el('history').textContent = rows.join('\n') || 'O histórico começa na primeira transmissão.'
    }
    radio(s.link)
    buttons()
  }
  function open(s) {
    if (!s?.link || !s.expedition) return
    const next = s.id + '/' + s.player
    if (identity !== next) {
      identity = next
      sent = lastVersions = historyKey = undefined
      el('radio').textContent = ''
      load(s.expedition.firmware.source || EXAMPLES[0].source)
    }
    show('menu', false)
    dialog.showModal()
    update(s)
  }
  return { open, update }
}
