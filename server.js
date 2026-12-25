import { createServer } from 'node:http'
import { timingSafeEqual, randomBytes } from 'node:crypto'
import { readFileSync, createReadStream } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { once } from 'node:events'
import { Archive, fileName } from './src/archive.js'
import { Life } from './src/life.js'
import { sense } from './src/world.js'
import { groundMaterials } from './public/materials.js'

const assets = new Map(
  [
    'index.html',
    'app.js',
    'diary.js',
    'camera.js',
    'land.js',
    'city.js',
    'floorplan.js',
    'soil.js',
    'landscape.js',
    'view.js',
    'sprites.js',
    'pixels.js',
    'environment.js',
    'nature.js',
    'atlas.js',
    'materials.js',
    ...groundMaterials.map(({ file }) => file),
    'shaders.js',
    'mesh3d.js',
    'trees3d.js',
    'rocks3d.js',
    'fauna3d.js',
    'creature3d.js',
    'pose.js',
    'realistic.js',
    'audio.js',
    'style.css',
  ].map((name) => [name, new URL('public/' + name, import.meta.url)]),
)
const mime = {
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  html: 'text/html; charset=utf-8',
  jpg: 'image/jpeg',
}
function matches(a, b) {
  return Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b))
}
const folder = join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'OrbeVivo')
export async function serve({ port = 48576, directory = folder, provider, key } = {}) {
  const token = randomBytes(32).toString('hex')
  let app,
    archive,
    origin,
    lastRequest = Date.now(),
    fatal = false
  const server = createServer(async (req, res) => {
    const send = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
    )
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if ('http://' + req.headers.host !== origin) return send(403, { error: 'Origem inválida.' })
    try {
      const url = new URL(req.url, origin)
      const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      if (req.method === 'GET' && assets.has(name)) {
        const file = readFileSync(assets.get(name))
        res.writeHead(200, { 'Content-Type': mime[name.split('.').pop()] })
        return res.end(name === 'index.html' ? file.toString().replace('LOCAL_SESSION', token) : file)
      }
      if (
        !matches(req.headers['x-orbe'] ?? '', token) ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        return send(403, { error: 'Abra novamente a página local.' })
      if (fatal)
        return send(500, {
          error: 'Falha de armazenamento. Reinicie o servidor para recuperar o último registro.',
        })
      const id = Number(url.searchParams.get('id'))
      if (req.method === 'GET') {
        if (name === 'state') {
          lastRequest = Date.now()
          return send(200, app.view())
        }
        if (name === 'scene')
          return send(200, { ...app.scene(), obs: sense(app.s ?? app.preview), id: app.view().sceneId })
        if (name === 'budget') return send(200, archive.budget())
        if (name === 'runs') return send(200, archive.list())
        if (name === 'diary' && Number.isSafeInteger(id))
          return send(
            200,
            app.journal(
              id,
              Number(url.searchParams.get('before')) || undefined,
              url.searchParams.get('channel') || true,
              Number(url.searchParams.get('after')) || 0,
            ),
          )
        if (name === 'export' && id > 0 && Number.isSafeInteger(id)) {
          const row = archive.list().find((r) => r.id === id)
          if (!row) return send(404, { error: 'Vida não encontrada.' })
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': 'attachment; filename="' + fileName(id) + '"',
          })
          if (row.end)
            return createReadStream(archive.path(id))
              .on('error', () => res.destroy())
              .pipe(res)
          // Read from one consistent snapshot, never from a live, growing cursor.
          for (const part of archive.report(id)) res.write(part)
          return res.end()
        }
      }
      if (req.method !== 'POST' || name !== 'command') return send(404, { error: 'Rota inexistente.' })
      if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
        return send(403, { error: 'Acesso local necessário.' })
      let json = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        json += part
        if (json.length > 4500) return send(413, { error: 'Entrada muito longa.' })
      }
      const { op, run, args = {} } = JSON.parse(json)
      if (op === 'connect') await app.connect(args.key)
      else if (op === 'settings') app.config(args.limit, args.model)
      else if (op === 'start') app.start()
      else app.action(run, op, args)
      return send(200, app.view())
    } catch (error) {
      if (res.headersSent) return res.destroy()
      const bad = error.code || error instanceof SyntaxError || error instanceof TypeError
      send(400, { error: bad ? 'Não foi possível processar a operação.' : error.message })
    }
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
  try {
    archive = new Archive(directory)
    app = new Life(archive, provider, key)
  } catch (error) {
    server.close()
    throw error
  }
  let last = performance.now()
  const timer = setInterval(() => {
    if (fatal) return
    const now = performance.now()
    const gap = now - last
    last = now
    try {
      if (app.s && !app.s.pause && (Date.now() - lastRequest > 15000 || gap > 10000)) {
        app.halt('Pausa local por ausência da janela ativa.')
      }
      if (!app.s || (app.s.pause && !app.flight && !app.worldFlight)) return
      let elapsed = Math.round(gap / 10) / 100
      while (elapsed > 0.001) {
        const dt = Math.min(0.05, elapsed)
        app.tick(dt)
        elapsed -= dt
      }
    } catch (error) {
      fatal = true
      console.error('Processamento suspenso por falha interna.', error.code || error.name)
    }
  }, 50)
  async function close() {
    clearInterval(timer)
    if (app.worldFlight) {
      app.worldFlight.controller.abort()
      await app.worldFlight.promise
      app.finishGeneration()
    }
    if (app.flight) {
      app.flight.controller.abort()
      await app.flight.promise
      app.applyResult()
    }
    if (app.s) {
      app.s.pause = true
      app.flush()
    }
    server.close()
    server.closeAllConnections()
    archive.close()
  }
  return { origin, app, close }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const service = await serve()
    console.log('Orbe Vivo em ' + service.origin)
    console.log('Vidas e histórico em ' + folder)
    for (const name of ['SIGINT', 'SIGTERM'])
      process.once(name, () => service.close().then(() => process.exit()))
  } catch (e) {
    console.error(
      e.code === 'EADDRINUSE'
        ? 'Porta 48576 ocupada. Confira se o Orbe Vivo já está aberto.'
        : 'Não foi possível iniciar o Orbe Vivo. ' + (e.code ?? e.name),
    )
    process.exitCode = 1
  }
}
