import { applyDelta } from './delta.js'

const $ = (id) => document.getElementById(id)
async function account(path, data) {
  const response = await fetch('/api/' + path, {
    cache: 'no-store', method: data ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : null,
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error || 'Estação indisponível.')
  return body
}

export function connectStation(refresh, status) {
  let socket, reconnect, attempts = 0, counter = 0, active = false, watchdog, last = 0
  const pending = new Map()
  const link = { request, start, state: null, scene: null, mode: 'global' }
  function issue(item) {
    socket.send(item.data)
    clearTimeout(item.timer)
    item.timer = setTimeout(() => {
      if (pending.has(item.id)) socket.close(4000)
    }, 8000)
  }
  function request(path, body) {
    return new Promise((resolve, reject) => {
      if (!active || socket?.readyState !== WebSocket.OPEN) return reject(new Error('Reconectando à estação…'))
      const id = ++counter
      const item = { id, resolve, reject, data: JSON.stringify({ id, path, body }), command: path === 'command' }
      pending.set(id, item)
      issue(item)
    })
  }
  function login(text = '') {
    active = false
    document.body.classList.add('opening')
    document.querySelector('#entry .error').textContent = text
    if (!$('entry').open) $('entry').showModal()
  }
  function connect() {
    clearTimeout(reconnect)
    active = true
    const url = new URL('/api/radio', location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = socket = new WebSocket(url)
    last = Date.now()
    clearInterval(watchdog)
    watchdog = setInterval(() => {
      if (Date.now() - last > 9000) ws.close(4000)
    }, 2000)
    ws.onmessage = (event) => {
      if (ws !== socket) return
      last = Date.now()
      try {
        const msg = JSON.parse(event.data)
        if (msg.state) {
          link.state = applyDelta(link.state, msg.state)
          if (msg.scene) link.scene = applyDelta(link.scene, msg.scene)
          if (msg.state.snapshot) {
            attempts = 0
            document.body.classList.remove('opening', 'disconnected')
            status('')
            // A confirmação pode ter se perdido após o commit. Reenvie o
            // mesmo serial e identificador, nunca uma segunda ação.
            for (const item of pending.values()) if (item.command) issue(item)
            if (!['global', 'visor'].includes(link.mode))
              request('mode?mode=' + link.mode).catch(() => {})
          }
          refresh()
          return
        }
        const item = pending.get(msg.id)
        if (!item) return
        clearTimeout(item.timer)
        pending.delete(item.id)
        if (msg.error) item.reject(new Error(msg.error))
        else item.resolve(msg.result)
      } catch { ws.close(4000) }
    }
    ws.onclose = async (event) => {
      if (ws !== socket) return
      clearInterval(watchdog)
      if (!active) return
      const ended = [4001, 4002].includes(event.code)
      for (const item of pending.values()) {
        clearTimeout(item.timer)
        if (item.command && !ended) continue
        pending.delete(item.id)
        item.reject(new Error('Conexão interrompida.'))
      }
      if (ended) return login(event.code === 4002 ? 'Outro dispositivo assumiu o controle.' : 'Sessão encerrada.')
      document.body.classList.add('disconnected')
      status('Reconectando à estação…')
      try {
        if (!(await account('session')).connected) return login('Entre novamente.')
      } catch {}
      if (active) reconnect = setTimeout(connect, Math.min(10000, 500 * 2 ** Math.min(5, attempts++)) + Math.random() * 250)
    }
  }
  function enter() {
    if (link.state) return location.reload()
    $('entry').close()
    $('new-code').value = ''
    $('passcode').value = ''
    $('account').hidden = false
    $('created').hidden = true
    document.body.classList.remove('opening')
    status('Conectando à estação…')
    connect()
  }
  async function start() {
    $('logout').hidden = false
    $('entry').oncancel = (event) => event.preventDefault()
    $('continue').onclick = enter
    $('new-code').onclick = () => $('new-code').select()
    $('account').onsubmit = async (event) => {
      event.preventDefault()
      const register = event.submitter === $('register')
      const buttons = $('account').querySelectorAll('button')
      for (const button of buttons) button.disabled = true
      try {
        const result = await account(register ? 'register' : 'login', {
          name: $('username').value.trim(), code: $('passcode').value.trim(),
        })
        $('passcode').value = ''
        if (!register) return enter()
        $('account').hidden = true
        $('created').hidden = false
        $('new-code').value = result.code
        $('new-code').select()
        document.querySelector('#entry .error').textContent = ''
      } catch (error) { login(error.message) }
      finally { for (const button of buttons) button.disabled = false }
    }
    $('logout').onclick = async () => {
      try {
        await account('logout', {})
        active = false
        socket?.close()
        location.reload()
      } catch { status('Não foi possível encerrar a sessão. Tente sair novamente.') }
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && active && Date.now() - last > 8000) socket?.close(4000)
    })
    try {
      if ((await account('session')).connected) enter()
      else login()
    } catch { login('Estação indisponível. Tente entrar novamente.') }
  }
  return link
}
