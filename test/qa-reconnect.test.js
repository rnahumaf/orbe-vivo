import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { connectStation, personalLink } from '../public/link.js'
import { memoryWindow } from '../public/atlas.js'

const origin = 'https://estacao.test'
const command = { op: 'voice', run: 1, serial: 1, nonce: 'primeira-aba', args: { text: 'Relato de ensaio' } }
const tick = async (t, ms) => {
  t.mock.timers.tick(ms)
  await setImmediate()
}

// O rádio, o relógio e os eventos de ciclo de vida são locais. Um close()
// no socket suspenso não dispara onclose até a entrega explícita do evento.
async function station(t, hash = '') {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1800000000000 })
  const sockets = [], elements = new Map(), page = new EventTarget()
  const session = { connected: true, binding: 'conta-ensaio' }
  const address = new URL(origin + '/' + hash)
  address.reload = t.mock.fn()
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, {
      textContent: '', parentNode: {}, classList: { add() {}, remove() {} }, focus() {},
      close() { this.open = false }, showModal() { this.open = true },
    })
    return elements.get(id)
  }
  class Radio {
    static OPEN = 1
    readyState = 1
    sent = []
    constructor(url, protocols) {
      this.url = url.href
      this.protocols = protocols
      sockets.push(this)
    }
    send(value) { this.sent.push(JSON.parse(value)) }
    close() { this.readyState = 3 }
    receive(msg) { this.onmessage({ data: JSON.stringify(msg) }) }
    snapshot(binding = 'conta-ensaio', waiting = false) {
      this.receive({ binding, state: { snapshot: { id: 1, sceneId: 1, player: 1, waiting } },
        ...(!waiting && { scene: { snapshot: { id: 1 } } }) })
    }
  }
  const mocks = {
    window: page, document: Object.assign(new EventTarget(), { getElementById: element,
      body: element('body'), querySelector: element, hidden: false }),
    location: address,
    history: { replaceState(state, title, url) { address.href = new URL(url, address).href } },
    navigator: { onLine: true }, WebSocket: Radio,
    fetch: async (path, options) => {
      if (path === '/api/register') {
        assert.deepEqual(JSON.parse(options.body), { name: 'trilha', code: 'cadastro' })
        return { ok: true, json: async () => ({ binding: session.binding, code: 'w'.repeat(24) }) }
      }
      assert.equal(path, '/api/session')
      return { ok: true, json: async () => ({ ...session }) }
    },
  }
  for (const [key, value] of Object.entries(mocks)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else delete globalThis[key]
    })
  }
  const link = connectStation(() => {}, () => {})
  await link.start()
  const [first] = sockets
  if (!hash) first.snapshot()
  return { sockets, first, link, element, page, session }
}

test('Nival usa o mesmo destino no cadastro, no link pessoal e na reconexão do rádio', async (t) => {
  const { sockets, element } = await station(t, '?mundo=nival&medir=1#convite=cadastro')
  assert.equal(location.hash, '')
  element('username').value = 'trilha'
  await element('account').onsubmit(new Event('submit'))
  assert.equal(element('new-link').value, origin + '/?mundo=nival#orbe=trilha.' + 'w'.repeat(24))
  element('continue').onclick()
  assert.equal(sockets[0].url, 'wss://estacao.test/api/radio?mundo=nival')
  sockets[0].snapshot()
  sockets[0].onclose({ code: 1006 })
  await tick(t, 1000)
  assert.equal(sockets[1].url, sockets[0].url)
})

test('o cadastro fixa a conta antes da primeira conexão mesmo com troca do cookie durante a cópia', async (t) => {
  const { sockets, element, session, link } = await station(t, '#convite=cadastro')
  assert.equal(location.hash, '')
  element('username').value = 'trilha'
  await element('account').onsubmit(new Event('submit'))
  assert.equal(element('new-link').value, origin + '/#orbe=trilha.' + 'w'.repeat(24))
  assert.equal(sockets.length, 0)
  session.binding = 'outra-conta'
  element('continue').onclick()
  assert.equal(element('new-link').value, '')
  assert.deepEqual(sockets[0].protocols, ['orbe.conta-ensaio'])
  // O navegador informa falha de negociação como fechamento sem resposta.
  sockets[0].onclose({ code: 1006 })
  await tick(t, 1000)
  assert.equal(sockets.length, 1)
  assert.equal(link.state, null)
  assert.match(element('#entry .error').textContent, /conta mudou/)
})

test('a troca do cookie cancela o reenvio e um novo link na mesma aba reinicia a entrada', async (t) => {
  const { first, link, sockets, session, page, element } = await station(t)
  const reply = link.request('command', command).catch((e) => e)
  first.onclose({ code: 1006 })
  session.binding = 'outra-conta'
  await tick(t, 1000)
  assert.equal(sockets.length, 1)
  assert.ok(await reply instanceof Error)
  assert.ok(element('entry').open)
  assert.match(element('#entry .error').textContent, /conta mudou/)
  location.hash = '#mapa'
  page.dispatchEvent(new Event('hashchange'))
  assert.equal(location.reload.mock.callCount(), 0)
  location.hash = '#orbe=trilha.' + 'w'.repeat(24)
  page.dispatchEvent(new Event('hashchange'))
  assert.equal(location.reload.mock.callCount(), 1)
})

test('uma base de outra sala na mesma vaga não recebe a mensagem pendente da aba anterior', async (t) => {
  const { first, link, sockets } = await station(t)
  const reply = link.request('command', command).catch((e) => e)
  first.onclose({ code: 1006 })
  await tick(t, 1000)
  const next = sockets[1]
  next.snapshot('conta-normal')
  assert.equal(next.sent.some((o) => o.path === 'command'), false)
  assert.ok(await reply instanceof Error)
})

test('um socket aberto ainda sem identificação não aceita comandos do jogador anterior', async (t) => {
  const { first, link, sockets } = await station(t)
  first.onclose({ code: 1006 })
  await tick(t, 1000)
  const next = sockets[1]
  const reply = link.request('command', command).catch((e) => e)
  assert.equal(next.sent.length, 0)
  next.snapshot('conta-normal')
  assert.ok(await reply instanceof Error)
})

test('ao voltar à página, um 4002 atrasado impede que a aba antiga reassuma o controle', async (t) => {
  const { first, page, sockets, element } = await station(t)
  first.readyState = 3
  page.dispatchEvent(new Event('pageshow'))
  first.onclose({ code: 4002 })
  await tick(t, 12000)
  assert.equal(sockets.length, 1)
  assert.ok(element('entry').open)
  assert.match(element('#entry .error').textContent, /Outro dispositivo/)
})

test('retomada sem onclose descarta mapa antigo e repete uma vez o comando da mesma conta', async (t) => {
  const { first, link, sockets, page } = await station(t)
  const reply = link.request('command', command)
  navigator.onLine = false
  page.dispatchEvent(new Event('offline'))
  await tick(t, 5000)
  assert.equal(sockets.length, 1)
  navigator.onLine = true
  for (const type of ['online', 'pageshow']) page.dispatchEvent(new Event(type))
  await tick(t, 1000)
  assert.equal(sockets.length, 2)
  const next = sockets[1]
  next.snapshot('conta-ensaio', true)
  assert.equal(link.scene, null)
  assert.deepEqual(next.sent, first.sent)
  assert.equal(next.sent.length, 1)
  const id = first.sent[0].id
  first.receive({ id, result: 'antigo' })
  next.receive({ id, result: 'novo' })
  assert.equal(await reply, 'novo')
})

test('ao sair de suspensão sem eventos de rede, o rádio substitui a conexão silenciosa uma vez', async (t) => {
  const { first, page, sockets, link } = await station(t)
  document.hidden = true
  t.mock.timers.setTime(Date.now() + 45000)
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  page.dispatchEvent(new Event('pageshow'))
  await tick(t, 1000)
  assert.equal(sockets.length, 2)
  assert.equal(first.readyState, 3)
  sockets[1].snapshot()
  first.snapshot('conta-antiga', true)
  assert.equal(link.state.waiting, false)
  assert.equal(link.scene.id, 1)
})

test('links pessoais aceitam apenas o fragmento de uma URL local sem credenciais na origem', () => {
  const grant = 'z'.repeat(43), code = 'w'.repeat(24)
  const path = '/#orbe=trilha.' + code
  assert.deepEqual(personalLink(origin + path, origin), { name: 'trilha', code })
  assert.deepEqual(personalLink(origin + '/#recuperar=' + grant, origin), { recovery: grant })
  for (const url of [origin + '.test' + path, 'https://pessoa@estacao.test' + path, origin + '/outra' + path,
    origin + '/?orbe=trilha.' + code, origin + path + 'w', origin + '/#recuperar=' + grant.slice(1)])
    assert.equal(personalLink(url, origin), undefined)
})

test('uma consulta antiga do atlas não bloqueia a nova missão nem reaparece depois da troca de aba', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1800000000000 })
  const requests = []
  let paints = 0
  const atlas = memoryWindow(() => new Promise((resolve) => requests.push(resolve)), () => paints++)
  const body = { x: 160, y: 150 }
  const draw = (id, mode = 'known') => atlas.view({ id }, { id, body, t: 1 }, mode, body, 240)
  draw(1)
  await tick(t, 10)
  assert.equal(requests.length, 1)
  draw(1, 'visor')
  atlas.reset()
  draw(2)
  await tick(t, 2000)
  assert.equal(requests.length, 2)
  requests[1]({ known: { nova: {} }, seen: {} })
  await setImmediate()
  requests[0]({ known: { antiga: {} }, seen: {} })
  await setImmediate()
  assert.equal(paints, 1)
  assert.deepEqual(draw(2).known, { nova: {} })
  assert.equal(draw(2, 'visor').known, undefined)
})
