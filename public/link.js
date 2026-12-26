import { applyDelta } from './delta.js'
import { Playback } from './playback.js'

const $ = (id) => document.getElementById(id)
async function account(path, data) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), data ? 25000 : 5500)
  try {
    const response = await fetch('/api/' + path, {
      cache: 'no-store', method: data ? 'POST' : 'GET', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : null,
    })
    const body = await response.json()
    if (!response.ok) throw new Error(body.error || 'Estação indisponível.')
    return body
  } finally { clearTimeout(timer) }
}

export function personalLink(raw, origin) {
  let url
  try { url = new URL(raw.trim()) } catch { return }
  if (url.origin !== origin || url.username || url.password || url.pathname !== '/') return
  const params = new URLSearchParams(url.hash.slice(1))
  const recovery = params.get('recuperar')
  if (recovery && /^[\w-]{43}$/.test(recovery)) return { recovery }
  const match = params.get('orbe')?.match(/^([\w-]{3,24})\.([\w-]{24})$/)
  if (match) return { name: match[1], code: match[2] }
}

// A estação só envia os segredos no corpo do POST. Remova o fragmento
// antes de abrir o rádio e nunca guarde credenciais no localStorage.
function access(enter, world) {
  const input = $('personal'), name = $('username'), form = $('account')
  const here = location.href, params = new URLSearchParams(location.hash.slice(1))
  let invite = params.get('convite')
  let savedBinding
  const incoming = personalLink(here, location.origin)
  if (location.hash) history.replaceState(null, '', location.pathname + location.search)
  window.addEventListener('hashchange', () => {
    if (personalLink(location.href, location.origin) || new URLSearchParams(location.hash.slice(1)).has('convite'))
      location.reload()
  })
  const error = document.querySelector('#entry .error')
  $('entry').oncancel = (event) => event.preventDefault()
  const title = $('entry-title'), intro = $('entry-intro'), help = $('entry-help')
  const normal = [title.textContent, intro.textContent, help.textContent]
  function login(text = '') {
    document.body.classList.add('opening')
    error.textContent = text
    name.disabled = name.parentNode.hidden = !invite
    input.disabled = input.parentNode.hidden = Boolean(invite)
    title.textContent = invite ? 'Criar minha conta' : normal[0]
    intro.textContent = invite ? 'Escolha um nome para explorar o planeta com seu orbe.' : normal[1]
    $('access').textContent = invite ? 'Criar conta' : 'Abrir meu orbe'
    $('lost').textContent = invite ? 'Já tenho conta' : 'Perdi meu link'
    help.textContent = invite ? 'Depois do cadastro, guarde o link pessoal que abre o seu orbe.' : normal[2]
    if (!$('entry').open) $('entry').showModal()
  }
  function showLink(user, code) {
    form.hidden = true
    $('created').hidden = false
    $('new-link').value = location.origin + '/' + world + '#orbe=' + user + '.' + code
    title.textContent = 'Guarde seu link'
    intro.textContent = 'Salve este link em um lugar seguro. Quem tiver o link poderá controlar seu orbe.'
    error.textContent = ''
    $('copy-link').focus()
  }
  $('copy-link').onclick = async () => {
    const field = $('new-link')
    try {
      await navigator.clipboard.writeText(field.value)
      $('copy-link').textContent = 'Link copiado'
    } catch {
      field.type = 'text'
      field.focus()
      field.select()
      $('copy-link').textContent = 'Selecione e copie o link'
    }
  }
  $('continue').onclick = () => {
    $('new-link').value = ''
    $('new-link').type = 'password'
    $('created').hidden = true
    form.hidden = false
    enter(savedBinding)
  }
  $('lost').onclick = () => {
    if (invite) {
      invite = null
      login()
    } else {
      help.textContent = 'Se ainda tem o link de recuperação no Windows, abra-o neste aparelho. Se já o usou, peça um novo ao responsável pela estação.'
      input.focus()
    }
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if ($('access').disabled) return
    const data = invite ? { name: name.value.trim(), code: invite } : personalLink(input.value, location.origin)
    if (!data) {
      error.textContent = 'Use o link pessoal completo do seu orbe ou o link de recuperação.'
      return
    }
    $('access').disabled = $('lost').disabled = true
    try {
      const result = await account(invite ? 'register' : 'login', data)
      input.value = ''
      invite = null
      savedBinding = result.binding
      if (result.code) showLink(result.name ?? data.name, result.code)
      else enter(savedBinding)
    } catch (e) {
      error.textContent = e.name === 'AbortError' || e instanceof TypeError
        ? 'Não houve resposta. Verifique a conexão e tente de novo.' : e.message
    } finally { $('access').disabled = $('lost').disabled = false }
  }
  if (incoming) {
    invite = null
    input.value = here
    login()
    if (incoming.recovery) {
      title.textContent = 'Recuperar meu orbe'
      intro.textContent = 'Ao entrar, você receberá um novo link pessoal. O acesso anterior será encerrado.'
      $('access').textContent = 'Recuperar acesso'
    }
  } else if (invite) login()
  return { login, prompted: Boolean(incoming || invite) }
}

export function connectStation(refresh, status) {
  // Fixe o destino da aba inclusive para reenvios após suspensão no Safari.
  const world = new URLSearchParams(location.search).get('mundo') === 'nival' ? '?mundo=nival' : ''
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
  function retry(immediate = false) {
    if (!active || socket) return
    const current = ++generation
    clearTimeout(reconnect)
    document.body.classList.add('disconnected')
    status(navigator.onLine === false ? 'Sem rede. A estação vai reconectar.' : 'Reconectando à estação…')
    const backoff = Math.min(10000, 400 * 2 ** Math.min(5, attempts++)) + Math.random() * 250
    reconnect = setTimeout(async () => {
      if (current !== generation || !active) return
      if (navigator.onLine === false) return retry()
      try {
        const { connected, binding: expected } = await account('session')
        if (current !== generation || !active) return
        if (!connected) return stop('Sessão encerrada. Abra seu link pessoal para voltar.')
        if (binding && binding !== expected) return stop('A conta mudou em outra aba. Abra seu link pessoal.')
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
    retry()
  }
  function connect() {
    clearTimeout(reconnect)
    generation++
    atlas = null
    // Base de transporte privada. A tela e os comandos só leem a
    // apresentação sincronizada, nunca a ponta mais nova dos deltas.
    let state, scene
    const url = new URL('/api/radio' + world, location.href)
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
              return stop('A conta mudou em outra aba. Abra seu link pessoal para retomar o controle.')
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
      if (session.connected) enter(session.binding)
      else gate.login()
    } catch {
      active = true
      retry()
    }
  }
  return link
}
