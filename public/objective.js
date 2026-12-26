// A meta é privada. Nunca a copie para o diário público ou para armazenamento do navegador.
const $ = (id) => document.getElementById(id)
const status = {
  planned: 'Plano pronto',
  thinking: 'Avaliando rotas',
  ready: 'Em exploração',
  firmware: 'Firmware próprio · JEV em espera',
  limit: 'Piloto local · Cota diária atingida',
  unavailable: 'Piloto local · JEV indisponível',
  offline: 'Piloto local · Sem conexão',
}

export function objectivePanel({ modal, transmit }) {
  const button = $('mission-state'), dialog = $('objective'), input = $('objective-text')
  const send = $('objective-send')
  let brief, busy = false

  function refresh() {
    const local = ['limit', 'unavailable', 'offline', 'firmware'].includes(brief.status)
    const reset = !input.value.trim() && brief.goal
    $('objective-status').textContent = local ? status[brief.status] : 'JEV 1.16 · ' + status[brief.status]
    $('objective-last').textContent = brief.last || (brief.home ? 'Retorno à base' :
      brief.status === 'firmware' ? 'Restaure o piloto de fábrica para usar o JEV' :
        brief.goal ? 'Objetivo registrado' : 'Prospecção mineral')
    $('objective-verb').textContent = reset ? 'Restaurar objetivo padrão' : local ? 'Guardar objetivo' : 'Enviar objetivo'
    send.disabled = busy || (!input.value.trim() && !brief.goal)
  }
  button.onclick = () => {
    if (!brief) return
    input.value = brief.goal
    refresh()
    modal('objective')
  }
  dialog.onclose = () => { input.value = '' }
  input.oninput = refresh
  send.onclick = async () => {
    if (busy || !brief) return
    busy = true
    refresh()
    try {
      await transmit(input.value.trim(), () => dialog.close())
    } finally {
      busy = false
      if (brief) refresh()
    }
  }
  return (s) => {
    const next = !s.waiting && s.expedition?.jev
    if (dialog.open && !next) dialog.close()
    const changed = next?.status !== brief?.status || next?.last !== brief?.last ||
      next?.revision !== brief?.revision || next?.home !== brief?.home
    brief = next
    if (dialog.open && changed) refresh()
  }
}
