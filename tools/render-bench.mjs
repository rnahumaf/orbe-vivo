// Reproduza a mesma travessia da oficina em duas versões da câmera.
// As entradas vêm do motor local em memória. O ensaio não toca em contas.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { serve } from '../server.js'
import { act } from '../src/body.js'
import { streams } from '../src/stream.js'

const playwright = createRequire(import.meta.url)(process.env.ORBE_PLAYWRIGHT || 'playwright-core')
const [base = 'f61f44a', engine = 'webkit', modes = 'global,visor', versions = 'before,after'] = process.argv.slice(2)
if (!/^[a-f0-9]{7,40}$/i.test(base)) throw new Error('Use o hash do commit de referência.')
const folder = process.env.ORBE_EVIDENCE
if (folder) mkdirSync(folder, { recursive: true })

async function route() {
  const service = await serve({ port: 0, demonstration: 'oficina' })
  const life = service.app, send = streams(), packets = []
  try {
    life.start()
    const s = life.s
    s.body.angle = 0.7
    let motion = []
    for (let ms = 0; ms <= 17000; ms += 50) {
      if (ms % 1000 === 0) act(s, { ato: 'pulso', left: 60, right: ms < 12000 ? 59 : -60 }, life.emit)
      if (ms % 1000 === 0 || (ms > 5000 && ms < 12000 && ms % 200 === 0)) {
        const state = life.view(true, s)
        const scene = send('scene', 1, packets.length, life.scene(s, 'known'))
        packets.push(JSON.parse(JSON.stringify({ ms, state, scene, motion })))
        motion = []
      } else {
        const p = s.body
        motion.push([s.t, p.x, p.y, p.z, p.angle, p.spinL, p.spinR, p.pitch, p.roll])
      }
      life.tick(0.05)
    }
    return packets
  } finally { await service.close() }
}

const packets = await route()
const desktop = engine === 'chrome'
const cache = new Map()
const server = createServer((req, res) => {
  const path = req.url.match(/^\/(before|after)\/(?:([\w-]+\.js|materials\/[\w-]+\.jpg))?$/)
  if (!path) return res.writeHead(404).end()
  const [, version, name] = path
  if (!name) return res.writeHead(200, { 'Content-Type': 'text/html' }).end(
    '<!doctype html><meta name="viewport" content="width=device-width"><link rel="icon" href="data:,"><style>canvas {position:absolute;top:0;left:0;' +
    (desktop ? 'width:1920px;height:1080px' : 'width:388px;height:324px') +
    '}</style><body><canvas id="view-gl"></canvas><canvas id="view"></canvas>')
  const jpg = name.endsWith('jpg')
  if (!cache.has(req.url)) cache.set(req.url, version === 'before' && !jpg
    ? execFileSync('git', ['show', base + ':public/' + name], { windowsHide: true })
    : readFileSync(new URL('../public/' + name, import.meta.url)))
  res.writeHead(200, { 'Content-Type': jpg ? 'image/jpeg' : 'text/javascript' }).end(cache.get(req.url))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = await (desktop ? playwright.chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11'] })
  : playwright.webkit.launch())
try {
  for (const mode of modes.split(',')) for (const version of versions.split(',')) {
    const page = await browser.newPage(desktop ? { viewport: { width: 1920, height: 1080 } } :
      { viewport: { width: 390, height: 645 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
    page.on('pageerror', (e) => console.error(e.message))
    page.on('console', (msg) => { if (['warning', 'error'].includes(msg.type())) console.error(msg.text().slice(0, 170)) })
    await page.goto('http://127.0.0.1:' + server.address().port + '/' + version + '/')
    await page.evaluate(async ({ mode, packets, version }) => {
      const { Tracking, camera } = await import('./camera.js')
      const { applyDelta } = await import('./delta.js')
      const playback = version === 'after' && await import('./playback.js')
      const log = [], buffers = [], workers = []
      let body, map, last, factor
      const frame = Tracking.prototype.frame
      Tracking.prototype.frame = function (...args) {
        const current = frame.apply(this, args)
        body = current.body
        return current
      }
      for (const [type, key] of [[WebGL2RenderingContext, 'bufferData'], [WebGL2RenderingContext, 'bufferSubData'], [Worker, 'postMessage']]) {
        const original = type.prototype[key]
        type.prototype[key] = function (...args) {
          if (key === 'postMessage') workers.push(performance.now())
          else {
            const data = args[key === 'bufferData' ? 1 : 2]
            if (data?.byteLength) buffers.push([performance.now(), args[4] ? args[4] * data.BYTES_PER_ELEMENT : data.byteLength])
          }
          return original.apply(this, args)
        }
      }
      const view = camera(document.getElementById('view'))
      window.orbeFrame = (canvas, tab, dpi) => { factor = dpi }
      view.setOverlay({ onFrame(info) {
        const moved = last && (last.x !== body.x || last.y !== body.y || last.angle !== body.angle)
        log.push({ at: performance.now(), moved, cpu: info.frameMs, factor, verts: info.meshVerts })
        last = body
      } })
      function present(state, map) {
        const seed = state.texture
        view.update({ ...map, seed }, { ...state, seed }, mode, 1, null)
      }
      const queue = playback && new playback.Playback(present)
      function update({ state, scene, motion }) {
        map = applyDelta(map, scene)
        if (queue) queue.push(state, map, motion)
        else present(state, map)
      }
      update(packets[0])
      await new Promise((resolve) => setTimeout(resolve, 1100))
      // Force a mesma exposição já texturizada nos dois renderizadores.
      // Repetir o pacote do rádio não pede um novo desenho na versão com fila.
      present(packets[0].state, map)
      await new Promise((resolve) => setTimeout(resolve, 250))
      if (!buffers.length || !log.length || !log.at(-1).verts) throw new Error('A câmera 3D não iniciou.')
      window.replay = async () => {
        queue?.reset?.()
        const zero = performance.now()
        const start = zero + (playback.RESERVE_MS || 0)
        for (const packet of packets) {
          if (packet.ms) await new Promise((resolve) => setTimeout(resolve, Math.max(0, zero + packet.ms - performance.now())))
          update(packet)
        }
        if (queue) await new Promise((resolve) => setTimeout(resolve, Math.max(0, start + 17000 - performance.now())))
        const stats = (from, to) => {
          const inRange = (t) => t >= start + from && t < start + to
          const draws = log.filter((f) => inRange(f.at))
          const motion = draws.filter((f) => f.moved)
          const intervals = motion.slice(1).map((f, i) => f.at - motion[i].at)
          const percentile = (a, p) => a.sort((a, b) => a - b)[Math.ceil(a.length * p) - 1]
          const p95 = (a) => percentile(a, 0.95)
          const fps = (l) => Math.round(l.length * 1e5 / (to - from)) / 100
          return { fps: fps(draws), moving: fps(motion), p95: p95(intervals), p99: percentile(intervals, 0.99), pauses: intervals.filter((d) => d >= 100).length,
            cpu95: p95(draws.map((f) => f.cpu)), dpi: [...new Set(draws.map((d) => d.factor))],
            vertices: p95(draws.map((f) => f.verts)), jobs: workers.filter(inRange).length,
            mb: Math.round(buffers.reduce((n, [t, size]) => n + (inRange(t) ? size : 0), 0) / 1e4) / 100 }
        }
        return { sparse: stats(1000, 5000), continuous: stats(7000, 12000), turn: stats(13000, 17000) }
      }
    }, { mode, packets, version })
    if (folder) await page.screenshot({ path: join(folder, [engine, mode, version].join('-') + '.png'),
      scale: 'css', clip: { x: 0, y: 0, width: desktop ? 1920 : 388, height: desktop ? 1080 : 324 } })
    console.log(JSON.stringify({ engine, mode, version, ...await page.evaluate(() => window.replay()) }))
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}
