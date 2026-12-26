import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { enter, identify, leave, planetRoom } from '../cloud/auth.js'

const digest = (s) => createHash('sha256').update(s).digest('hex')
const migration = (name) => readFileSync(new URL('../migrations/' + name + '.sql', import.meta.url), 'utf8')
const address = 'https://estacao.test/api/login'
const hour = 3600000

// Execute as consultas reais em SQLite. Os contadores são sintéticos para
// verificar a soma do Server-Timing, sem estimar o consumo do D1 publicado.
function accounts(db) {
  return {
    prepare(sql) {
      const statement = db.prepare(sql)
      return { bind(...args) {
        return {
          all() {
            const results = statement.all(...args)
            return { results, meta: { rows_read: 2, rows_written: 0, duration: 0.5 } }
          },
          run() {
            const { changes } = statement.run(...args)
            return { meta: { changes, rows_read: 1, rows_written: changes, duration: 0.25 } }
          },
        }
      } }
    },
    batch(queries) {
      db.exec('BEGIN')
      try {
        const results = queries.map((q) => q.run())
        db.exec('COMMIT')
        return results
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}

function setup(t, beforeMigration) {
  t.mock.timers.enable({ apis: ['Date'], now: 1800000000000 })
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(migration('0001_accounts'))
  beforeMigration?.(db)
  db.exec(migration('0002_rooms'))
  db.exec(migration('0006_passwords'))
  const revocations = []
  const env = {
    ACCOUNTS: accounts(db), ENTRIES: { limit: () => ({ success: true }) },
    REGISTRATION_SHA256: digest('convite-comum'), TRIAL_SHA256: digest('convite-ensaio'),
    TRIAL_UNTIL: String(Date.now() + hour),
    PLANET: { getByName(room) {
      return { fetch(url, { method, headers }) { revocations.push({ room, url, method, headers }) } }
    } },
  }
  const post = (data, register = false) => enter(new Request(address, {
    method: 'POST', headers: { 'Content-Type': 'application/json', room: 'sala-forjada' }, body: JSON.stringify(data),
  }), env, register)
  const register = (name, code) => post({ name, code, room: 'sala-forjada' }, true)
  const session = (response) => identify(new Request(address, {
    headers: { cookie: response.headers.get('Set-Cookie').split(';')[0] },
  }), env)
  const grant = (player, token, expires = Date.now() + hour) =>
    db.prepare('INSERT INTO recovery VALUES (?,?,?)').run(digest(token), player, expires)
  return { db, env, post, register, session, grant, revocations }
}

const password = 'olhar a linha do horizonte'
test('Cadastro aberto sem convite, sal individual, nomes únicos e login no planeta público', async (t) => {
  const { post, session, db } = setup(t)
  const people = await Promise.all(['Leste', 'OESTE', 'norte', 'sul'].map((name) =>
    post({ name, password, room: 'aurora-v1' }, true)))
  const accounts = await Promise.all(people.map(session))
  assert.equal(new Set(accounts.map((a) => a.player)).size, 4)
  for (const user of accounts) {
    assert.equal(user.room, 'nival-v1')
    assert.equal(planetRoom(user.room, null), 'nival-v1')
    assert.equal(planetRoom(user.room, 'nival'), 'nival-v1')
    assert.equal(planetRoom(user.room, 'original'), null)
  }
  const hashes = db.prepare('SELECT DISTINCT password_hash FROM players').all()
  assert.equal(hashes.length, 4)
  assert.ok(hashes.every((h) => !h.password_hash.includes(password) && h.password_hash.startsWith('pbkdf2-sha256$600000$')))
  assert.equal((await post({ name: 'leste', password }, true)).status, 409)
  const login = await post({ name: 'LESTE', password })
  assert.equal((await session(login)).player, accounts[0].player)
  assert.equal((await login.json()).binding, (await people[0].json()).binding)
  const wrong = await post({ name: 'leste', password: password + 'x' })
  assert.equal(wrong.status, 401)
  assert.equal(wrong.headers.get('set-cookie'), null)
  assert.deepEqual(await wrong.json(), await (await post({ name: 'fantasma', password })).json())
  for (const value of ['', 'breve', 'a'.repeat(129), 42, null])
    assert.equal((await post({ name: 'novo', password: value }, true)).status, 400)
})

test('A senha inicial exige a sessão da conta antiga e a recuperação cancela a senha anterior', async (t) => {
  const { register, session, post, env, grant } = setup(t)
  const name = 'ponte'
  const previous = await register(name, 'convite-comum')
  const owner = await session(previous)
  const { code, binding } = await previous.json()
  assert.equal((await post({ name, password }, true)).status, 409)
  assert.equal((await (await post({ name, code })).json()).setup, name)
  const save = (who, options = {}) => enter(new Request(address, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, password, binding, ...options }),
  }), env, false, who)
  assert.equal((await save(owner, { binding: 'outra' })).status, 403)
  assert.equal((await save(await session(await post({ name: 'outro', password }, true)))).status, 403)
  assert.equal((await save(owner)).status, 200)
  assert.equal((await save(owner)).status, 409)
  assert.equal((await session(await post({ name, code }))).player, owner.player)
  const logged = await post({ name, password })
  assert.equal((await session(logged)).player, owner.player)
  assert.equal((await logged.json()).original, true)
  const recovery = 'x'.repeat(43)
  grant(owner.player, recovery)
  const recovered = await post({ recovery })
  assert.equal((await session(recovered)).player, owner.player)
  assert.equal((await save(owner)).status, 409)
  assert.equal((await post({ name, password })).status, 401)
  assert.equal((await post({ name, code })).status, 401)
  assert.equal((await save(await session(recovered), { password: password + 'nova' })).status, 200)
})

test('A migração preserva o jogador anterior, seu código e uma sessão ativa na sala original', async (t) => {
  const code = 'a'.repeat(24), token = 's'.repeat(43)
  const { env, post, register } = setup(t, (db) => {
    db.prepare('INSERT INTO players VALUES (?,?,?,?)').run('original', 'leste', digest('leste/' + code), Date.now())
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), 'original', Date.now() + hour)
  })
  const previous = await identify(new Request(address, { headers: { cookie: 'orbe=' + token } }), env)
  assert.equal(previous.player, 'original')
  assert.equal(previous.room, 'aurora-v1')
  assert.equal(previous.timing, undefined)
  assert.equal((await post({ name: 'LESTE', code })).status, 200)
  assert.equal((await register('sul', 'convite-comum')).status, 200)
  assert.equal((await register('extras', 'convite-comum')).status, 409)
})

test('Duas vagas e nomes independentes por sala, com métricas apenas no ensaio e prazo de sessão limitado', async (t) => {
  const { env, register, session, post } = setup(t)
  const trial = await register('norte', 'convite-ensaio')
  const normal = await register('NORTE', 'convite-comum')
  assert.equal(trial.status, 200)
  assert.equal(normal.status, 200)
  assert.equal(normal.headers.get('Server-Timing'), null)
  assert.equal(trial.headers.get('Server-Timing'), 'd1read;dur=3, d1write;dur=2, d1ms;dur=0.75')
  assert.match(trial.headers.get('Set-Cookie'), /HttpOnly; SameSite=Strict; Max-Age=3600; Secure/)
  const account = await session(trial), main = await session(normal)
  assert.equal(main.room, 'aurora-v1')
  assert.equal(account.room, 'test-' + env.TRIAL_UNTIL)
  assert.notEqual(account.player, main.player)
  assert.equal(account.timing, 'd1read;dur=2, d1write;dur=0, d1ms;dur=0.5')
  assert.equal(account.expires, Number(env.TRIAL_UNTIL))
  assert.equal((await register('norte', 'convite-ensaio')).status, 409)
  for (const invitation of ['convite-comum', 'convite-ensaio']) {
    const pair = await Promise.all(['sul', 'leste'].map((name) => register(name, invitation)))
    assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409])
  }
  const { code } = await trial.json()
  const login = await post({ name: 'NORTE', code })
  assert.equal(login.headers.get('Server-Timing'), 'd1read;dur=4, d1write;dur=1, d1ms;dur=1')
  assert.equal((await session(login)).player, account.player)
  assert.equal(planetRoom(account.room, 'nival'), account.room)
  assert.equal(planetRoom(main.room, 'nival'), 'nival-v1')
  assert.equal(planetRoom(main.room, null), 'aurora-v1')
  assert.equal(planetRoom(main.room, account.room), null)
  const logout = await leave(new Request(address), env, await session(login))
  assert.equal(logout.headers.get('Server-Timing'), 'd1read;dur=3, d1write;dur=1, d1ms;dur=0.75')
  assert.equal(await session(login), null)
  assert.equal((await session(trial)).player, account.player)
  env.TRIAL_UNTIL = String(Date.now() + 2 * hour)
  assert.equal(await session(trial), null)
  assert.equal((await post({ name: 'norte', code })).status, 401)
  assert.equal((await register('norte', 'convite-ensaio')).status, 200)
  assert.equal((await session(normal)).player, main.player)
})

test('O limite de três horas é inclusivo e o vencimento bloqueia cadastro, login, recuperação e sessão', async (t) => {
  const { env, db, register, post, session, grant } = setup(t)
  for (const until of ['inválido', Date.now(), Date.now() + 3 * hour + 1, Date.now() + 0.5]) {
    env.TRIAL_UNTIL = String(until)
    assert.equal((await register('sul', 'convite-ensaio')).status, 403)
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM players').get().n, 0)
  env.TRIAL_UNTIL = String(Date.now() + 3 * hour)
  const result = await register('sul', 'convite-ensaio')
  const { code } = await result.json()
  const recovery = 'r'.repeat(43)
  grant((await session(result)).player, recovery, Date.now() + 4 * hour)
  t.mock.timers.tick(3 * hour)
  assert.equal(await session(result), null)
  assert.equal((await register('outro', 'convite-ensaio')).status, 403)
  assert.equal((await post({ name: 'sul', code })).status, 401)
  assert.equal((await post({ recovery })).status, 401)
  assert.equal((await register('sul', 'convite-comum')).status, 200)
})

test('Só um lote de recuperação pode trocar o link, revogar os cookies e preservar a identidade do jogador', async (t) => {
  const { db, post, register, session, grant, revocations } = setup(t)
  const first = await register('ponte', 'convite-comum'), other = await register('vizinho', 'convite-comum')
  const player = (await session(first)).player, recovery = 'p'.repeat(43)
  const { code } = await first.json()
  const second = await post({ name: 'ponte', code })
  grant(player, recovery)
  const results = await Promise.all([post({ recovery }), post({ recovery })])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 401])
  const success = results.find((r) => r.ok), renewed = await session(success)
  const link = await success.json()
  assert.equal(link.name, 'ponte')
  assert.equal(link.code.length, 24)
  assert.notEqual(link.code, code)
  assert.equal(await session(first), null)
  assert.equal(await session(second), null)
  assert.equal((await session(other)).room, 'aurora-v1')
  assert.equal(renewed.player, player)
  assert.deepEqual(revocations, ['aurora-v1', 'nival-v1'].map((room) => ({
    room, url: 'https://planet/revoke-player', method: 'POST', headers: { player, keep: renewed.digest },
  })))
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recovery').get().n, 0)
  assert.equal((await post({ recovery })).status, 401)
  assert.equal((await post({ name: 'ponte', code })).status, 401)
  assert.equal((await session(await post(link))).player, player)
})

test('Uma falha no lote preserva o link anterior e o direito à recuperação sem ampliar o prazo do ensaio', async (t) => {
  const { db, env, post, register, session, grant } = setup(t)
  const result = await register('trilha', 'convite-ensaio')
  const { player } = await session(result), recovery = 'b'.repeat(43)
  grant(player, recovery)
  db.exec("CREATE TRIGGER falha BEFORE DELETE ON recovery BEGIN SELECT RAISE(ABORT,'simulação'); END")
  await assert.rejects(post({ recovery }), /simulação/)
  assert.equal((await session(result)).player, player)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 1)
  db.exec('DROP TRIGGER falha')
  t.mock.timers.tick(9000)
  const next = await post({ recovery })
  assert.equal(next.status, 200)
  assert.equal((await next.json()).name, 'trilha')
  assert.equal((await session(next)).expires, Number(env.TRIAL_UNTIL))
  assert.equal(next.headers.get('Server-Timing'), 'd1read;dur=6, d1write;dur=4, d1ms;dur=1.5')
})
