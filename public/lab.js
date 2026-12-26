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
  tool: 'Usar ferramenta', install: 'Ativação', error: 'Falha',
}

export function laboratory({ command, lock }) {
  const dialog = document.createElement('dialog')
  dialog.id = 'lab'
  dialog.setAttribute('aria-labelledby', 'lab-heading')
  // Só a estrutura é HTML. Código, diagnósticos e resultados são sempre texto.
  dialog.innerHTML = `
    <div class="lab-head">
      <h2 id="lab-heading">Laboratório do orbe</h2>
      <button id="lab-back" autofocus>Voltar à missão</button>
    </div>
    <div class="lab-columns">
      <article>
        <div class="lab-row">
          <h3>Firmware · Rascunho</h3>
          <select id="lab-examples" aria-label="Carregar exemplo ou versão ativa"></select>
        </div>
        <p id="lab-objective"></p>
        <textarea id="lab-code" aria-label="Código do firmware" autocapitalize="off" autocomplete="off"
          autocorrect="off" spellcheck="false" wrap="soft" rows="14"></textarea>
        <div class="lab-row lab-actions">
          <button id="lab-check">Validar</button><button id="lab-train">Simular</button>
          <button id="lab-send" class="primary">Transmitir</button>
        </div>
        <p id="lab-diagnostic" role="status"></p>
        <div class="lab-row">
          <button id="lab-guide" aria-expanded="false" aria-controls="lab-help">Guia do SDK</button>
          <button id="lab-import">Importar</button><input type="file" id="lab-file" hidden accept=".orbe,.txt,text/plain" />
          <button id="lab-export">Exportar contexto</button>
        </div>
        <pre id="lab-help" hidden></pre>
      </article>
      <article>
        <h3>Ensaio na planície</h3>
        <p>Três percursos simulados de até 90 s. O ensaio roda neste aparelho e preserva sua missão.</p>
        <table>
          <thead><tr><th>Métrica</th><th>Fábrica</th><th>Rascunho</th></tr></thead>
          <tbody></tbody>
        </table>
        <small>O ensaio usa médias por percurso e totais de descobertas, fabricações e erros.</small>
        <section class="lab-received">
          <h3 id="lab-active"></h3>
          <p id="lab-report"></p>
          <div class="lab-row">
            <select id="lab-version" aria-label="Versão para restaurar"></select>
            <button id="lab-restore">Restaurar</button>
          </div>
          <p id="lab-radio" role="status"></p>
          <details><summary>Últimas decisões a bordo</summary><p id="lab-history"></p></details>
        </section>
      </article>
    </div>`
  document.body.append(dialog)
  const el = (name) => dialog.querySelector('#lab-' + name)
  const code = el('code'), examples = el('examples'), versions = el('version')
  const baseline = trainFirmware(null)
  let current, identity, sent, lastVersions, historyKey, sending = false

  examples.add(new Option('Carregar exemplo…', ''))
  examples.add(new Option('Código ativo', 'active'))
  EXAMPLES.forEach(({ name }, i) => examples.add(new Option(name, String(i))))
  el('help').textContent = SDK
  const values = metrics.map(([key, label, unit]) => {
    const row = dialog.querySelector('tbody').insertRow()
    row.insertCell().textContent = label
    row.insertCell().textContent = format(baseline[key]) + unit
    return row.insertCell()
  })

  function diagnostic(text, error = false) {
    el('diagnostic').textContent = text
    el('diagnostic').classList.toggle('error', error)
    code.setAttribute('aria-invalid', String(error))
  }
  function results(report) {
    metrics.forEach(([key, , unit], i) => {
      values[i].textContent = report ? format(report[key]) + unit : '—'
    })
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
  el('back').onclick = () => dialog.close()
  el('check').onclick = () => validate(true)
  el('train').onclick = () => {
    if (!validate(true)) return
    const report = trainFirmware(code.value)
    results(report)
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
      'Ativação confirmada pelo orbe.' : 'Firmware ' + receipt.status + '. A confirmação leva pelo menos ' +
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
    el('active').textContent = fw.factory ? 'A bordo · Piloto de fábrica' : 'A bordo · Firmware v' + fw.version
    el('objective').textContent = objective
    el('report').textContent = [format(m.distance) + ' m', format(m.energy) + ' J', m.discoveries + ' descobertas',
      format(m.idle) + ' s ocioso', fw.errors + ' erros'].join(' · ') +
      (s.paused ? '\nRetome a missão para transmitir.' : !s.pilot.auto ? '\nAtive o piloto automático para executar o código.' : '')
    el('send').textContent = 'Transmitir · ' + format(s.link.seconds) + ' s'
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
    dialog.showModal()
    update(s)
  }
  return { open, update }
}
