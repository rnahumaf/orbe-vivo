import { createHash, randomBytes } from 'node:crypto'

// O código é um segredo aleatório gerado aqui. Não aceitamos senhas humanas.
const digest = (s) => createHash('sha256').update(s).digest('hex')
const week = 7 * 86400
const cookie = (req, token) => 'orbe=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
  (token ? week : 0) + (req.url.startsWith('https:') ? '; Secure' : '')
export const respond = (data, status = 200, headers = {}) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', ...headers },
})
export const failure = (error, status = 400) => respond({ error }, status)

export async function identify(req, env) {
  const token = req.headers.get('Cookie')?.match(/(?:^|;\s*)orbe=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]
  if (!token) return null
  return env.ACCOUNTS.prepare('SELECT player, digest, expires FROM sessions WHERE digest=? AND expires>?')
    .bind(digest(token), Date.now()).first()
}

export async function enter(req, env, register) {
  if (!req.headers.get('Content-Type')?.startsWith('application/json') ||
      Number(req.headers.get('Content-Length') ?? 0) > 1024) return failure('Entrada inválida.')
  const rate = await env.ENTRIES.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'local' })
  if (!rate.success) return failure('Muitas tentativas. Aguarde um minuto.', 429)
  let data
  try {
    const chunks = [], decoder = new TextDecoder()
    let length = 0
    for await (const bytes of req.body) {
      length += bytes.length
      if (length > 1024) return failure('Entrada muito longa.', 413)
      chunks.push(decoder.decode(bytes, { stream: true }))
    }
    data = JSON.parse(chunks.join('') + decoder.decode())
  } catch { return failure('Entrada inválida.') }
  if (typeof data?.name !== 'string' || !/^[a-zA-Z0-9_-]{3,24}$/.test(data.name))
    return failure('Use de 3 a 24 letras sem acento, números, hífen ou sublinhado.')
  if (register && env.REGISTRATION_SHA256 != null &&
      (typeof data.code !== 'string' || !data.code || data.code.length > 128 ||
       digest(data.code) !== env.REGISTRATION_SHA256.toLowerCase()))
    return failure('Informe o convite no campo Código de acesso.', 403)
  const db = env.ACCOUNTS
  const now = Date.now(), name = data.name.toLowerCase()
  const code = register ? randomBytes(18).toString('base64url') : data.code
  if (typeof code !== 'string' || code.length !== 24) return failure('Confira o nome e o código.', 401)
  const hash = digest(name + '/' + code)
  let id, registration
  if (register) {
    id = crypto.randomUUID()
    registration = db.prepare(
      'INSERT OR IGNORE INTO players SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM players)<2',
    ).bind(id, name, hash, now)
  } else {
    const row = await db.prepare('SELECT id FROM players WHERE name=? AND code_hash=?').bind(name, hash).first()
    if (!row) return failure('Confira o nome e o código.', 401)
    id = row.id
  }
  const token = randomBytes(32).toString('base64url')
  // A vaga e sua sessão nascem na mesma transação. Se a sessão falhar,
  // o D1 também desfaz o cadastro cujo código ainda não foi entregue.
  const results = await db.batch([
    ...(registration ? [registration] : []),
    db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
    db.prepare('INSERT INTO sessions SELECT ?, id, ? FROM players WHERE id=?')
      .bind(digest(token), now + week * 1000, id),
  ])
  if (!results.at(-1).meta.changes) return failure('Nome ocupado ou as duas vagas já foram preenchidas.', 409)
  return respond(register ? { code } : { ok: true }, 200, { 'Set-Cookie': cookie(req, token) })
}

export async function leave(req, env, session, planet) {
  if (session) {
    await env.ACCOUNTS.prepare('DELETE FROM sessions WHERE digest=?').bind(session.digest).run()
    await planet.fetch('https://planet/revoke', { method: 'POST', headers: { session: session.digest } })
  }
  return respond({ ok: true }, 200, { 'Set-Cookie': cookie(req, '') })
}
