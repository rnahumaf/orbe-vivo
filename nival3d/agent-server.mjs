import { dailyLimit, readFrame, reflect, reserve, validObservation } from './reflection.mjs'
import { interval } from './protocol.js'

// A reserva e a trava da aba são uma única operação. A reserva fica
// contabilizada mesmo quando a conexão cai antes de receber o custo.
const sameWorld = `AND IFNULL((SELECT generation FROM nival3d WHERE player=?1),'')=?8
 AND IFNULL((SELECT json_array_length(actions) FROM nival3d WHERE player=?1),0)=?9
 AND IFNULL((SELECT json_extract(lab,'$.version') FROM nival3d WHERE player=?1),0)=?10`
const reserveTurn = (campaign, funding) => `INSERT INTO nival3d_orbe(player,day,spent,turn,ready,mind${funding ? ',used_brl,credit_ref' : ''})
 SELECT ?1,?2,?3,1,?4,'{}'${funding ? ',?11,?12' : ''} WHERE (?5 IS NULL OR EXISTS(SELECT 1 FROM nival3d_orbe WHERE player=?1 AND turn=?5))
 ${campaign ? sameWorld : ''}
 ${funding ? 'AND ' + funding + ' >= ?11 + coalesce((SELECT used_brl FROM nival3d_orbe WHERE player=?1),0)' : ''}
 ON CONFLICT(player) DO UPDATE SET day=?2,
 spent=CASE WHEN day=?2 THEN spent+?3 ELSE ?3 END,
 turn=turn+1,ready=?4${funding ? ',used_brl=used_brl+?11,credit_ref=?12' : ''}
 WHERE day<=?2 AND ready<=?6 AND (?7 IS NULL OR day<?2 OR spent+?3<=?7)
 AND (?5 IS NULL OR turn=?5)
 RETURNING turn,mind,history`
const confirm = `UPDATE nival3d_orbe SET spent=spent-?1, ready=?2, mind=?3, history=?7
 WHERE player=?4 AND turn=?5 AND day=?6 RETURNING turn`

export async function consult({
  key,
  stream,
  player,
  query,
  fetcher,
  now = Date.now(),
  authorize = () => true,
  campaign = false,
  wallet,
}) {
  if (!key) return { status: 503, stop: 'inativo' }
  const frame = await readFrame(stream)
  if (!validObservation(frame)) return { status: 400, stop: 'formato' }
  if (!(await authorize(frame))) return { status: 409, stop: 'sessao' }
  const day = Math.floor(now / 86400000)
  const params = [player, day, reserve, now + 30000, frame.previous, now, wallet ? null : dailyLimit]
  if (campaign) params.push(frame.generation ?? '', frame.revision, frame.version ?? 0)
  const row = wallet ? await wallet.reserve(reserveTurn(true, wallet.funding), params, now) :
    await query(reserveTurn(campaign), params)
  if (!row) {
    if (campaign && !(await authorize(frame))) return { status: 409, stop: 'sessao' }
    if (wallet && !await wallet.funded()) return { status: 403, stop: 'saldo' }
    const state = await query('SELECT day,spent,turn,ready FROM nival3d_orbe WHERE player=?1', [player])
    if (!state || (frame.previous !== null && frame.previous !== state.turn))
      return { status: 409, stop: 'sessao' }
    if (!wallet && (state.day > day || (state.day === day && state.spent + reserve > dailyLimit)))
      return { status: 429, stop: 'limite' }
    return { status: 429, stop: 'intervalo', delay: Math.max(100, state.ready - now) }
  }

  const ticket = { turn: row.turn, mind: { ...JSON.parse(row.mind), history: JSON.parse(row.history) } }
  if (frame.previous !== null && !ticket.mind.last) {
    await wallet?.settle(0)
    return { status: 409, stop: 'sessao' }
  }
  let reply
  let charge = 0
  try {
    reply = await reflect(key, frame, ticket, fetcher, cost => { charge = cost })
  } catch {
    return { status: 502, stop: 'provedor' }
  } finally {
    await wallet?.settle(charge)
  }
  if (!(await authorize(frame))) return { status: 409, stop: 'sessao' }
  if (Number.isSafeInteger(frame.revision)) {
    reply.mind.revision = frame.revision
    reply.mind.inventoryVersion = frame.version ?? 0
    reply.mind.authorizedTurn = ticket.turn
  }
  const { history, ...mind } = reply.mind
  const saved = await query(confirm, [
    reserve - reply.cost,
    now + interval,
    JSON.stringify(mind),
    player,
    ticket.turn,
    day,
    JSON.stringify(history),
  ])
  return saved ? { status: 200, ...reply.public } : { status: 409, stop: 'sessao' }
}
