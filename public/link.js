import { applyDelta } from './delta.js'
import { Playback } from './playback.js'

import { access, account } from './account.js'
export { personalLink } from './account.js'

const $ = (id) => document.getElementById(id)
export function connectStation(refresh, status) {
  // Fixe o destino da aba inclusive para reenvios após suspensão no Safari.
  const target = new URLSearchParams(location.search).get('mundo')
  const world = target === 'original' || target === 'nival' ? '?mundo=' + target : ''
  let socket, reconnect, attempts = 0, counter = 0, active = false, watchdog, last = 0, generation = 0, gate
  let binding, confirmed, previous, atlas
  const pending = new Map()
  const link = { request, start, state: null, scene: null, mode: 'global' }
  const playback = new Playback((state, scene = link.scene) => {
    link.state = state
    link.scene = scene
    refresh()
  })
  function issue(item) {
    clearTimeout(item.timer)
    const ws = socket
    try { ws.send(item.data) } catch { return disconnected(ws) }
    item.timer = setTimeout(() => {
      if (pending.has(item.id)) disconnected(ws)
    }, 8000)
  }
  async function request(path, body) {
    if ((path.startsWith('records?') || path.startsWith('atlas?')) && Number.isFinite(link.state?.t))
      path += '&at=' + link.state.t
    if (!path.startsWith('atlas?')) return exchange(path, body)
    const base = atlas, ws = socket
    const packet = await exchange(path + '&since=' + (base?.version ?? 0))
    if (ws !== socket) throw new Error('Conexão interrompida.')
    if (packet.known) return packet
    const snapshot = applyDelta(base?.snapshot, packet)
    if ((atlas?.version ?? 0) < packet.version) atlas = { version: packet.version, snapshot }
    return snapshot
  }
  function exchange(path, body) {
    return new Promise((resolve, reject) => {
      if (!active || socket !== confirmed || socket?.readyState !== WebSocket.OPEN)
        return reject(new Error('Reconectando à estação…'))
      const id = ++counter
      const item = { id, resolve, reject, data: JSON.stringify({ id, path, body }), command: path === 'command' }
      pending.set(id, item)
      issue(item)
    })
  }
  function clearPending(ended) {
    for (const item of pending.values()) {
      clearTimeout(item.timer)
      if (item.command && !ended) continue
      pending.delete(item.id)
      item.reject(new Error('Conexão interrompida.'))
    }
  }
  function stop(text) {
    playback.reset()
    active = false
    generation++
    clearTimeout(reconnect)
    clearInterval(watchdog)
    clearPending(true)
    const old = socket
    previous = confirmed = socket = null
    old?.close()
    if (text) gate.login(text)
  }
  function retry(immediate = false, occupied = false) {
    if (!active || socket) return
    const current = ++generation
    clearTimeout(reconnect)
    document.body.classList.add('disconnected')
    status(occupied ? 'Todos os orbes ativos estão conectados. Aguardando uma vaga em Nival…' : navigator.onLine === false ? 'Sem rede. A estação vai reconectar.' : 'Reconectando à estação…')
    const backoff = occupied ? 10000 : Math.min(10000, 400 * 2 ** Math.min(5, attempts++)) + Math.random() * 250
    reconnect = setTimeout(async () => {
      if (current !== generation || !active) return
      if (navigator.onLine === false) return retry()
      try {
        const { connected, binding: expected } = await account('session')
        if (current !== generation || !active) return
        if (!connected) return stop('Sessão encerrada. Entre novamente.')
        if (binding && binding !== expected) return stop('A conta mudou em outra aba. Entre novamente.')
        binding = expected
        connect()
      } catch { if (current === generation) retry() }
    }, immediate ? 0 : backoff)
  }
  function disconnected(ws, code) {
    if (!active) return
    const ended = code === 4001 || code === 4002
    if (socket !== ws) {
      if (ended && ws === previous && !confirmed)
        stop(code === 4002 ? 'Outro dispositivo assumiu o controle.' : 'Sessão encerrada.')
      return
    }
    // No Safari, close pode só ser entregue depois de a página voltar do
    // segundo plano. Desvincule agora e ignore qualquer evento atrasado.
    previous = ws
    playback.reset()
    confirmed = socket = null
    clearInterval(watchdog)
    if (ws.readyState <= WebSocket.OPEN) ws.close(4000)
    if (ended)
      return stop(code === 4002 ? 'Outro dispositivo assumiu o controle.' : 'Sessão encerrada.')
    clearPending(false)
    retry(false, code === 4013)
  }
  function connect() {
    clearTimeout(reconnect)
    generation++
    atlas = null
    // Base de transporte privada. A tela e os comandos só leem a
    // apresentação sincronizada, nunca a ponta mais nova dos deltas.
    let state, scene
    const url = new URL('/api/radio' + (world || '?mundo=nival'), location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    let ws
    try { ws = socket = new WebSocket(url, binding ? ['orbe.' + binding] : []) } catch { return retry() }
    last = Date.now()
    clearInterval(watchdog)
    watchdog = setInterval(() => {
      if (Date.now() - last > 9000) disconnected(ws)
    }, 1500)
    ws.onmessage = (event) => {
      if (ws !== socket) return
      last = Date.now()
      try {
        const msg = JSON.parse(event.data)
        if (msg.state) {
          if (msg.state.snapshot) {
            if (typeof msg.binding !== 'string' || !msg.binding)
              return stop('Não foi possível confirmar o orbe. Recarregue a estação.')
            if (binding && binding !== msg.binding)
              return stop('A conta mudou em outra aba. Entre novamente.')
            binding = msg.binding
            previous = null
            confirmed = ws
            playback.reset()
            if (!msg.scene) scene = null
          }
          state = applyDelta(state, msg.state)
          if (msg.scene) scene = applyDelta(scene, msg.scene)
          if (msg.state.snapshot) {
            attempts = 0
            document.body.classList.remove('opening', 'disconnected')
            status('')
            for (const item of pending.values()) if (item.command) issue(item)
            if (!['global', 'visor', 'known'].includes(link.mode))
              request('mode?mode=' + link.mode).catch(() => {})
          }
          playback.push(state, scene, msg.motion)
          return
        }
        const item = pending.get(msg.id)
        if (!item) return
        clearTimeout(item.timer)
        pending.delete(item.id)
        if (msg.error) item.reject(new Error(msg.error))
        else {
          if (item.command && msg.result?.link?.receipts) msg.result.link = playback.command(msg.result.link)
          item.resolve(msg.result)
        }
      } catch { disconnected(ws) }
    }
    ws.onclose = (event) => disconnected(ws, event.code)
  }
  function enter(expected) {
    if (link.state) return location.reload()
    binding = expected
    $('entry').close()
    document.body.classList.remove('opening')
    active = true
    status('Conectando à estação…')
    connect()
  }
  async function start() {
    gate = access(enter, world)
    $('logout').hidden = false
    $('logout').onclick = async () => {
      try {
        await account('logout', {})
        stop()
        location.reload()
      } catch { status('Não foi possível encerrar a sessão. Tente sair novamente.') }
    }
    function resume() {
      if (!active || document.hidden) return
      if (socket && (socket.readyState > WebSocket.OPEN || Date.now() - last > 7500)) disconnected(socket)
      if (!socket) retry(true)
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('pageshow', resume)
    window.addEventListener('online', resume)
    window.addEventListener('offline', () => { if (socket) disconnected(socket) })
    if (gate.prompted) return
    try {
      const session = await account('session')
      if (session.connected) gate.ready(session)
      else gate.login()
    } catch {
      active = true
      retry()
    }
  }
  return link
}
