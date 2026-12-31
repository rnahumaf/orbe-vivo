import { cutCount } from '../nival3d/deposits.js'
import { failure, radioBinding, respond } from './auth.js'
import { authorizedAction } from './orbe.js'
import { balance, hold, amounts } from './wallet.js'
import { checkpoints, manageWorld } from './worlds.js'
import { emptyLab } from '../nival3d/laboratory.js'
import { trail } from './trail.js'

// O mundo 3D é pessoal. O cliente informa uma ação, nunca um jogador,
// uma coleção substituta, texto livre ou dados da câmera.
function permitted(actions, action, id) {
  const cuts = actions.filter(a => a.action === 'cut').length
  return action === 'cut' && id === cuts && cuts < cutCount
}

export async function command(req, limit = 2048) {
  if (!req.headers.get('Content-Type')?.startsWith('application/json') || !req.body) return
  const decoder = new TextDecoder()
  let size = 0, json = ''
  for await (const chunk of req.body) {
    size += chunk.length
    if (size > limit) return
    json += decoder.decode(chunk, { stream: true })
  }
  try { return JSON.parse(json + decoder.decode()) } catch { return null }
}

export async function campaign(req, env, session) {
  if (!['GET', 'POST'].includes(req.method)) return failure('Método inválido.', 405)
  const db = env.ACCOUNTS
  const binding = radioBinding(session.player)
  const row = await db.prepare('SELECT actions,world,generation,landing,lab FROM nival3d WHERE player=?')
    .bind(session.player).first()
  const generation = row?.generation ?? ''
  const before = row?.actions ?? '[]'
  const actions = JSON.parse(before)
  const credit = await balance(db, session.player)
  const autonomous = !!env.OPENROUTER_API_KEY_bichinho_virtual && credit.available >= hold
  const lab = row ? JSON.parse(row.lab) : emptyLab()
  if (req.method === 'GET') return respond({
    binding, actions, autonomous, generation, world: row?.world ?? 1, lab, now: Date.now(),
    credit: { ...credit, amounts, checkout: !!(env.MP_ACCESS_TOKEN && env.MP_WEBHOOK_SECRET) },
    landing: JSON.parse(row?.landing ?? 'null'), checkpoints: await checkpoints(db, session.player),
  })

  const input = await command(req)
  const stale = () => failure('A sessão ou a expedição mudou. Reabra o lago.', 409)
  if (!input || typeof input !== 'object') return failure('Registro inválido.')
  if (input.binding !== binding || input.revision !== actions.length || (input.generation ?? '') !== generation)
    return stale()
  // O último turno já pago pode terminar mesmo quando não cabe outra reserva.
  const assisted = autonomous || (Number.isSafeInteger(input.turn) && credit.spent > 0)
  if (!assisted && (input.op === 'excavate' || Object.hasOwn(input, 'turn'))) return failure('Piloto indisponível.', 403)
  if (['trail', 'craft', 'excavate'].includes(input.op))
    return trail(db, session, row, actions, input, assisted)
  if (input.op) return manageWorld(db, session, input)
  const fields = 'action,binding,' + (Object.hasOwn(input, 'generation') ? 'generation,' : '') +
    'id,revision' + (assisted ? ',turn' : '')
  if (Object.keys(input).sort().join(',') !== fields) return failure('Registro inválido.')
  if (assisted && !await authorizedAction(db, session.player, input)) return stale()
  const { action, id } = input
  if (!permitted(actions, action, id)) return failure('Ação indisponível.')
  actions.push({ action, id })

  // A mesma instrução verifica a sessão e o estado anterior. Duas abas
  // não podem confirmar ações diferentes na mesma revisão.
  const checkTurn = assisted ? 'AND EXISTS(SELECT 1 FROM nival3d_orbe WHERE player=sessions.player AND turn=?) ' : ''
  const result = await db.prepare(
    'INSERT INTO nival3d(player,actions) SELECT player,? FROM sessions ' +
      'WHERE digest=? AND player=? AND expires>? ' + checkTurn +
      'ON CONFLICT(player) DO UPDATE SET actions=excluded.actions,landing=NULL ' +
      'WHERE nival3d.actions=? AND nival3d.generation=?',
  ).bind(JSON.stringify(actions), session.digest, session.player, Date.now(),
    ...(assisted ? [input.turn] : []), before, generation).run()
  return result.meta.changes ? respond({ revision: actions.length }) : stale()
}
