import { checkpointName, validLocation } from '../nival3d/checkpoints.js'
import { failure, respond } from './auth.js'

export async function checkpoints(db, player) {
  const { results } = await db.prepare(
    'SELECT id,world,name,saved_at AS savedAt FROM nival3d_checkpoints WHERE player=? ORDER BY saved_at DESC,id',
  ).bind(player).all()
  return results
}

const from = (join = '') => `FROM sessions s ${join} LEFT JOIN nival3d n ON n.player=s.player
  WHERE s.digest=? AND s.player=? AND s.expires>? AND IFNULL(n.generation,'')=?
  AND IFNULL(json_array_length(n.actions),0)=? AND IFNULL(json_extract(n.lab,'$.version'),0)=?`
const current = from()

export async function manageWorld(db, session, input) {
  const { op, id, generation, revision, confirm, version = 0 } = input
  const fields = Object.keys(input).filter(k => k !== 'version').sort().join(',')
  const now = Date.now()
  const state = [session.digest, session.player, now, generation, revision, version]
  const stale = () => failure('A expedição mudou. Reabra o lago.', 409)
  const invalid = () => failure('Checkpoint inválido.')
  if (typeof generation !== 'string' || !Number.isSafeInteger(revision) || !Number.isSafeInteger(version)) return invalid()
  if (op === 'save') {
    if (fields !== 'binding,generation,landing,name,op,revision') return invalid()
    const name = checkpointName(input.name)
    if (!name || !validLocation(input.landing)) return invalid()
    // A sequência e as lembranças vêm da mesma leitura no banco. Nunca
    // salvar autorização, turno, chamada pendente, mensagem ou despesa.
    const key = crypto.randomUUID()
    const result = await db.prepare(`INSERT INTO nival3d_checkpoints(player,id,world,name,saved_at,actions,landing,lab,mind,history)
      SELECT s.player,?,IFNULL(n.world,1),?,?,IFNULL(n.actions,'[]'),?,IFNULL(n.lab,'{"version":0,"samples":[]}'),
        IFNULL(json_remove(o.mind,'$.last','$.revision','$.authorizedTurn','$.inventoryVersion','$.channel','$.consulted'),'{}'),IFNULL(o.history,'[]')
        ${from('LEFT JOIN nival3d_orbe o ON o.player=s.player')}
      RETURNING id,world,name,saved_at AS savedAt`)
      .bind(key, name, now, JSON.stringify(input.landing), ...state).first()
    return result ? respond({ checkpoint: result }) : stale()
  }

  if (confirm !== true) return invalid()
  if (op === 'new') {
    if (fields !== 'binding,confirm,generation,op,revision') return invalid()
  } else {
    if (fields !== 'binding,confirm,generation,id,op,revision' || typeof id !== 'string') return invalid()
    if (op === 'delete') {
      const result = await db.prepare(`DELETE FROM nival3d_checkpoints WHERE player=? AND id=?
        AND EXISTS(SELECT 1 ${current})`).bind(session.player, id, ...state).run()
      return result.meta.changes ? respond({ deleted: id }) : stale()
    }
    if (op !== 'load') return invalid()
  }

  // Cada troca ganha um identificador, mesmo ao restaurar o mesmo ponto.
  // O lote só troca a memória se esta operação efetivamente assumiu a partida.
  const token = crypto.randomUUID()
  const source = op === 'load'
    ? `SELECT s.player,c.actions,c.world,IFNULL(n.next_world,2),?,c.landing,c.lab
       ${from('JOIN nival3d_checkpoints c ON c.player=s.player AND c.id=?')}`
    : `SELECT s.player,'[]',IFNULL(n.next_world,2),IFNULL(n.next_world,2)+1,?,NULL,'{"version":0,"samples":[]}' ${current}`
  const args = op === 'load' ? [id] : []
  const mind = op === 'load'
    ? '(SELECT mind,history FROM nival3d_checkpoints WHERE player=? AND id=?)'
    : "('{}','[]')"
  const [changed] = await db.batch([
    db.prepare(`INSERT INTO nival3d(player,actions,world,next_world,generation,landing,lab) ${source}
      ON CONFLICT(player) DO UPDATE SET actions=excluded.actions,world=excluded.world,
        next_world=excluded.next_world,generation=excluded.generation,landing=excluded.landing,lab=excluded.lab`)
      .bind(token, ...args, ...state),
    db.prepare(`UPDATE nival3d_orbe SET turn=turn+1, (mind,history)=${mind}
      WHERE player=? AND EXISTS(SELECT 1 FROM nival3d WHERE player=? AND generation=?)`)
      .bind(...(op === 'load' ? [session.player, id] : []), session.player, session.player, token),
  ])
  return changed.meta.changes ? respond({ generation: token }) : stale()
}
