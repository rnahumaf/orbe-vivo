import { altitude } from '../public/relief.js'
import { moisture, soloBase } from '../public/soil.js'
import { cell, clamp, noise, portable, round, TILE } from '../public/land.js'
import { intensity, irradiacao, sky } from '../public/environment.js'
import { draw } from './resources.js'

export function forecast(s) {
  const n = draw(s, 'clima', s.climateAt, 56)
  return n < 0.001 ? 'Tempestade de água' : n < 0.17 ? 'Tempestade de areia' :
    n < 0.39 ? 'Vento forte' : n < 0.62 ? 'Poeira em suspensão' : 'Céu aberto'
}

export function instruments(s) {
  const now = sky(s), next = forecast(s)
  const lead = s.climateAt - s.t
  const approaching = next.startsWith('Tempestade') ? clamp(1 - lead / 105, 0, 1) : 0
  const rain = now.chuva ? 1 : next.endsWith('água') ? approaching : 0
  const sand = now.areia ? 1 : next.endsWith('areia') ? approaching : 0
  const local = intensity(now, s.body.x, s.body.y)
  const pressure = round(1007 - 14 * Math.max(rain, sand) * local)
  const humidity = round(6 + 88 * rain)
  const dust = round(0.02 + 0.98 * sand)
  const gust = round((now.vento + (85 - now.vento) * Math.max(sand, rain)) * local)
  const critical = now.chuva || now.areia
  const risk = pressure < 1004 && gust > 22 && (humidity > 26 || dust > 0.23)
  const alert = critical ? s.weather : risk ? (humidity > 26 ? 'Chuva provável' : 'Areia em aproximação') : ''
  return { pressure, humidity, dust, gust, critical, alert, eta: risk && !critical ? Math.ceil(lead) : 0 }
}

export function solar(s, ceu = sky(s)) {
  const p = s.body
  // Com a porta fechada, um contato no teto liga o painel externo ao robô.
  const luz = irradiacao(ceu, p.x, p.y)
  const tilt = p.inside ? 1 : Math.cos(p.pitch) * Math.cos(p.roll)
  return round(36 * luz * tilt * (1 - 0.88 * p.dust))
}

// Uma fração da areia seca sai de cada célula exposta e cai a sotavento.
// A altura de cada vértice guarda o saldo em centésimos de unidade.
function transport(s, key, strength) {
  if (strength < 0.1) return
  const [tx, ty] = key.split(',').map(Number)
  for (let i = 0; i < 22; i++) {
    const x = tx * TILE + 8 * Math.floor(11 * noise(tx, i, s.seed + 150))
    const y = ty * TILE + 8 * Math.floor(11 * noise(ty, i, s.seed + 151))
    if (soloBase(s.seed, x, y) !== 'areia') continue
    const b = y + (noise(x, y, s.seed + 305) > 0.72 ? 8 : 0)
    const from = cell(x, y), to = cell(x + 8, b)
    if (s.soil[from] || s.soil[to]) continue
    const drop = altitude(s, x, y) - altitude(s, x + 8, b)
    const flux = strength * clamp(1 + drop * 0.3, 0.15, 1.7) * (1 - moisture(s, x, y))
    const n = Math.min(120 + (s.drift[from] ?? 0), 120 - (s.drift[to] ?? 0), Math.round(flux))
    if (n <= 0) continue
    s.drift[from] = (s.drift[from] ?? 0) - n
    s.drift[to] = (s.drift[to] ?? 0) + n
  }
}

function cover(s, items, sand, rain, wind) {
  for (const o of items) {
    if (!portable(o) || o.tow || o.anchored || o.links || o.support) continue
    const v = 0.6 + noise(o.x, o.y, s.seed + 2)
    const change = 0.02 * sand * v - 0.06 * rain - 0.003 * wind
    if (change && (o.sand || change > 0)) o.sand = clamp((o.sand ?? 0) + change, 0, 1.3)
  }
}
export function sediment(s, ceu, dt) {
  const sand = ceu.areia ? dt : 0, rain = ceu.chuva ? dt : 0
  const wind = !rain && !sand && ceu.vento > 40 ? dt : 0
  const air = s.air
  air.elapsed += dt
  air.sand += sand
  air.rain += rain
  air.wind += wind
  air.wet = air.wet * Math.exp(-dt / 190) + (rain ? 0.52 * (1 - Math.exp(-dt / 190)) : 0)
  if (!sand && !rain && !wind) return
  cover(s, s.items, sand, rain, wind)
  if (sand || wind) for (const key in s.tiles) {
    const [x, y] = key.split(',').map(Number)
    transport(s, key, (sand * 0.83 + wind * 0.15) * intensity(ceu, x * TILE, y * TILE))
  }
}

// Fora da janela ativa, o clima se integra no relógio da missão. Ao voltar,
// aplique apenas a diferença desde o descarregamento, sem repetir cada passo.
export function catchUp(s, key, region) {
  if (!region.air) return
  const delta = (k) => s.air[k] - region.air[k]
  const elapsed = delta('elapsed')
  if (elapsed <= 0) return
  const loss = Math.exp(-elapsed / 190)
  const rain = s.air.wet - region.air.wet * loss
  s.moisture[key] = region.moisture.map((n) =>
    clamp(Math.round(120 + (n - 120) * loss + 10000 * rain), 0, 10000))
  for (const k in region.wear) {
    s.wear[k] -= 0.08 * elapsed + 3.92 * delta('sand')
    if (s.wear[k] <= 0) delete s.wear[k]
  }
  cover(s, region.items, delta('sand'), delta('rain'), delta('wind'))
  transport(s, key, delta('sand') * 0.83 + delta('wind') * 0.15)
}
