import { reserve } from '../nival3d/reflection.mjs'

export const rate = 7
export const hold = reserve * rate
export const amounts = [10, 20, 50]
export const funding = '(SELECT coalesce(sum(confirmed),0) FROM ai_credit WHERE player=?1)'

export async function balance(db, player) {
  const row = await db.prepare(`SELECT ${funding} AS funded,
    coalesce((SELECT used_brl FROM nival3d_orbe WHERE player=?1),0) AS spent,
    (SELECT confirmed FROM ai_credit WHERE player=?1 AND confirmed>0 ORDER BY updated DESC LIMIT 1) AS last`)
    .bind(player).first()
  return { available: row.funded - row.spent, last: row.last, rate, hold }
}

// A mesma reserva trava o turno e o saldo, inclusive entre duas abas.
export function wallet(db, player) {
  const ref = crypto.randomUUID()
  return {
    funding,
    async reserve(sql, params, now) {
      const [decision] = await db.batch([
        db.prepare(sql).bind(...params, hold, ref),
        db.prepare(`INSERT INTO ai_usage(ref,player,turn,created,rate,held)
          SELECT credit_ref,player,turn,?,?,? FROM nival3d_orbe WHERE player=? AND credit_ref=?`)
          .bind(now, rate, hold, player, ref),
      ])
      return decision.results[0]
    },
    async funded() {
      return (await balance(db, player)).available >= hold
    },
    async settle(cost) {
      if (!Number.isSafeInteger(cost) || cost < 0 || cost > reserve) return
      // Um recibo atrasado pode chegar depois de uma troca de mundo.
      // Liberar a diferença uma única vez, sem reabrir o turno antigo.
      await db.batch([
        db.prepare(`UPDATE nival3d_orbe SET used_brl=used_brl-(
          SELECT held-?1*rate FROM ai_usage WHERE player=?2 AND ref=?3)
          WHERE player=?2 AND EXISTS(SELECT 1 FROM ai_usage WHERE player=?2 AND ref=?3 AND cost_usd IS NULL)`)
          .bind(cost, player, ref),
        db.prepare('UPDATE ai_usage SET cost_usd=? WHERE player=? AND ref=? AND cost_usd IS NULL').bind(cost, player, ref),
      ])
    },
  }
}
