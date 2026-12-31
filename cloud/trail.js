import { emptyLab, recordTrail, recordWork } from '../nival3d/laboratory.js'
import { recordCraft } from '../nival3d/workshop.js'
import { validLocation } from '../nival3d/checkpoints.js'
import { failure, respond } from './auth.js'
import { authorizedAction } from './orbe.js'

// Mesma versão para o chão percorrido, escavações e construções. Nunca
// aceite quantidades, resultados de sorteio ou receitas vindos do cliente.
export async function trail(db, session, row, actions, input, assisted) {
  const payload = { excavate: 'cut', trail: 'points', craft: 'order' }[input.op]
  const fields = ['binding', 'generation', 'landing', 'op', 'revision', 'version', payload]
  if (assisted) fields.push('turn')
  if (Object.keys(input).sort().join(',') !== fields.sort().join(',') || !validLocation(input.landing))
    return failure('Percurso inválido.')
  const before = row?.lab ?? JSON.stringify(emptyLab())
  const lab = JSON.parse(before)
  const stale = () => failure('A expedição mudou. Reabra o lago.', 409)
  if (input.version !== lab.version || (assisted && !await authorizedAction(db, session.player, input))) return stale()
  const now = Date.now()
  const cuts = actions.filter(a => a.action === 'cut').length
  const legacy = actions.filter(a => a.action === 'pick').map(a => a.id)
  let next
  if (input.op === 'excavate') next = recordWork(lab, input.cut, now)
  else if (input.op === 'craft') next = recordCraft(lab, input.order, { cuts, legacy, landing: input.landing })
  else next = recordTrail(lab, input.points, { cuts })
  if (!next || JSON.stringify(next).length > 65536) return failure('Alteração inválida.')
  const check = assisted ? 'AND EXISTS (SELECT 1 FROM nival3d_orbe WHERE player=s.player AND turn=?)' : ''
  const result = await db.prepare(`INSERT INTO nival3d(player,actions,lab,landing)
    SELECT s.player,'[]',?,? FROM sessions s
    WHERE s.digest=? AND s.player=? AND s.expires>? ${check}
    ON CONFLICT(player) DO UPDATE SET lab=excluded.lab,landing=excluded.landing
    WHERE nival3d.actions=? AND nival3d.generation=? AND nival3d.lab=?`)
    .bind(JSON.stringify(next), JSON.stringify(input.landing), session.digest, session.player, now,
      ...(assisted ? [input.turn] : []), row?.actions ?? '[]', input.generation, before).run()
  return result.meta.changes ? respond({ lab: next, now }) : stale()
}
