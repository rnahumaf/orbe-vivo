import { createServer } from 'node:http'
import { createReadStream, existsSync } from 'node:fs'
import { extname } from 'node:path'
import { once } from 'node:events'

// Uma chave no ambiente, por si só, não inicia chamadas automáticas.
const active = process.argv.includes('--ia')
const agent =
  active || existsSync(new URL('../data/nival-orbe.sqlite', import.meta.url))
    ? (await import('./local-agent.mjs')).localAgent(active ? process.env.OPENROUTER_API_KEY : null)
    : null
const files = new Map()
function expose(path, target = path) {
  files.set('/' + path, new URL(target, import.meta.url))
}
expose('', 'index.html')
for (const file of [
  'style.css',
  'local.js',
  'story.js',
  'credit.js',
  'local-worlds.js',
  'deposits.js',
  'main.js',
  'checkpoints.js',
  'ramp.js',
  'laboratory.js',
  'shore.js',
  'workshop.js',
  'buildings.js',
  'planet.js',
  'collector.js',
  'capsule.js',
  'world-menu.js',
  'sky.js',
  'valley.js',
  'terrain.js',
  'orbe.js',
  'journey.js',
  'chassis.js',
  'grip.js',
  'protocol.js',
  'commitments.js',
  'sensors.js',
  'exposure.js',
  'actuators.js',
  'autonomy.js',
  'observer.js',
  'exploration.js',
  'inventory.js',
  'survey-map.js',
  'instruments.js',
  'sound.js',
  'frames.js',
  'crystal.js',
  'mineralogy.js',
  'geology.js',
  'lorebook.js',
  'fieldwork.js',
  'journal.js',
  'optics.js',
  'outcrops.js',
  'expedition.js',
  'excavation.js',
  'earthworks.js',
  'hydrology.js',
  'channel.js',
  'stream.js',
  'motion.js',
  'navigation.js',
  'sections.js',
  'subsoil.js',
  'landscape.js',
  'cavern.js',
  'camera.js',
])
  expose(file)
for (const file of ['three.module.js', 'three.core.js']) expose(file, '../node_modules/three/build/' + file)
for (const file of [
  'geometries/RoundedBoxGeometry.js',
  'utils/BufferGeometryUtils.js',
  'objects/MarchingCubes.js',
]) {
  expose(file, '../node_modules/three/examples/jsm/' + file)
}
for (const file of [
  'orbe.svg',
  'expedicao.mp3',
  'materials/brown_mud_rocks_01.jpg',
  'materials/sandy_gravel_Diffuse.jpg',
  'materials/sandy_gravel_nor_gl.jpg',
  'materials/sandy_gravel_arm.jpg',
])
  expose(file, '../public/' + file)
expose('public/vida/companion.js', '../public/vida/companion.js')
expose('public/cues.js', '../public/cues.js')
for (const file of ['lroc_color_2k', 'rock_face_03_diff_1k', 'rock_face_03_nor_gl_1k', 'rock_face_03_arm_1k']) {
  expose('assets/' + file + '.jpg')
}
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
}
const port = 48577
const host = '127.0.0.1'
const server = createServer(async (req, res) => {
  const address = host + ':' + port
  if (req.headers.host !== address) return res.writeHead(404).end()
  const memory = req.url === '/api/nival3d/memory'
  if (memory || req.url === '/api/nival3d/agent') {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (!memory && req.method === 'GET') return res.end(JSON.stringify({ active, memory: !!agent }))
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + address ||
      !req.headers['content-type']?.startsWith('application/json')
    )
      return res.writeHead(403).end()
    if (!agent || (!active && !memory)) return res.writeHead(503).end(JSON.stringify({ stop: 'inativo' }))
    try {
      if (memory) {
        let body = ''
        for await (const chunk of req) {
          body += chunk
          if (body.length > 256) return res.writeHead(400).end()
        }
        return res.writeHead(agent.sync(JSON.parse(body)) ? 204 : 400).end()
      }
      const { status, ...data } = await agent.decide(req)
      return res.writeHead(status).end(JSON.stringify(data))
    } catch {
      return res.writeHead(503).end(JSON.stringify({ stop: 'indisponivel' }))
    }
  }
  const file = files.get(req.url.split('?')[0])
  if (!file || req.method !== 'GET') {
    return res.writeHead(404).end()
  }
  const input = createReadStream(file)
  input.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(404).end()))
  input.on('open', () => {
    res.writeHead(200, {
      'Content-Type': types[extname(file.pathname)],
      'Cache-Control': 'no-cache',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    input.pipe(res)
  })
})
server.listen(port, host)
await once(server, 'listening')
console.log('Nival · Lago Espelhado em http://' + host + ':' + port + '/')
