import { DurableObject } from 'cloudflare:workers'
import { Life } from '../src/life.js'
import { LIMITS } from '../public/firmware.js'
import { Station, radioOps } from '../src/station.js'
import { streams } from '../src/stream.js'
import { codec, PlanetStore } from './storage.js'
import { failure, radioBinding } from './auth.js'

const STEP = 50
const INTERVAL = 15000
const OFFLINE = 60000
const BATCH = (OFFLINE + 1000) / STEP
const ONLINE_BATCH = 32
// 4 KiB de fonte podem ocupar seis vezes mais no JSON com escapes Unicode.
const MAX_FRAME = 6 * LIMITS.bytes + 1024
const TRIAL_LIMIT = 3 * 3600000
// O limite é de simulação simultânea. Um cadastro não ocupa vaga permanente.
export const ACTIVE_ORBS = 12
const crew = (s) => [s, ...s.team]
// Os sensores usam a superfície e os alvos do pacote. Só a trilha e
// os clientes antigos da tela de memória precisam das observações completas.
const memory = new Set(['known', 'path'])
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
    if (typeof code !== 'string' || !code || code.length > 256) throw new Error('Ferramenta inválida.')
    if (program == null) return { code }
    const { degrees, meters, interval, pattern } = program
    if (![degrees, meters, interval].every(Number.isInteger) || typeof pattern !== 'string' || pattern.length > 32)
      throw new Error('Programa inválido.')
    return { code, program: { degrees, meters, interval, pattern } }
  }
  if (op === 'firmware') {
    if (Object.keys(args).length !== 1) throw new Error('Envie um único programa ou uma versão.')
    if (args.factory === true) return { factory: true }
    if (Number.isSafeInteger(args.version) && args.version > 0) return { version: args.version }
    if (typeof args.source !== 'string' || Buffer.byteLength(args.source) > LIMITS.bytes)
      throw new Error('Envie um programa de até ' + LIMITS.bytes + ' bytes.')
    // Station valida a linguagem antes de reservar a posição na fila.
    return { source: args.source }
  }
  if (op === 'auto' || op === 'brake') return {}
  throw new Error('Comando indisponível.')
}

export class Planet extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.clients = new Map()
    this.store = new PlanetStore(ctx.storage)
    this.app = new Life(this.store)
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
    const player = req.headers.get('player')
    const { pathname } = new URL(req.url)
    if (req.method === 'POST' && pathname === '/revoke-player') {
      const keep = req.headers.get('keep')
      if (!player?.trim() || !keep?.trim()) return failure('Acesso restrito.', 403)
      for (const [ws, client] of this.clients)
        if (client.player === player && client.session !== keep) this.drop(ws, 4001)
      return new Response(null, { status: 204 })
    }
    if (req.method === 'POST' && pathname === '/revoke') {
      for (const [ws, client] of this.clients) if (client.session === session) this.drop(ws, 4001)
      return new Response(null, { status: 204 })
    }
    if (req.method !== 'GET' || pathname !== '/radio' || !session || !player || req.headers.get('Upgrade') !== 'websocket')
      return failure('Acesso restrito.', 403)
    const expires = Number(req.headers.get('expires'))
    if (!Number.isSafeInteger(expires) || expires <= Date.now()) return failure('Entre novamente.', 401)
    const trial = req.headers.get('trial-until')
    if (trial != null && (!Number.isSafeInteger(Number(trial)) || Number(trial) > Date.now() + TRIAL_LIMIT))
      return failure('Prazo inválido.', 403)
    if (this.app.s && (trial != null) !== (this.store.trialUntil != null)) return failure('Sala inválida.', 403)
    if (this.expired()) {
      await this.stopTrial()
      return failure('Sala encerrada.', 410)
    }
    if (trial != null && Number(trial) <= Date.now()) return failure('Sala encerrada.', 410)
    // Reconexões não adiam o alarme existente. Programe a recuperação antes
    // de aceitar a primeira conexão, mesmo se o cliente cair de imediato.
    if (await this.ctx.storage.getAlarm() == null)
      await this.ctx.storage.setAlarm(Math.min(Date.now() + INTERVAL, this.store.trialUntil ?? Number(trial ?? Infinity)))
    if (!this.app.s) {
      this.app.start()
      this.app.s.identity = player
      if (trial != null) this.store.trialUntil = Number(trial)
      this.through = Date.now()
      this.save()
    }
    const root = this.app.s
    const existing = find(root, player)
    const shared = req.headers.get('public-world') === 'nival' && trial == null
    if (!existing || existing.standby) {
      if (!shared && root.team.length) return failure('As duas vagas já foram ocupadas.', 409)
      // Uma chegada não pode retroagir ao último alarme e concorrer por
      // uma amostra minutos antes de a segunda expedição desembarcar.
      const entered = Date.now()
      this.advance()
      if (entered - this.through >= STEP)
        return failure('A estação está recuperando a simulação. Tente novamente.', 503)
      if (!this.admit(player, shared)) {
        const [browser, ws] = Object.values(new WebSocketPair())
        ws.accept()
        ws.close(4013, 'Nival ocupado')
        const protocol = req.headers.get('Sec-WebSocket-Protocol')
        return new Response(null, { status: 101, webSocket: browser,
          headers: protocol ? { 'Sec-WebSocket-Protocol': protocol } : {} })
      }
    }
    // O temporizador mantém a sala ativa durante a pilotagem. Use o socket
    // padrão para fechar até uma aba que só recebeu a base, sem enviar nada.
    const [browser, ws] = Object.values(new WebSocketPair())
    ws.accept()
    ws.addEventListener('message', ({ data }) => this.webSocketMessage(ws, data))
    ws.addEventListener('close', () => this.drop(ws, 1000))
    ws.addEventListener('error', () => this.drop(ws, 1011))
    const client = { player, session, expires, orb: find(root, player),
      stream: streams({ immutableScenes: true }), full: false, window: 0, requests: 0 }
    this.clients.set(ws, client)
    for (const [old, c] of this.clients) if (old !== ws && c.player === player) this.drop(old, 4002)
    this.frame(ws, client)
    this.run()
    const protocol = req.headers.get('Sec-WebSocket-Protocol')
    return new Response(null, { status: 101, webSocket: browser,
      headers: protocol ? { 'Sec-WebSocket-Protocol': protocol } : {} })
  }

  admit(player, shared) {
    const members = crew(this.app.s)
    const known = members.find((orb) => orb.identity === player)
    if (known && !known.standby) return true
    const active = members.filter((orb) => !orb.standby)
    let retiring
    if (shared && active.length >= ACTIVE_ORBS) {
      const online = new Set([...this.clients.values()].map((c) => c.player))
      retiring = active.filter((orb) => !online.has(orb.identity))
        .sort((a, b) => (a.offlineAt ?? 0) - (b.offlineAt ?? 0) || a.player - b.player)[0]
      if (!retiring) return false
    }
    try {
      if (known) this.store.resume(known, this.radio)
      else this.app.join(player, shared ? Infinity : undefined)
      if (retiring) this.store.suspend(retiring, this.radio)
    } catch (error) {
      this.ctx.abort('Falha ao admitir a expedição.')
      throw error
    }
    this.save()
    return true
  }

  expired() {
    return this.store.trialUntil != null && Date.now() >= this.store.trialUntil
  }
  async stopTrial() {
    if (!this.expired()) return
    for (const ws of this.clients.keys()) this.drop(ws, 4001)
    await this.ctx.storage.deleteAlarm()
    if (this.store.trialUntil != null) await this.ctx.storage.deleteAll()
  }

  counters() {
    return { steps: this.steps, simulated: this.app.s.t, bytes: this.store.bytes,
      writes: this.store.writes, clients: this.clients.size, sent: this.sent,
      regionWrites: this.store.regionWrites, regions: this.store.regionWrites,
      raw: this.store.regionInput, compressed: this.store.regionOutput,
      lagMs: Date.now() - this.through, storageBytes: this.ctx.storage.sql.databaseSize }
  }

  save() {
    const previous = this.store.writes + this.store.regionWrites
    try {
      this.store.checkpoint(this.app, this.through)
    } catch (error) {
      // A janela em memória pode ter mudado durante uma transação abortada.
      // Recarregue-a do último commit antes de confirmar outra transmissão.
      this.ctx.abort('Falha ao gravar o planeta.')
      throw error
    }
    if (this.metrics) console.log(JSON.stringify({ ...this.counters(),
      checkpointRows: this.store.writes + this.store.regionWrites - previous }))
  }

  advance() {
    const now = Date.now()
    // Após uma interrupção longa, drene a dívida em lotes, sem saltar colisões.
    const debt = Math.floor((now - this.through) / STEP)
    const count = Math.min(this.clients.size ? ONLINE_BATCH : BATCH, debt)
    if (count > 0) {
      this.radio.idle = !this.clients.size || debt > ONLINE_BATCH
      this.app.tick(count * STEP / 1000)
      this.steps += count
      this.through += count * STEP
    }
    if (this.store.priority || this.through - this.store.through >= INTERVAL) this.save()
  }

  run() {
    if (this.timer || !this.clients.size) return
    this.timer = setInterval(() => {
      if (this.expired()) return this.ctx.waitUntil(this.stopTrial())
      this.advance()
      if (Date.now() < this.nextFrame) return
      this.nextFrame = Date.now() + 200
      for (const [ws, client] of this.clients) this.frame(ws, client)
    }, STEP)
  }
  async alarm() {
    if (!this.app.s) return
    if (this.expired()) return this.stopTrial()
    const now = Date.now()
    const behind = !this.clients.size && now - this.through > BATCH * STEP + 1000
    // O temporizador de 50 ms só existe enquanto há clientes. Com a sala
    // vazia, um alarme agrupa um minuto sem aumentar o passo da física.
    const interval = behind ? 250 : this.clients.size ? INTERVAL : OFFLINE
    if (this.metrics && !this.clients.size) console.log('alarme sem clientes')
    await this.ctx.storage.setAlarm(Math.min(now + interval, this.store.trialUntil ?? Infinity))
    if (this.clients.size) return this.run()
    this.advance()
    if (this.through > this.store.through) this.save()
  }

  send(ws, message) {
    try {
      const data = JSON.stringify(message)
      if (this.metrics || this.store.trialUntil != null) this.sent += Buffer.byteLength(data)
      ws.send(data)
    } catch {
      this.drop(ws, 1011)
    }
  }
  view(orb) {
    const view = this.radio.view(orb)
    // Na reconexão, a primeira imagem pode preceder o processamento dos
    // lotes. A idade inclui o relógio que falta simular, sem adiantar recibos.
    const lag = Date.now() - this.through
    if (lag >= STEP && view.link.age != null) {
      view.link.age = Math.round((view.link.age + lag / 1000) * 100) / 100
      if (lag > 1000 && view.link.signal !== 'Sinal interrompido') view.link.signal = 'Recuperando simulação'
    }
    return view
  }
  frame(ws, c) {
    if (c.expires <= Date.now()) return this.drop(ws, 4001)
    const view = this.view(c.orb)
    const frame = { state: c.stream('state', 0, c.state ?? 0, view) }
    // Outra aba pode trocar o cookie antes da retomada do navegador.
    // O vínculo associa a base ao titular sem expor sua sessão.
    if (frame.state.snapshot) frame.binding = radioBinding(c.player)
    c.state = frame.state.version
    if (!view.waiting) {
      const motion = frame.state.snapshot ? undefined : this.radio.motion(c.orb, c.at)
      if (motion !== undefined) frame.motion = motion
      c.at = view.t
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
    if (this.expired()) return this.ctx.waitUntil(this.stopTrial())
    const c = this.clients.get(ws)
    if (!c || c.expires <= Date.now()) return this.drop(ws, 4001)
    if (typeof data !== 'string' || data.length > MAX_FRAME || Buffer.byteLength(data) > MAX_FRAME)
      return this.drop(ws, 1009)
    if (Date.now() - c.window >= 1000) { c.window = Date.now(); c.requests = 0 }
    if (++c.requests > 20) return this.drop(ws, 1008)
    let id, result
    try {
      const req = JSON.parse(data)
      if (!Number.isSafeInteger(req.id) || typeof req.path !== 'string') throw new Error('Pedido inválido.')
      id = req.id
      if (data.length > 4500 && req.body?.op !== 'firmware') throw new Error('Pedido muito grande.')
      const url = new URL('/' + req.path, 'https://planet')
      const q = url.searchParams
      const at = Math.min(c.at ?? -1, Number(q.get('at') ?? Infinity))
      if (url.pathname === '/command') {
        const { op, serial, args, nonce, run } = req.body
        if (run !== c.orb.id || !radioOps.has(op) || typeof nonce !== 'string' || !nonce || nonce.length > 64)
          throw new Error('Comando indisponível.')
        const cursor = c.orb.transmission.cursor
        this.radio.send(c.orb, op, argumentsFor(op, args), serial, nonce, Math.max(0, Date.now() - this.through) / 1000)
        if (serial > cursor) this.save()
        result = { link: this.view(c.orb).link }
      } else if (url.pathname === '/records') {
        result = this.radio.records(c.orb, Number(q.get('since') ?? -1), at)
      } else if (url.pathname === '/atlas') {
        const now = Date.now()
        c.atlas = (c.atlas ?? []).filter((at) => now - at < 1000)
        if (c.atlas.length >= 2) throw new Error('Aguarde para consultar o mapa.')
        c.atlas.push(now)
        const x = Number(q.get('x')), y = Number(q.get('y')), radius = Number(q.get('radius') ?? 2)
        if (!q.get('x')?.trim() || !q.get('y')?.trim() || !Number.isFinite(x) || !Number.isFinite(y) ||
            !Number.isInteger(radius) || radius < 0 || radius > 3) throw new Error('Janela de memória inválida.')
        result = this.radio.atlas(c.orb, { x, y, radius }, at)
        if (q.has('since')) result = c.stream('atlas', 0, q.get('since'), result)
      } else if (url.pathname === '/metrics' && this.store.trialUntil != null) {
        result = { ...this.counters(), t: this.radio.packet(c.orb)?.view.t ?? null }
        try {
          const { heapUsed, arrayBuffers } = process.memoryUsage()
          if (heapUsed > 0) Object.assign(result, { heapUsed, arrayBuffers })
        } catch {}
      } else if (url.pathname === '/diary') {
        result = this.radio.journal(c.orb, Number(q.get('before')), q.get('channel') ?? 'conversa', Number(q.get('after')))
      } else if (url.pathname === '/mode') {
        const full = memory.has(q.get('mode'))
        if (full !== c.full) {
          c.full = full
          c.sceneKey = null
          this.frame(ws, c)
        }
        result = {}
      } else throw new Error('Pedido indisponível.')
    } catch (error) {
      this.send(ws, { id, error: error instanceof SyntaxError || error instanceof TypeError ? 'Pedido inválido.' : error.message })
      return
    }
    this.send(ws, { id, result })
  }

  drop(ws, code) {
    const client = this.clients.get(ws)
    if (!client || !this.clients.delete(ws)) return
    client.orb.offlineAt = this.app.s.t
    try { ws.close(code) } catch {}
    if (!this.clients.size) {
      clearInterval(this.timer)
      this.timer = null
      if (this.through > this.store.through || this.store.priority) this.save()
    }
  }
}
