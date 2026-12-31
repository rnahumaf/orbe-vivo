import { groundMaterials } from '../public/materials.js'
import { accountInfo, enter, failure, identify, leave, planetRoom, radioBinding, respond } from './auth.js'
import { measure } from './benchmark.js'
import { campaign } from './campaign.js'
import { orbe } from './orbe.js'
import { checkout, payment } from './payments.js'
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
  if (pathname === '/api/payment') return payment(req, env)
  if (req.headers.get('Origin') !== origin && !((pathname === '/api/session' || pathname === '/api/nival3d') &&
      req.method === 'GET' && !req.headers.has('Origin'))) return failure('Origem inválida.', 403)
  if (req.method === 'POST' && ['/api/login', '/api/register'].includes(pathname))
    return enter(req, env, pathname === '/api/register')
  const session = await identify(req, env)
  if (req.method === 'POST' && pathname === '/api/logout') return leave(req, env, session)
  if (req.method === 'GET' && pathname === '/api/session')
    return respond(accountInfo(session), 200, session?.timing ? { 'Server-Timing': session.timing } : {})
  if (!session) return failure('Entre na estação.', 401)
  if (pathname === '/api/credit') return checkout(req, env, session, origin)
  if (pathname === '/api/nival3d') return campaign(req, env, session)
  if (pathname === '/api/nival3d/agent') return orbe(req, env, session)
  if (req.method === 'POST' && pathname === '/api/password') return enter(req, env, false, session)
  if (req.method === 'POST' && pathname === '/api/measure') return measure(req, env, session)
  if (pathname !== '/api/radio' || req.method !== 'GET' || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
    return failure('Rota inexistente.', 404)
  // O subprotocolo fixa a conta esperada pela aba. A sessão no cookie
  // continua sendo a única autorização e pode mudar em outra janela.
  const protocol = req.headers.get('Sec-WebSocket-Protocol')
  if (protocol && protocol !== 'orbe.' + radioBinding(session.player)) return failure('A conta mudou.', 409)
  const room = planetRoom(session.room, new URL(req.url).searchParams.get('mundo'))
  if (!room) return failure('Mundo inválido.', 400)
  const planet = env.PLANET.getByName(room)
  // Construa o pedido interno do zero. Nenhum cabeçalho de identidade do cliente é aceito.
  return planet.fetch('https://planet/radio', { headers: {
    Upgrade: 'websocket', player: session.player, session: session.digest, expires: String(session.expires),
    ...(room === 'nival-v1' && { 'public-world': 'nival' }),
    ...(protocol && { 'Sec-WebSocket-Protocol': protocol }),
    ...(session.room === 'test-' + env.TRIAL_UNTIL && { 'trial-until': env.TRIAL_UNTIL }),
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
