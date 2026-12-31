import { consult } from '../nival3d/agent-server.mjs'
import { validCall } from '../nival3d/protocol.js'
import { earthwork } from '../nival3d/earthworks.js'
import { failure, radioBinding, respond } from './auth.js'
import { wallet, balance } from './wallet.js'

export async function orbe(req, env, session) {
  if (req.method !== 'POST') return failure('Método inválido.', 405)
  if (!req.headers.get('Content-Type')?.startsWith('application/json')) return failure('Formato inválido.', 415)
  const binding = radioBinding(session.player)
  if (!env.OPENROUTER_API_KEY_bichinho_virtual) return respond({ stop: 'inativo' }, 403)
  const credit = wallet(env.ACCOUNTS, session.player)
  if (!await credit.funded()) return respond({ stop: 'saldo' }, 403)
  const query = (sql, args) => env.ACCOUNTS.prepare(sql).bind(...args).first()
  async function authorize(frame) {
    if (frame.binding !== binding || !Number.isSafeInteger(frame.revision) || session.expires <= Date.now()) return false
    const row = await query("SELECT IFNULL(generation,'') AS generation, " +
      "IFNULL(json_extract(lab,'$.version'),0) AS version, IFNULL(json_array_length(actions),0) AS revision FROM sessions " +
      'LEFT JOIN nival3d USING(player) WHERE digest=? AND player=? AND expires>?',
    [session.digest, session.player, Date.now()])
    return row?.revision === frame.revision && row.generation === (frame.generation ?? '') &&
      row.version === (frame.version ?? 0)
  }
  const { status, ...data } = await consult({
    key: env.OPENROUTER_API_KEY_bichinho_virtual, player: session.player, stream: req.body, query, authorize,
    campaign: true, wallet: credit,
  })
  if (data.personal || data.stop) data.credit = await balance(env.ACCOUNTS, session.player)
  return respond(data, status)
}

// Confere a ordem realmente emitida pelo servidor antes de alterar a campanha.
// Um lote de escavação pode confirmar vários cortes sucessivos.
export async function authorizedAction(db, player, input) {
  if (!Number.isSafeInteger(input.turn)) return false
  const row = await db.prepare('SELECT mind FROM nival3d_orbe WHERE player=? AND turn=?')
    .bind(player, input.turn).first()
  if (!row) return false
  const { last, revision, authorizedTurn, inventoryVersion, channel, consulted } = JSON.parse(row.mind)
  if (authorizedTurn !== input.turn || !last || input.revision < revision) return false
  if (input.op === 'craft') {
    return consulted === true && last.name === 'pinca' && input.revision === revision && inventoryVersion === input.version &&
      input.order?.modo === last.args.modo && input.order.objeto === last.args.objeto
  }
  if (input.op === 'excavate') {
    const expected = last.name === 'conectar' ? channel : last.name === 'cavar' && earthwork(last.args)
    return !!expected && input.revision === revision && validCall({ name: 'cavar', args: input.cut }) &&
      JSON.stringify(expected) === JSON.stringify(earthwork(input.cut))
  }
  if (input.op === 'trail') {
    if (last.name === 'escavar') return input.revision > revision && input.revision <= revision + last.args.trechos
    if (input.revision !== revision) return false
    return ['navegar','percorrer','cavar','conectar'].includes(last.name) ||
      (last.name === 'movimento' && ['avancar','recuar'].includes(last.args.modo))
  }
  if (last.name === 'escavar') return input.action === 'cut' && input.revision < revision + last.args.trechos
  return false
}
