import { DurableObject } from 'cloudflare:workers'
import { Life } from '../src/life.js'
import { Station, radioOps } from '../src/station.js'
import { streams } from '../src/stream.js'
import { codec, PlanetStore } from './storage.js'
import { failure } from './auth.js'

const STEP = 50
const INTERVAL = 15000
const BATCH = 320
const crew = (s) => [s, ...s.team]
const memory = new Set(['known', 'terreno', 'termica', 'objetos', 'path'])
const find = (s, identity) => crew(s).find((o) => o.identity === identity)

// Só estruturas conhecidas podem entrar no checkpoint da fila.
function argumentsFor(op, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Pedido inválido.')
  if (op === 'pulse') {
    if (![args.left, args.right].every((v) => Number.isInteger(v) && Math.abs(v) <= 100))
      throw new Error('Potência de roda inválida.')
    return { left: args.left, right: args.right }
  }
  if (op === 'tool') {
    const { code, program } = args
    if (typeof code !== 'string' || !code) throw new Error('Ferramenta inválida.')
    if (program == null) return { code }
    const { degrees, meters, interval, pattern } = program
    if (![degrees, meters, interval].every(Number.isInteger) || typeof pattern !== 'string')
      throw new Error('Programa inválido.')
    return { code, program: { degrees, meters, interval, pattern } }
  }
  if (op === 'voice') {
    const { text, mode, range } = args
    if (range != null && (!Number.isFinite(range.start) || !Number.isFinite(range.end)))
      throw new Error('Intervalo inválido.')
    return { text, mode, range: range && { start: range.start, end: range.end } }
  }
  return {}
}

export class Planet extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.clients = new Map()
    this.store = new PlanetStore(ctx.storage)
    this.app = new Life(this.store, undefined, '')
    const root = this.app.s
    if (root) {
      root.pause = false
      root.reason = ''
    }
    this.radio = this.app.station = new Station(this.app, undefined, codec)
    this.through = this.store.through
    this.steps = 0
    this.sent = 0
    this.nextFrame = 0
    this.metrics = env.LOCAL_METRICS === '1'
  }

  async fetch(req) {
    const session = req.headers.get('session')
    if (req.method === 'POST' && new URL(req.url).pathname === '/revoke') {
      for (const [ws, client] of this.clients) if (client.session === session) this.drop(ws, 4001)
      return new Response(null, { status: 204 })
    }
    const player = req.headers.get('player')
    if (!session || !player || req.headers.get('Upgrade') !== 'websocket') return failure('Acesso restrito.', 403)
    const expires = Number(req.headers.get('expires'))
    if (!Number.isSafeInteger(expires) || expires <= Date.now()) return failure('Entre novamente.', 401)
    // Reconexões não adiam o alarme existente. Programe a recuperação antes
    // de aceitar a primeira conexão, mesmo se o cliente cair de imediato.
    if (await this.ctx.storage.getAlarm() == null) await this.ctx.storage.setAlarm(Date.now() + INTERVAL)
    if (!this.app.s) {
      this.app.start()
      this.app.s.identity = player
      this.through = Date.now()
      this.save()
    }
    this.advance()
    const root = this.app.s
    if (!find(root, player)) {
      if (root.team.length) return failure('As duas vagas já foram ocupadas.', 409)
      this.app.join(player)
      this.save()
    }
    // O temporizador mantém a sala ativa durante a pilotagem. Use o socket
    // padrão para fechar até uma aba que só recebeu a base, sem enviar nada.
    const [browser, ws] = Object.values(new WebSocketPair())
    ws.accept()
    ws.addEventListener('message', ({ data }) => this.webSocketMessage(ws, data))
    ws.addEventListener('close', () => this.drop(ws, 1000))
    ws.addEventListener('error', () => this.drop(ws, 1011))
    const client = { player, session, expires, orb: find(root, player), stream: streams(), window: 0, requests: 0 }
    this.clients.set(ws, client)
    for (const [old, c] of this.clients) if (old !== ws && c.player === player) this.drop(old, 4002)
    this.frame(ws, client)
    this.run()
    return new Response(null, { status: 101, webSocket: browser })
  }

  save() {
    try {
      this.store.checkpoint(this.app, this.through)
    } catch (error) {
      // A janela em memória pode ter mudado durante uma transação abortada.
      // Recarregue-a do último commit antes de confirmar outra transmissão.
      this.ctx.abort('Falha ao gravar o planeta.')
      throw error
    }
    if (this.metrics) console.log(JSON.stringify({ steps: this.steps, simulated: this.app.s.t, bytes: this.store.bytes,
      writes: this.store.writes, clients: this.clients.size, sent: this.sent,
      regions: this.store.regionWrites, raw: this.store.regionInput, compressed: this.store.regionOutput,
      lagMs: Date.now() - this.through, storageBytes: this.ctx.storage.sql.databaseSize }))
  }

  advance() {
    const now = Date.now()
    // Após uma interrupção longa, drene a dívida em lotes, sem saltar colisões.
    const count = Math.min(BATCH, Math.floor((now - this.through) / STEP))
    if (count > 0) {
      this.radio.idle = !this.clients.size
      this.app.tick(count * STEP / 1000)
      this.steps += count
      this.through += count * STEP
    }
    if (this.store.priority || this.through - this.store.through >= INTERVAL) this.save()
  }

  run() {
    if (this.timer || !this.clients.size) return
    this.timer = setInterval(() => {
      this.advance()
      if (this.through < this.nextFrame) return
      this.nextFrame = this.through + 200
      for (const [ws, client] of this.clients) this.frame(ws, client)
    }, STEP)
  }
  async alarm() {
    if (!this.app.s) return
    const now = Date.now()
    const behind = now - this.through > BATCH * STEP + 1000
    await this.ctx.storage.setAlarm(now + (behind ? 250 : INTERVAL))
    this.advance()
    if (!this.clients.size && this.through > this.store.through) this.save()
    this.run()
  }

  send(ws, message) {
    try {
      const data = JSON.stringify(message)
      if (this.metrics) this.sent += Buffer.byteLength(data)
      ws.send(data)
    } catch {
      this.drop(ws, 1011)
    }
  }
  frame(ws, c) {
    if (c.expires <= Date.now()) return this.drop(ws, 4001)
    const view = this.radio.view(c.orb)
    const frame = { state: c.stream('state', 0, c.state ?? 0, view) }
    c.state = frame.state.version
    if (!view.waiting) {
      const key = [view.changed, view.ambienteEm, view.turn, view.posicaoEm, c.full].join('/')
      if (c.sceneKey !== key) {
        const map = this.radio.scene(c.orb, c.full ? 'known' : 'global', view.t)
        frame.scene = c.stream('scene', 0, c.scene ?? 0, map)
        c.scene = frame.scene.version
        c.sceneKey = key
      }
    }
    this.send(ws, frame)
  }

  webSocketMessage(ws, data) {
    const c = this.clients.get(ws)
    if (!c || c.expires <= Date.now()) return this.drop(ws, 4001)
    if (typeof data !== 'string' || data.length > 4500) return this.drop(ws, 1009)
    if (Date.now() - c.window >= 1000) { c.window = Date.now(); c.requests = 0 }
    if (++c.requests > 20) return this.drop(ws, 1008)
    let id, result
    try {
      const req = JSON.parse(data)
      if (!Number.isSafeInteger(req.id) || typeof req.path !== 'string') throw new Error('Pedido inválido.')
      id = req.id
      const url = new URL('/' + req.path, 'https://planet')
      const q = url.searchParams
      if (url.pathname === '/command') {
        const { op, serial, args, nonce, run } = req.body
        if (run !== c.orb.id || !radioOps.has(op) || typeof nonce !== 'string' || !nonce || nonce.length > 64)
          throw new Error('Comando indisponível.')
        const cursor = c.orb.transmission.cursor
        this.radio.send(c.orb, op, argumentsFor(op, args), serial, nonce, Math.max(0, Date.now() - this.through) / 1000)
        if (serial > cursor) this.save()
        result = { link: this.radio.view(c.orb).link }
      } else if (url.pathname === '/records') {
        result = this.radio.records(c.orb, Number(q.get('since') ?? -1))
      } else if (url.pathname === '/diary') {
        result = this.radio.journal(c.orb, Number(q.get('before')), q.get('channel') ?? 'conversa', Number(q.get('after')))
      } else if (url.pathname === '/mode') {
        c.full = memory.has(q.get('mode'))
        c.sceneKey = null
        this.frame(ws, c)
        result = {}
      } else throw new Error('Pedido indisponível.')
    } catch (error) {
      this.send(ws, { id, error: error instanceof SyntaxError || error instanceof TypeError ? 'Pedido inválido.' : error.message })
      return
    }
    this.send(ws, { id, result })
  }

  drop(ws, code) {
    if (!this.clients.delete(ws)) return
    try { ws.close(code) } catch {}
    if (!this.clients.size) {
      clearInterval(this.timer)
      this.timer = null
      if (this.through > this.store.through || this.store.priority) this.save()
    }
  }
}
