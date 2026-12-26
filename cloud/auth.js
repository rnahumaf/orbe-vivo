import { createHash, randomBytes } from 'node:crypto'

// O código é um segredo aleatório gerado aqui. Não aceitamos senhas humanas.
const digest = (s) => createHash('sha256').update(s).digest('hex')
export const radioBinding = (player) => digest('radio/' + player)
const week = 7 * 86400
const mainRoom = 'aurora-v1'
const nivalRoom = 'nival-v1'

// A mesma conta permanente pode visitar os dois mundos. O nome do
// Durable Object nunca vem da URL. Ensaios continuam na sala com prazo.
export function planetRoom(room, world) {
  if (world == null) return room
  if (world !== 'nival') return null
  return room === mainRoom ? nivalRoom : room
}

async function revoke(env, room, path, headers) {
  const rooms = room === mainRoom ? [mainRoom, nivalRoom] : [room]
  await Promise.all(rooms.map((key) => env.PLANET.getByName(key).fetch('https://planet/' + path, {
    method: 'POST', headers,
  })))
}

const cookie = (req, token, age = 0) => 'orbe=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
  age + (req.url.startsWith('https:') ? '; Secure' : '')
export const respond = (data, status = 200, headers = {}) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', ...headers },
})
export const failure = (error, status = 400) => respond({ error }, status)

function trialRoom(env, now) {
  const until = Number(env.TRIAL_UNTIL)
  if (!Number.isSafeInteger(until) || String(until) !== String(env.TRIAL_UNTIL) ||
      until <= now || until - now > 3 * 3600000 || !/^[a-f0-9]{64}$/i.test(env.TRIAL_SHA256)) return
  return { room: 'test-' + until, until }
}

function timing(results) {
  const total = (key) => results.reduce((n, result) => n + (result.meta[key] ?? 0), 0)
  return 'd1read;dur=' + total('rows_read') + ', d1write;dur=' + total('rows_written') +
    ', d1ms;dur=' + Number(total('duration').toFixed(3))
}

export async function identify(req, env) {
  const token = req.headers.get('Cookie')?.match(/(?:^|;\s*)orbe=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]
  if (!token) return null
  const result = await env.ACCOUNTS.prepare(
    'SELECT player, digest, expires, room FROM sessions JOIN players ON players.id=sessions.player WHERE digest=? AND expires>?',
  ).bind(digest(token), Date.now()).all()
  const session = result.results[0]
  if (!session || session.expires <= Date.now()) return null
  if (session.room === mainRoom) return session
  const trial = trialRoom(env, Date.now())
  if (trial?.room !== session.room) return null
  return { ...session, expires: Math.min(session.expires, trial.until), timing: timing([result]), readMeta: result.meta }
}

const denied = () => failure('O link pessoal é inválido ou já foi substituído.', 401)
const invitationRequired = () => failure('Abra um convite válido para criar sua conta.', 403)

// O separador não é permitido nos nomes de entrada. A unicidade global da
// primeira migração fica intacta e o ensaio não reserva nomes da sala real.
const accountName = (room, name) => room === mainRoom ? name : room + '/' + name

function credentials(req, room, token, age, results, data) {
  const headers = { 'Set-Cookie': cookie(req, token, age) }
  if (room !== mainRoom) headers['Server-Timing'] = timing(results)
  return respond(data, 200, headers)
}

async function recover(req, env, value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) return denied()
  const db = env.ACCOUNTS, key = digest(value)
  const lookup = await db.prepare(
    'SELECT id, name, room FROM players JOIN recovery ON recovery.player=players.id WHERE digest=? AND expires>?',
  ).bind(key, Date.now()).all()
  const row = lookup.results[0]
  const now = Date.now(), trial = trialRoom(env, now)
  if (!row || row.room !== mainRoom && row.room !== trial?.room) return denied()
  const { id, room } = row
  const name = room === mainRoom ? row.name : row.name.slice(room.length + 1)
  const code = randomBytes(18).toString('base64url'), token = randomBytes(32).toString('base64url')
  const hash = digest(name + '/' + code), keep = digest(token)
  const expires = room === mainRoom ? now + week * 1000 : trial.until
  // A consulta acima não concede acesso. Só o lote que ainda encontra o
  // convite de recuperação pode criar a sessão que autoriza as outras escritas.
  const writes = await db.batch([
    db.prepare('INSERT INTO sessions SELECT ?, player, ? FROM recovery JOIN players ON players.id=recovery.player ' +
      'WHERE digest=? AND player=? AND expires>? AND room=?').bind(keep, expires, key, id, now, room),
    db.prepare('UPDATE players SET code_hash=? WHERE id=? AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND player=?)')
      .bind(hash, id, keep, id),
    db.prepare('DELETE FROM sessions WHERE player=? AND digest<>? AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND player=?)')
      .bind(id, keep, keep, id),
    db.prepare('DELETE FROM recovery WHERE digest=? AND player=? AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND player=?)')
      .bind(key, id, keep, id),
  ])
  if (!writes[0].meta.changes) return denied()
  try {
    await revoke(env, room, 'revoke-player', { player: id, keep })
  } catch {
    // O D1 já invalidou os links e cookies anteriores. A reconexão também
    // encerra o socket antigo. Entregue o novo código mesmo se o objeto cair.
  }
  return credentials(req, room, token, Math.ceil((expires - now) / 1000), [lookup, ...writes],
    { name, code, binding: radioBinding(id) })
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
  if (!register && data && Object.hasOwn(data, 'recovery')) return recover(req, env, data.recovery)
  if (typeof data?.name !== 'string' || !/^[a-zA-Z0-9_-]{3,24}$/.test(data.name))
    return failure('Use de 3 a 24 letras sem acento, números, hífen ou sublinhado.')
  const db = env.ACCOUNTS
  const now = Date.now(), name = data.name.toLowerCase()
  const trial = trialRoom(env, now)
  let room = mainRoom, lookup
  const code = register ? randomBytes(18).toString('base64url') : data.code
  if (typeof code !== 'string' || code.length !== 24) return denied()
  const hash = digest(name + '/' + code)
  let id, registration
  if (register) {
    const invite = typeof data.code === 'string' && data.code && data.code.length <= 128 ? digest(data.code) : null
    if (invite && invite === env.TRIAL_SHA256?.toLowerCase()) {
      if (!trial || invite === env.REGISTRATION_SHA256?.toLowerCase()) return invitationRequired()
      room = trial.room
    } else if (env.REGISTRATION_SHA256 != null && invite !== env.REGISTRATION_SHA256.toLowerCase())
      return invitationRequired()
    id = crypto.randomUUID()
    registration = db.prepare(
      'INSERT OR IGNORE INTO players (id,name,code_hash,joined,room) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM players WHERE room=?)<2',
    ).bind(id, accountName(room, name), hash, now, room, room)
  } else {
    lookup = await db.prepare(
      'SELECT id, room FROM players WHERE code_hash=? AND ((room=? AND name=?) OR (room=? AND name=?))',
    ).bind(hash, mainRoom, name, trial?.room ?? null, trial ? accountName(trial.room, name) : null).all()
    const row = lookup.results[0]
    if (!row) return denied()
    id = row.id
    room = row.room
  }
  const token = randomBytes(32).toString('base64url')
  const expires = room === mainRoom ? now + week * 1000 : trial.until
  if (expires <= Date.now()) return denied()
  // A vaga e sua sessão nascem na mesma transação. Se a sessão falhar,
  // o D1 também desfaz o cadastro cujo código ainda não foi entregue.
  const results = await db.batch([
    ...(registration ? [registration] : []),
    db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
    db.prepare('INSERT INTO sessions SELECT ?, id, ? FROM players WHERE id=? AND room=? AND code_hash=?')
      .bind(digest(token), expires, id, room, hash),
  ])
  if (!results.at(-1).meta.changes)
    return register ? failure('Nome ocupado ou as duas vagas já foram preenchidas.', 409) : denied()
  if (lookup) results.unshift(lookup)
  return credentials(req, room, token, Math.ceil((expires - now) / 1000), results,
    { binding: radioBinding(id), ...(register ? { code } : { ok: true }) })
}

export async function leave(req, env, session) {
  const headers = { 'Set-Cookie': cookie(req, '') }
  if (session) {
    const removal = await env.ACCOUNTS.prepare('DELETE FROM sessions WHERE digest=?').bind(session.digest).run()
    await revoke(env, session.room, 'revoke', { session: session.digest })
    if (session.readMeta) headers['Server-Timing'] = timing([{ meta: session.readMeta }, removal])
  }
  return respond({ ok: true }, 200, headers)
}
