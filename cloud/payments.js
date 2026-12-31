import { createHmac, timingSafeEqual } from 'node:crypto'
import { failure, radioBinding, respond } from './auth.js'
import { amounts } from './wallet.js'
import { command } from './campaign.js'

async function mercado(env, path, body) {
  const response = await fetch('https://api.mercadopago.com' + path, {
    method: body ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + env.MP_ACCESS_TOKEN, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error('Pagamento indisponível.')
  return response.json()
}

export async function checkout(req, env, session, origin) {
  if (!env.MP_ACCESS_TOKEN || !env.MP_WEBHOOK_SECRET) return failure('Recargas indisponíveis.', 503)
  if (req.method !== 'POST') return failure('Método inválido.', 405)
  const input = await command(req, 512)
  if (input?.binding !== radioBinding(session.player) || !amounts.includes(input.amount))
    return failure('Confira a conta e o valor da recarga.', 400)
  const limited = await env.ENTRIES.limit({ key: 'recarga/' + session.player })
  if (!limited.success) return failure('Aguarde para tentar de novo.', 429)
  const ref = crypto.randomUUID()
  const url = origin + '/nival3d/'
  await env.ACCOUNTS.prepare(`INSERT INTO ai_credit(ref,player,source,amount,updated)
    VALUES(?,?,'mercadopago',?,?)`).bind(ref, session.player, input.amount * 1000000, Date.now()).run()
  const result = await mercado(env, '/checkout/preferences', {
    external_reference: ref, notification_url: origin + '/api/payment?source_news=webhooks',
    items: [{ title: 'Orbe Vivo · Créditos de IA', currency_id: 'BRL', quantity: 1, unit_price: input.amount }],
    back_urls: { success: url, pending: url, failure: url }, auto_return: 'approved',
  })
  const link = new URL(result.init_point)
  if (link.origin !== 'https://www.mercadopago.com.br') return failure('Checkout indisponível.', 503)
  return respond({ checkout: link.href })
}

// O retorno do navegador não comprova nada. Somente uma notificação assinada
// seguida de consulta autenticada ao provedor pode alterar o saldo da conta.
export async function payment(req, env) {
  if (req.method !== 'POST' || !env.MP_ACCESS_TOKEN || !env.MP_WEBHOOK_SECRET) return new Response(null, { status: 403 })
  const id = new URL(req.url).searchParams.get('data.id')
  const request = req.headers.get('x-request-id')
  const signature = req.headers.get('x-signature') ?? ''
  const { ts, v1 } = Object.fromEntries(signature.split(',').map(part => part.trim().split('=')))
  if (!/^\d{1,24}$/.test(id) || !request || !/^\d{10,13}$/.test(ts) || !/^[0-9a-f]{64}$/.test(v1))
    return new Response(null, { status: 400 })
  const expected = createHmac('sha256', env.MP_WEBHOOK_SECRET)
    .update('id:' + id + ';request-id:' + request + ';ts:' + ts + ';').digest()
  if (!timingSafeEqual(expected, Buffer.from(v1, 'hex'))) return new Response(null, { status: 403 })
  const p = await mercado(env, '/v1/payments/' + id)
  const { status, transaction_amount: amount, transaction_amount_refunded: refunded = 0 } = p
  const updated = Date.parse(p.date_last_updated)
  if (String(p.id) !== id || p.live_mode !== true || p.currency_id !== 'BRL' ||
      !amounts.includes(amount) || !Number.isFinite(refunded) || refunded < 0 || refunded > amount ||
      !Number.isFinite(updated) || typeof p.external_reference !== 'string') return respond({ ok: true })
  if (status === 'approved' || ['refunded', 'charged_back', 'cancelled'].includes(status)) {
    const value = status === 'approved' ? Math.round((amount - refunded) * 1000000) : 0
    await env.ACCOUNTS.prepare(`UPDATE ai_credit SET payment=?, confirmed=?, updated=?
      WHERE ref=? AND source='mercadopago' AND amount=? AND
      (payment IS NULL OR (payment=? AND (updated<? OR (updated=? AND confirmed>?))))`)
      .bind(id, value, updated, p.external_reference, amount * 1000000, id, updated, updated, value).run()
  }
  return respond({ ok: true })
}
