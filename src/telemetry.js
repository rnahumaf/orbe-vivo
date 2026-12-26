import { clamp, round } from '../public/land.js'
import { terrain, moisture } from '../public/soil.js'
import { instruments } from './weather.js'
import { telemetria } from './robo.js'

const episodes = new Set(['entrada', 'saida', 'descoberta', 'maturacao_observada', 'perda_observada',
  'descendente', 'plantio', 'reparo', 'alerta', 'achado', 'explorador', 'ensaio', 'tunel', 'sinal', 'afloramento', 'medida', 'amostra', 'microssonda'])

// A autobiografia contém só episódios observados pelo próprio robô, com data
// e origem. Uma hipótese nunca se torna uma leitura instrumental.
export function witness(s, type, data) {
  if (!s || !episodes.has(type) || (data.orbe ?? data.player ?? s.player) !== s.player) return
  const text = data.texto ?? data.resultado ?? data.label
  if (typeof text !== 'string' || !text.trim()) return
  const history = s.episodes ??= []
  const measurement = type === 'ensaio' && Number.isFinite(data.variacao) && ['m', 'rad'].includes(data.unidade)
    ? { value: data.variacao, unit: data.unidade } : undefined
  const p = s.body
  const id = (history.at(-1)?.id ?? 0) + 1
  history.push({ id, orbe: s.player, at: s.t, type, text: text.slice(0, 300), measurement,
    leg: s.turn, distance: round(s.distance), x: round(p.x), y: round(p.y),
    shelter: Boolean(p.inside), weather: s.weather, integrity: round(p.integridade) })
  if (history.length > 48) history.splice(1, 1)
}

export function measure(s) {
  const p = s.body, meteo = instruments(s)
  return {
    at: s.t, orbe: s.player, off: Boolean(p.desligado || s.end), solar: round(p.solar), demand: round(p.demanda), temperature: round(p.temperatura),
    integrity: round(p.integridade), wear: round(p.oxidacao), dust: round(p.dust * 100),
    traction: round(clamp(p.grip ?? 0, 0, 1) * 100), speed: telemetria(s).velocidade, distance: round(s.distance),
    pitch: round(p.pitch * 180 / Math.PI), weather: s.weather, pressure: meteo.pressure, humidity: meteo.humidity,
    gust: meteo.gust, soil: terrain(s, p.x, p.y), wet: round(moisture(s, p.x, p.y) * 100),
    shelter: Boolean(p.inside), load: round(p.esforco), x: round(p.x), y: round(p.y),
  }
}

export function observe(s) {
  const records = s.records ??= []
  const last = records.at(-1)
  if (last && s.t < last.at + 2 && s.weather === last.weather && Boolean(s.body.inside) === last.shelter) return
  const point = measure(s)
  const events = []
  if (last) {
    if (point.weather !== last.weather) events.push(point.weather)
    if (point.shelter !== last.shelter) events.push(point.shelter ? 'Sob cobertura' : 'Saída do abrigo')
    if (point.solar < last.solar * 0.6) events.push('Queda de potência')
    if (point.integrity < last.integrity - 0.1) events.push('Dano ao chassi')
  }
  if (events.length) {
    point.event = events.join(' · ')
    witness(s, 'alerta', { texto: point.event })
  }
  records.push(point)
  // Cerca de 30 minutos recentes e dez horas de amostras por minuto.
  if (records.length > 900) {
    const old = records.shift(), archive = s.trends ??= []
    if (old.event || !archive.length || old.at - archive.at(-1).at >= 60) archive.push(old)
    if (archive.length > 600) archive.shift()
  }
}

export function series(s, until = s.t, since = -1) {
  return [...s.trends ?? [], ...s.records ?? []].filter((o) => o.at <= until && o.at > since)
}
