import { createHash, randomBytes } from 'node:crypto'
import { matchesPassword, passwordHash } from './password.js'

// O resumo simples só identifica tokens aleatórios, convites e vínculos do rádio.
const digest = (s) => createHash('sha256').update(s).digest('hex')
export const radioBinding = (player) => digest('radio/' + player)
const week = 7 * 86400
const mainRoom = 'aurora-v1'
const nivalRoom = 'nival-v1'

const permanent = (room) => room === mainRoom || room === nivalRoom

// O cliente atual pede Nival explicitamente. Preserve o rádio sem parâmetro
// para as estações antigas e nunca aceite um nome de objeto vindo do cliente.
export function planetRoom(room, world) {
  if (world == null) return room
  if (world === 'original') return room === mainRoom ? mainRoom : null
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
    'SELECT player, digest, expires, room, name, password_hash IS NULL AS needs_password ' +
      'FROM sessions JOIN players ON players.id=sessions.player WHERE digest=? AND expires>?',
  ).bind(digest(token), Date.now()).all()
  const session = result.results[0]
  if (!session || session.expires <= Date.now()) return null
  if (permanent(session.room)) return session
  const trial = trialRoom(env, Date.now())
  if (trial?.room !== session.room) return null
  return { ...session, expires: Math.min(session.expires, trial.until), timing: timing([result]), readMeta: result.meta }
}

const denied = () => failure('O link pessoal é inválido ou já foi substituído.', 401)
const invalidLogin = () => failure('Nome de explorador ou senha incorretos.', 401)
const invitationRequired = () => failure('Abra um convite válido para criar sua conta.', 403)

// O separador não é permitido nos nomes de entrada. A unicidade global da
// primeira migração fica intacta e o ensaio não reserva nomes da sala real.
const accountName = (room, name) => permanent(room) ? name : room + '/' + name

export function accountInfo(session) {
  if (!session) return { connected: false }
  return { connected: true, binding: radioBinding(session.player), original: session.room === mainRoom,
    ...(permanent(session.room) && session.needs_password ? { setup: session.name } : {}) }
}

function credentials(req, room, token, age, results, data) {
  const headers = { 'Set-Cookie': cookie(req, token, age) }
  if (!permanent(room)) headers['Server-Timing'] = timing(results)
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
  if (!row || !permanent(row.room) && row.room !== trial?.room) return denied()
  const { id, room } = row
  const name = permanent(room) ? row.name : row.name.slice(room.length + 1)
  const code = randomBytes(18).toString('base64url'), token = randomBytes(32).toString('base64url')
  const hash = digest(name + '/' + code), keep = digest(token)
  const expires = permanent(room) ? now + week * 1000 : trial.until
  // A consulta acima não concede acesso. Só o lote que ainda encontra o
  // convite de recuperação pode criar a sessão que autoriza as outras escritas.
  const writes = await db.batch([
    db.prepare('INSERT INTO sessions SELECT ?, player, ? FROM recovery JOIN players ON players.id=recovery.player ' +
      'WHERE digest=? AND player=? AND expires>? AND room=?').bind(keep, expires, key, id, now, room),
    db.prepare('UPDATE players SET code_hash=?, password_hash=NULL WHERE id=? AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND player=?)')
      .bind(hash, id, keep, id),
    db.prepare('DELETE FROM sessions WHERE player=? AND digest<>? AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND player=?)')
      .bind(id, keep, keep, id),
    db.prepare('DELETE FROM recovery WHERE player=? AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND player=?)')
      .bind(id, keep, id),
  ])
  if (!writes[0].meta.changes) return denied()
  try {
    await revoke(env, room, 'revoke-player', { player: id, keep })
  } catch {
    // O D1 já invalidou os links e cookies anteriores. A reconexão também
    // encerra o socket antigo. Entregue o novo código mesmo se o objeto cair.
  }
  return credentials(req, room, token, Math.ceil((expires - now) / 1000), [lookup, ...writes],
    { name, code, ...accountInfo({ room, player: id, name, needs_password: true }) })
}

async function passwordEntry(req, env, data, register, session) {
  const db = env.ACCOUNTS
  const name = data.name.toLowerCase()
  const password = typeof data.password === 'string' ? data.password.normalize('NFC') : ''
  const size = [...password].length
  if (size < 15 || size > 128 || !password.trim() || password.toLowerCase() === name || /^(.)\1+$/u.test(password))
    return register || session ? failure('Use uma senha de 15 a 128 caracteres. Experimente uma frase única.') : invalidLogin()
  const rate = await env.ENTRIES.limit({ key: 'nome/' + name })
  if (!rate.success) return failure('Muitas tentativas. Aguarde um minuto.', 429)
  if (session) {
    if (!permanent(session.room) || session.name !== name || data.binding !== radioBinding(session.player))
      return failure('A conta mudou. Entre novamente.', 403)
    // A sessão que autorizou a definição pode ter sido revogada durante a
    // derivação. A atualização condicional também impede duas definições.
    const hash = passwordHash(password)
    const result = await db.prepare('UPDATE players SET password_hash=? WHERE id=? AND password_hash IS NULL ' +
      'AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND player=? AND expires>?)')
      .bind(hash, session.player, session.digest, session.player, Date.now()).run()
    return result.meta.changes ? respond(accountInfo({ ...session, needs_password: false })) :
      failure('A senha já foi definida ou a sessão terminou. Entre novamente.', 409)
  }
  let id, hash, room, registration
  if (register) {
    id = crypto.randomUUID()
    room = nivalRoom
    hash = passwordHash(password)
    // A chave global de nome reserva também as contas anteriores. A conta
    // pública nasce sem código de link e não ocupa vaga na missão original.
    registration = db.prepare("INSERT INTO players (id,name,code_hash,joined,room,password_hash) VALUES (?,?,'-',?,?,?) " +
      'ON CONFLICT(name) DO NOTHING').bind(id, name, Date.now(), room, hash)
  } else {
    const lookup = await db.prepare('SELECT id, room, password_hash FROM players WHERE name=? AND room IN (?,?)')
      .bind(name, mainRoom, nivalRoom).all()
    const row = lookup.results[0]
    if (!matchesPassword(password, row?.password_hash)) return invalidLogin()
    ;({ id, room, password_hash: hash } = row)
  }
  const now = Date.now(), token = randomBytes(32).toString('base64url')
  const results = await db.batch([
    ...(registration ? [registration] : []),
    db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
    db.prepare('INSERT INTO sessions SELECT ?, id, ? FROM players WHERE id=? AND room=? AND password_hash=?')
      .bind(digest(token), now + week * 1000, id, room, hash),
  ])
  if (!results.at(-1).meta.changes)
    return register ? failure('Esse nome já está em uso. Entre na sua conta ou escolha outro nome.', 409) : invalidLogin()
  return credentials(req, room, token, week, results, accountInfo({ room, player: id }))
}

export async function enter(req, env, register, session) {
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
  if (!session && !register && data && Object.hasOwn(data, 'recovery')) return recover(req, env, data.recovery)
  if (typeof data?.name !== 'string' || !/^[a-zA-Z0-9_-]{3,24}$/.test(data.name))
    return failure('Use de 3 a 24 letras sem acento, números, hífen ou sublinhado.')
  if (session || Object.hasOwn(data, 'password')) {
    if (Object.hasOwn(data, 'code') || Object.hasOwn(data, 'recovery')) return failure('Entrada inválida.')
    return passwordEntry(req, env, data, register, session)
  }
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
    } else if (!invite || !env.REGISTRATION_SHA256 || invite !== env.REGISTRATION_SHA256.toLowerCase())
      return invitationRequired()
    id = crypto.randomUUID()
    registration = db.prepare(
      'INSERT OR IGNORE INTO players (id,name,code_hash,joined,room) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM players WHERE room=?)<2',
    ).bind(id, accountName(room, name), hash, now, room, room)
  } else {
    lookup = await db.prepare(
      'SELECT id, room, password_hash IS NULL AS needs_password FROM players WHERE code_hash=? AND ' +
      '((room IN (?,?) AND name=?) OR (room=? AND name=?))',
    ).bind(hash, mainRoom, nivalRoom, name, trial?.room ?? null, trial ? accountName(trial.room, name) : null).all()
    const row = lookup.results[0]
    if (!row) return denied()
    id = row.id
    room = row.room
  }
  const token = randomBytes(32).toString('base64url')
  const expires = permanent(room) ? now + week * 1000 : trial.until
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
    { ...accountInfo({ room, player: id, name, needs_password: !register && lookup.results[0].needs_password }),
      ...(register ? { code } : { ok: true }) })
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
