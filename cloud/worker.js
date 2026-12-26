import { groundMaterials } from '../public/materials.js'
import { enter, failure, identify, leave, respond } from './auth.js'
export { Planet } from './planet.js'

const media = new Set([...groundMaterials.map((m) => m.file), 'expedicao.mp3'])
async function asset(req, env, path) {
  if (!media.has(path) || !['GET', 'HEAD'].includes(req.method)) return new Response(null, { status: 404 })
  const head = req.method === 'HEAD' && !['Range', 'If-None-Match', 'If-Match', 'If-Modified-Since', 'If-Unmodified-Since']
    .some((name) => req.headers.has(name))
  const item = head ? await env.MEDIA.head(path) : await env.MEDIA.get(path, { range: req.headers, onlyIf: req.headers })
  if (!item) return new Response(null, { status: 404 })
  const headers = new Headers({
    'ETag': item.httpEtag, 'Cache-Control': 'public, max-age=86400', 'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
  })
  item.writeHttpMetadata(headers)
  if (!head && !item.body) return new Response(null, {
    status: req.headers.has('If-Match') || req.headers.has('If-Unmodified-Since') ? 412 : 304, headers,
  })
  const partial = item.range && req.headers.has('Range')
  const size = partial ? item.range.length : item.size
  headers.set('Content-Length', String(size))
  if (partial) headers.set('Content-Range', 'bytes ' + item.range.offset + '-' +
    (item.range.offset + size - 1) + '/' + item.size)
  if (req.method === 'HEAD' && item.body) await item.body.cancel()
  return new Response(req.method === 'HEAD' ? null : item.body, { status: partial ? 206 : 200, headers })
}

async function api(req, env, pathname, origin) {
  if (req.headers.get('Origin') !== origin && !(pathname === '/api/session' &&
      req.method === 'GET' && !req.headers.has('Origin'))) return failure('Origem inválida.', 403)
  if (req.method === 'POST' && ['/api/login', '/api/register'].includes(pathname))
    return enter(req, env, pathname === '/api/register')
  const session = await identify(req, env)
  const planet = env.PLANET.getByName('aurora-v1')
  if (req.method === 'POST' && pathname === '/api/logout') return leave(req, env, session, planet)
  if (req.method === 'GET' && pathname === '/api/session') return respond({ connected: !!session })
  if (!session) return failure('Entre na estação.', 401)
  if (pathname !== '/api/radio' || req.method !== 'GET' || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
    return failure('Rota inexistente.', 404)
  // Construa o pedido interno do zero. Nenhum cabeçalho de identidade do cliente é aceito.
  return planet.fetch('https://planet/radio', { headers: {
    Upgrade: 'websocket', player: session.player, session: session.digest, expires: String(session.expires),
  } })
}

export default {
  async fetch(req, env) {
    const { pathname, origin } = new URL(req.url)
    if (pathname.startsWith('/materials/') || pathname === '/expedicao.mp3')
      return asset(req, env, pathname.slice(1))
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    try {
      return await api(req, env, pathname, origin)
    } catch {
      return failure('Estação indisponível. Tente novamente.', 503)
    }
  },
}
