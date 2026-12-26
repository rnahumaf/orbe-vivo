import { oficina } from './src/demonstracao.js'
import { Station, C, DISTANCE } from './src/station.js'
import { streams } from './src/stream.js'
import { createServer } from 'node:http'
import { createHash, timingSafeEqual, randomBytes } from 'node:crypto'
import { readFileSync, createReadStream } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { isIPv4 } from 'node:net'
import { once } from 'node:events'
import { Archive, fileName } from './src/archive.js'
import { Life } from './src/life.js'
import { groundMaterials } from './public/materials.js'

const assets = new Map(
  [
    'index.html',
    'orbe.svg',
    'app.js',
    'cargo.js',
    'cargo.css',
    'cargo.svg',
    'account.js',
    'firmware.js',
    'prospeccao.txt',
    'lab.js',
    'lab.css',
    'mission.js',
    'journey.js',
    'map.js',
    'layers.js',
    'orientation.js',
    'panels.js',
    'panels.css',
    'mission.css',
    'atlas.js',
    'benchmark.js',
    'link.js',
    'playback.js',
    'delta.js',
    'observatory.js',
    'expedicao.mp3',
    'diary.js',
    'camera.js',
    'tracking.js',
    'resolution.js',
    'illustration.js',
    'perspective.js',
    'objective.js',
    'horizonte.svg',
    'planicie.svg',
    'viajante.svg',
    'rumos.svg',
    'mineral.svg',
    'modulo.svg',
    'land.js',
    'planet.js',
    'parts3d.js',
    'console.js',
    'soil.js',
    'relief.js',
    'landscape.js',
    'view.js',
    'pixels.js',
    'environment.js',
    'nature.js',
    'receitas.js',
    'materials.js',
    ...groundMaterials.map(({ file }) => file),
    'shaders.js',
    'mesh3d.js',
    'machine3d.js',
    'mesh-worker.js',
    'geometria.js',
    'gravel.js',
    'rocks3d.js',
    'robo3d.js',
    'realistic.js',
    'audio.js',
    'style.css',
  ].map((name) => [name, new URL('public/' + name, import.meta.url)]),
)
const mime = {
  css: 'text/css; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  html: 'text/html; charset=utf-8',
  jpg: 'image/jpeg',
  mp3: 'audio/mpeg',
  svg: 'image/svg+xml',
}
function matches(a, b) {
  return Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b))
}
const folder = join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'OrbeVivo')
export async function serve({ port = 48576, directory = folder, lan, distanceKm = DISTANCE, demonstration = false } = {}) {
  if (demonstration) directory = ':memory:'
  if (lan && !isIPv4(lan)) throw new Error('Informe o IPv4 da interface de rede.')
  const hash = (value) => createHash('sha256').update(value).digest('hex')
  const stream = streams()
  let station
  const archived = (row) => row?.end && Date.now() - Date.parse(row.end) >= (row.distanceKm ?? distanceKm) * 1000 / C
  let invitation, sharedOrigin
  const token = randomBytes(32).toString('hex')
  let app,
    archive,
    origin,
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
    const source = 'http://' + req.headers.host
    const local = req.socket.remoteAddress === '127.0.0.1' && source === origin
    if (!local && source !== sharedOrigin) return send(403, { error: 'Origem inválida.' })
    try {
      const url = new URL(req.url, source)
      const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      if (req.method === 'GET' && assets.has(name)) {
        const file = readFileSync(assets.get(name))
        res.writeHead(200, { 'Content-Type': mime[name.split('.').pop()] })
        return res.end(name === 'index.html' ? file.toString().replace('LOCAL_SESSION', token) : file)
      }
      if (
        !matches(req.headers['x-orbe'] ?? '', token) ||
        (req.headers.origin && req.headers.origin !== source)
      )
        return send(403, { error: 'Abra novamente a página local.' })
      if (fatal)
        return send(500, {
          error: 'Falha de armazenamento. Reinicie o servidor para recuperar o último registro.',
        })
      const credential = req.headers['x-player']
      const member = credential && app.s?.team.find((o) => matches(o.identity, hash(credential)))
      const owner = local && !credential
      if (!owner && !member && name !== 'command') return send(403, { error: 'Convite necessário.' })
      const id = Number(url.searchParams.get('id'))
      if (req.method === 'GET') {
        if (name === 'state' || name === 'scene') {
          const orb = member ?? app.s
          const data = name === 'scene' ?
            (orb ? station.scene(orb, url.searchParams.get('mode'), url.searchParams.get('at')) : app.scene()) :
            (orb ? station.view(orb) : app.view())
          return send(200, stream(name, member?.player ?? 1, url.searchParams.get('since'), data))
        }
        const orb = member ?? app.s
        if (name === 'chart' && orb)
          return send(200, station.chart(orb, Number(url.searchParams.get('cursor')), url.searchParams.get('at')))
        if (name === 'atlas') {
          const { searchParams: q } = url
          if (!orb || !q.has('x') || !q.has('y')) return send(400, { error: 'Janela inválida.' })
          try {
            return send(200, station.atlas(orb, {
              x: Number(q.get('x')), y: Number(q.get('y')), radius: Number(q.get('radius') ?? 2),
            }))
          } catch (error) {
            if (error.message === 'Janela de memória inválida.') return send(400, { error: error.message })
            throw error
          }
        }
        if (name === 'records') return send(200, orb ? station.records(orb, Number(url.searchParams.get('since') ?? -1)) : [])
        if (!owner && (name !== 'diary' || id !== app.s.id)) return send(403, { error: 'Acesso restrito.' })
        if (name === 'runs') return send(200, archive.list().map((row) => archived(row) ? row :
          { id: row.id, start: row.start, locked: true }))
        if (name === 'diary' && Number.isSafeInteger(id)) {
          const before = Number(url.searchParams.get('before')) || undefined
          const channel = url.searchParams.get('channel') || true
          const after = Number(url.searchParams.get('after')) || 0
          if (orb && id === orb.id) return send(200, station.journal(orb, before, channel, after))
          if (!archived(archive.list().find((r) => r.id === id))) return send(200, { rows: [] })
          return send(200, app.journal(id, before, channel, after))
        }
        if (name === 'export' && id > 0 && Number.isSafeInteger(id)) {
          const row = archive.list().find((r) => r.id === id)
          if (!row) return send(404, { error: 'Missão não encontrada.' })
          if (!archived(row)) return send(409, { error: 'Relatório disponível após o encerramento e a transmissão final.' })
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': 'attachment; filename="' + fileName(id) + '"',
          })
          if (row.end && directory !== ':memory:')
            return createReadStream(archive.path(id))
              .on('error', () => res.destroy())
              .pipe(res)
          // Exporte um único instantâneo, mesmo quando o diário continua crescendo.
          for (const part of archive.report(id)) res.write(part)
          return res.end()
        }
      }
      if (req.method !== 'POST' || name !== 'command') return send(404, { error: 'Rota inexistente.' })
      if (req.headers.origin !== source || req.headers['content-type'] !== 'application/json')
        return send(403, { error: 'Acesso local necessário.' })
      let json = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        json += part
        if (json.length > 10240) return send(413, { error: 'Entrada muito longa.' })
      }
      const { op, run, args = {}, serial } = JSON.parse(json)
      if (op === 'join') {
        if (!invitation || invitation.until < Date.now() || invitation.run !== app.s?.id ||
          typeof args.ticket !== 'string' || !matches(invitation.ticket, args.ticket))
          return send(403, { error: 'Convite inválido, vencido ou já usado.' })
        const secret = randomBytes(32).toString('hex')
        app.join(hash(secret))
        invitation = null
        return send(200, { secret })
      }
      if (!owner && (!member || op !== 'firmware'))
        return send(403, { error: 'Acesso restrito.' })
      if (op === 'invite') {
        app.require(run)
        invitation = { run, until: Date.now() + 300000, ticket: randomBytes(24).toString('hex') }
        return send(200, { link: (sharedOrigin ?? origin) + '/#convite=' + invitation.ticket })
      }
      if (op === 'firmware') {
        const root = app.require(run)
        if (member && !root.team.includes(member)) throw new Error('Missão alterada.')
        station.send(member ?? root, op, args, serial)
      } else if (op === 'start') app.start()
      else if (['pause', 'resume', 'reset'].includes(op)) app.action(run, op, args, member)
      else throw new Error('A condução do orbe pertence ao firmware.')
      return send(200, app.s ? station.view(member ?? app.s) : app.view())
    } catch (error) {
      if (res.headersSent) return res.destroy()
      const bad = error.code || error instanceof SyntaxError || error instanceof TypeError
      send(400, { error: bad ? 'Não foi possível processar a operação.' : error.message })
    }
  })
  server.listen(port, lan ? '0.0.0.0' : '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
  if (lan) sharedOrigin = 'http://' + lan + ':' + server.address().port
  try {
    archive = new Archive(directory)
    app = new Life(archive, { demonstration })
    if (demonstration === 'oficina') app.create = oficina
    station = app.station = new Station(app, distanceKm)
    archive.background(() => {
      fatal = true
      console.error('Gravação interrompida. Servidor em modo de recuperação.')
    })
    if (app.s) for (const orb of [app.s, ...app.s.team])
      for (const p of [orb.body, ...orb.scouts]) app.s.preload(p)
  } catch (error) {
    server.close()
    throw error
  }
  let last = performance.now(), lag = 0
  const fixed = 50
  const timer = setInterval(() => {
    if (fatal) return
    const now = performance.now()
    const gap = now - last
    last = now
    try {
      if (!app.s || app.s.pause) {
        lag = 0
        return
      }
      lag += gap
      // Passo fixo de 50 ms. Divida uma fila longa entre passagens do
      // servidor para deixar tempo de receber novos comandos.
      for (let i = 0; i < 6 && lag >= fixed; i++) {
        app.tick(fixed / 1000)
        lag -= fixed
      }
    } catch (error) {
      fatal = true
      console.error('Processamento suspenso por falha interna.', error.code || error.name)
    }
  }, 10)
  async function close() {
    clearInterval(timer)
    if (app.s) {
      app.s.pause = true
      app.flush()
    }
    server.close()
    server.closeAllConnections()
    await archive.close()
  }
  return { origin, app, close }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const demonstration = process.argv.includes('--estacao') ? 'oficina' : process.argv.includes('--demonstracao')
    const temporary = process.argv.includes('--nival')
    const service = await serve({ lan: process.env.ORBE_LAN, demonstration, directory: temporary ? ':memory:' : folder })
    console.log('Orbe Vivo em ' + service.origin)
    console.log(demonstration ? 'Encosta temporária em memória.' :
      temporary ? 'Nival em memória. Esta sessão termina ao fechar o servidor.' : 'Missões e histórico em ' + folder)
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
