import { failure, respond } from './auth.js'

const fields = ['browser', 'mode', 'orientation', 'viewport_w', 'viewport_h', 'canvas_w', 'canvas_h',
  'factor', 'active_ms', 'raf_count', 'draw_count', 'raf_fps', 'draw_fps', 'raf_p95_ms', 'draw_p95_ms',
  'raf_pauses', 'draw_pauses']
const motion = ['pose_count', 'pose_p95_ms', 'pose_pauses', 'captures', 'render_p95_ms']
const tails = ['raf_p99_ms', 'draw_p99_ms']
const motionTails = ['pose_p99_ms', 'render_p99_ms']
const columns = [...fields, ...motion, ...tails, ...motionTails]
const insert = 'INSERT INTO measurements(bucket,' + columns.join(',') + ') VALUES(?' + ',?'.repeat(columns.length) + ')'
const limit = 768
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
const decimal = (n, max) => Number.isFinite(n) && n >= 0 && n <= max && Math.round(n * 100) / 100 === n

function valid(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  const extended = Object.hasOwn(data, 'pose_count')
  const withTails = Object.hasOwn(data, 'raf_p99_ms')
  const expected = [...fields, ...(extended ? motion : []), ...(withTails ? tails : []),
    ...(extended && withTails ? motionTails : [])]
  if (Object.keys(data).length !== expected.length || !expected.every((key) => Object.hasOwn(data, key)) ||
      !['safari-iphone', 'webkit', 'outro'].includes(data.browser) ||
      !['visor', 'global', 'known'].includes(data.mode) ||
      !['viewport_w', 'viewport_h', 'canvas_w', 'canvas_h'].every((key) => integer(data[key], 1, 16384)) ||
      data.orientation !== (data.viewport_w > data.viewport_h ? 'landscape' : 'portrait') ||
      !decimal(data.factor, 4) || !data.factor || !integer(data.active_ms, 8000, 120000)) return false
  for (const stream of ['raf', 'draw']) {
    const count = data[stream + '_count'], p95 = data[stream + '_p95_ms']
    if (!integer(count, stream === 'raf' ? 1 : 0, data.active_ms) ||
        data[stream + '_fps'] !== Math.round(count * 100000 / data.active_ms) / 100 ||
        !integer(data[stream + '_pauses'], 0, count) ||
        (p95 === null ? count > 1 : !count || !decimal(p95, 120000))) return false
  }
  if (extended) {
    const changes = Math.max(0, data.draw_count - 1)
    if (!integer(data.pose_count, 0, changes) || !integer(data.captures, 0, changes)) return false
    const intervals = Math.max(0, data.pose_count - 1)
    if (!integer(data.pose_pauses, 0, Math.min(intervals, Math.floor(data.active_ms / 100))) ||
        (intervals ? !decimal(data.pose_p95_ms, data.active_ms + 0.5) : data.pose_p95_ms !== null) ||
        (data.draw_count ? !decimal(data.render_p95_ms, 120000) : data.render_p95_ms !== null)) return false
  }
  if (withTails) {
    for (const key of extended ? [...tails, ...motionTails] : tails) {
      const p95 = data[key.replace('99', '95')], p99 = data[key]
      const max = key === 'pose_p99_ms' ? data.active_ms + 0.5 : 120000
      if (p95 === null ? p99 !== null : !decimal(p99, max) || p99 < p95) return false
    }
  }
  return true
}

export async function measure(req, env, session) {
  if (!session?.player) return failure('Entre na estação.', 401)
  if (req.method !== 'POST' || req.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
    return failure('Amostra inválida.')
  if (Number(req.headers.get('Content-Length')) > limit) return failure('Amostra muito grande.', 413)
  // A sala inteira divide uma cota separada do acesso às contas.
  const rate = await env.ENTRIES.limit({ key: 'measurements' })
  if (!rate.success) return failure('Aguarde para enviar outra amostra.', 429)
  let data
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let text = '', bytes = 0
    for await (const chunk of req.body) {
      bytes += chunk.length
      if (bytes > limit) return failure('Amostra muito grande.', 413)
      text += decoder.decode(chunk, { stream: true })
    }
    data = JSON.parse(text + decoder.decode())
  } catch { return failure('Amostra inválida.') }
  if (!valid(data)) return failure('Amostra inválida.')
  const db = env.ACCOUNTS
  const minute = Math.floor(Date.now() / 60000)
  await db.batch([
    db.prepare('DELETE FROM measurements WHERE bucket <= ?').bind(minute - 360),
    db.prepare(insert).bind(minute, ...columns.map((key) => data[key] ?? null)),
  ])
  return respond({ ok: true })
}
