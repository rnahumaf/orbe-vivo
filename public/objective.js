import { progress } from './journey.js'

// A meta é privada. Nunca a copie para o diário público ou para armazenamento do navegador.
const $ = (id) => document.getElementById(id)
const status = {
  planned: 'Plano pronto',
  thinking: 'Avaliando rotas',
  ready: 'Pronto',
  limit: 'Piloto local · Cota diária atingida',
  unavailable: 'Piloto local · JEV indisponível',
  offline: 'Piloto local · Sem conexão',
}

// Só use o estado que acompanha a imagem confirmada pelo rádio.
export function objectiveActivity(s) {
  const brief = s?.expedition?.jev
  if (!brief || s.waiting) return
  const { firmware } = s.expedition
  if (!firmware.factory)
    return (brief.goal ? 'Guardado' : 'Objetivo apagado') + ' · Firmware v' + firmware.version + ' ativo'
  if (s.plan?.kind === 'passagem') return s.plan.entering ? 'Entrando no abrigo' : 'Saindo do contêiner'
  const info = progress(s)
  return info.activity ?? info.title
}

export function objectivePanel({ modal, transmit }) {
  const button = $('mission-state'), dialog = $('objective'), input = $('objective-text')
  const send = $('objective-send'), save = $('objective-save')
  let brief, version, opened, current, activity, busy = false

  function refresh() {
    const local = ['limit', 'unavailable', 'offline'].includes(brief.status)
    const empty = !input.value.trim()
    const reset = empty && brief.goal
    const changed = opened !== version
    const label = $('objective-status')
    label.classList.toggle('waiting', !!version || changed)
    label.textContent = changed ? 'O piloto mudou. Reabra o objetivo.' :
      version ? 'Firmware v' + version + ' ativo · JEV em espera' :
        local ? status[brief.status] : 'JEV 1.16 · ' + status[brief.status]
    $('objective-last').textContent = version ? 'Seu programa ficará salvo.' :
      brief.home || brief.blocked || !brief.last ? activity : brief.last
    save.hidden = !version || reset || changed
    $('objective-verb').textContent = reset ? 'Restaurar objetivo padrão' : version ? 'Ativar JEV e enviar' :
      local ? 'Enviar ao piloto local' : 'Enviar objetivo'
    save.disabled = send.disabled = busy || changed || (empty && !brief.goal)
  }
  button.onclick = () => {
    if (!brief) return
    opened = version
    activity = objectiveActivity(current)
    input.value = brief.goal
    refresh()
    modal('objective')
  }
  dialog.onclose = () => { input.value = '' }
  input.oninput = refresh
  async function submit(activate) {
    if (busy || !brief || version !== opened) return
    const text = input.value.trim()
    const args = { text }
    if (activate && version && text) args.activateFrom = version
    busy = true
    refresh()
    try {
      await transmit(args, () => dialog.close())
    } finally {
      busy = false
      if (brief) refresh()
    }
  }
  send.onclick = () => submit(true)
  save.onclick = () => submit(false)
  return (s) => {
    const next = !s.waiting && s.expedition?.jev
    if (dialog.open && !next) dialog.close()
    const nextVersion = s.expedition?.firmware?.version ?? 0
    current = s
    const line = dialog.open && next ? objectiveActivity(s) : undefined
    const changed = nextVersion !== version || line !== activity || next?.status !== brief?.status ||
      next?.last !== brief?.last || next?.revision !== brief?.revision || next?.home !== brief?.home
    brief = next
    version = nextVersion
    activity = line
    if (dialog.open && changed) refresh()
  }
}
