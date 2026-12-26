import { irradiacao, sky, surfaceHeat } from '../public/environment.js'
import { cell, dist, round, tile, TILE, UNIT, visible } from '../public/land.js'
import { local } from '../public/planet.js'
import { aboveHorizon, altitude } from '../public/relief.js'
import { moisture, terrain } from '../public/soil.js'
import { draw, stratum } from './resources.js'
import { geologyVersion } from './geoversion.js'
import { mineralProperties, mineralV2, outcropV2 } from './prospect.js'
import { instrument as profile, recordTransect } from './transect.js'
import { instruments } from './weather.js'

const scanRadius = 2.5 * UNIT
const contactRadius = 1.1 * UNIT
const records = 32
const fields = new WeakMap()
const decimal = (n) => n.toLocaleString('pt-BR')

// Uma ocorrência por região de 6 m. O local do pouso foi escolhido em
// órbita perto de dois afloramentos. As duas posições exatas, a composição
// e o teor continuam privados até a leitura do instrumento apropriado.
function outcrop(s, key) {
  let cache = fields.get(s.root)
  if (!cache) {
    cache = new Map()
    fields.set(s.root, cache)
  }
  if (cache.has(key)) return cache.get(key)
  const [i, j] = key.split(',').map(Number)
  const offset = (axis, width) => Math.floor(draw(s, 'afloramento', i, j, axis) * width)
  let point = null
  if (geologyVersion(s, i * TILE, j * TILE) === 2) point = outcropV2(s, i, j)
  else if (i === 2 && j === 1) point = { x: 248 + offset(0, 21), y: 166 + offset(1, 11) }
  else if (i === 2 && j === 2) point = { x: 244 + offset(0, 21), y: 199 + offset(1, 10) }
  else if (i < 0 || i > 2 || j < 0 || j > 2) {
    const x = i * TILE + 8 + offset(0, TILE - 16), y = j * TILE + 8 + offset(1, TILE - 16)
    const { fault, basalt } = stratum(s, x, y)
    if (draw(s, 'veio', i, j) < 0.06 + 0.28 * fault * basalt) point = { x, y }
  }
  if (cache.size >= 256) cache.clear()
  cache.set(key, point)
  return point
}

// Valores de simulação. Densidade em g/cm³, dureza Mohs, condutividade
// em S/m, condução térmica em W/(m·K), resistência à compressão em MPa.
function mineral(s, { x, y }) {
  if (geologyVersion(s, x, y) === 2) return mineralV2(s, { x, y })
  const { basalt, water, fault } = stratum(s, x, y)
  const grade = draw(s, 'teor', x, y)
  const inclusions = draw(s, 'inclusões', x, y)
  const oxide = basalt + grade > 1.12
  const copper = !oxide && water + inclusions > 1.03
  return mineralProperties(oxide, copper, grade, inclusions, fault)
}

function conditions(s) {
  const { x, y } = s.body, skyNow = sky(s)
  const water = moisture(s, x, y), pressure = instruments(s).pressure
  const temperature = round(surfaceHeat(skyNow, x, y, terrain(s, x, y), water))
  const solar = Math.round(irradiacao(skyNow, x, y) * 1000)
  const oxygenKPa = round(s.oxigenio * pressure / 1000)
  const climate = { temperature, pressure, oxygenKPa, solar, moisture: round(100 * water) }
  const height = altitude(s, x, y) / UNIT
  const spring = s.tunnels[cell(x, y)]?.shaft && water > 0.16
  const biome = spring ? 'Solo úmido no poço' :
    water > 0.16 && height < 0.2 ? 'Depressão úmida' :
    height > 0.48 ? 'Crista rochosa' : height < -0.48 ? 'Fundo de bacia' :
    pressure < 1004 ? 'Planície sob rajadas' : temperature > 36 && solar > 570 ? 'Planície aquecida' : 'Planície mineral'
  return { biome, climate }
}

const online = (s) => s.root.exoplanet === 1 && !s.end && !s.body.end && !s.body.desligado && !s.body.inside
const exposed = (s, p) => visible(s, s.body, p.x, p.y) && aboveHorizon(s, s.body, local(s.body, p), 0.65)

export function observeScience(s, emit) {
  if (!online(s)) return false
  let detected = false
  const data = s.science ??= { signals: [] }
  Object.assign(data, conditions(s))
  if (!s.body.crossing && s.body.solar >= 1.8) recordTransect(s, data)
  const { x, y } = s.body
  const nearby = new Set()
  // O diâmetro é menor que uma região. Os quatro cantos bastam, inclusive
  // nas emendas entre faces do atlas.
  for (const dx of [-scanRadius, scanRadius]) for (const dy of [-scanRadius, scanRadius])
    nearby.add(tile(x + dx, y + dy))
  for (const key of nearby) {
    if (!s.tiles[key]) continue
    const point = outcrop(s, key)
    if (!point || dist(point, s.body) > scanRadius || !exposed(s, point)) continue
    const id = 'm' + point.x + '.' + point.y
    let signal = data.signals.find((entry) => entry.id === id)
    if (!signal) {
      if (data.signals.length >= records) {
        data.signals.sort((a, b) => a.observedAt - b.observedAt)
        data.signals.shift()
      }
      signal = { id, ...point, stage: 'suspeita', evidence: [] }
      data.signals.push(signal)
      detected = true
      emit?.('afloramento', { id, ...point, texto: 'Reflexo mineral incomum. Aproxime-se a até 1,1 m para medir a densidade.' })
    }
    signal.observedAt = s.t
    signal.available = !s.root.extractions[cell(point.x, point.y)]
  }
  return detected
}

// Ler o relatório não consulta o depósito. Se um concorrente o extrair,
// a indicação antiga continua válida para o orbe até uma nova observação.
const signalView = (item) => ({ ...item, evidence: item.evidence.map((e) => ({ ...e })),
  ...(item.survey && { survey: { ...item.survey } }) })

export function scienceView(s) {
  const data = s.science
  const signals = (data?.signals ?? []).map(signalView)
  const transect = data?.transect?.map((row) => ({ ...row }))
  const survey = transect?.[(data.sampleIndex + 31) % 32]
  signals.sort((a, b) => dist(s.body, a) - dist(s.body, b))
  const tip = s.probe && s.tunnels[s.probe.at(-1)]
  const climate = data?.climate && { ...data.climate }
  let pore
  if (tip?.pore && climate) {
    const { temperature, head } = tip.pore
    // Pressão em hPa, sob uma coluna de água de altura head (m).
    const pressure = round(climate.pressure + 98.1 * head)
    const habitat = !head ? 'Sem água livre' : temperature > 40 ? 'Fratura hidrotermal' :
      climate.oxygenKPa < 5 ? 'Água em atmosfera pobre em oxigênio' : 'Água em contato com a atmosfera'
    pore = { temperature, pressure, habitat }
  }
  return { biome: data?.biome ?? 'Sem leitura', climate, signals, subsurface: tip?.layer, pore,
    ...(survey && { survey: { ...survey }, transect }) }
}

function target(s, id) {
  const signal = s.science?.signals.find((item) => item.id === id)
  if (!signal || !online(s) || s.probe || s.body.crossing) throw new Error('Sinal indisponível na superfície.')
  if (s.body.left || s.body.right || s.body.grasp) throw new Error('Pare o orbe e libere o braço para medir.')
  if (s.body.solar < 1.8) throw new Error('Potência solar insuficiente para a leitura.')
  if (dist(s.body, signal) > contactRadius || !exposed(s, signal)) throw new Error('Aproxime-se a até 1,1 m do sinal visível.')
  return signal
}

export function measureSignal(s, id, advanced, emit) {
  const signal = target(s, id)
  if (signal.advanced || (signal.stage === 'confirmada' && !advanced)) throw new Error('Leitura já registrada com esse instrumento.')
  if (advanced && signal.stage !== 'confirmada') throw new Error('Confirme a composição antes de usar a microssonda.')
  if (advanced && !s.body.items.some((o) => o.type === 'microssonda' && o.durability > 0))
    throw new Error('Instale uma microssonda com ponta útil.')
  const last = signal.evidence.at(-1)
  if (last && round(s.t - last.at) < 1) throw new Error('Aguarde um segundo para estabilizar o instrumento.')
  const { composition, density, hardness, conductivity, thermal, strength } = mineral(s, signal)
  let instrument, texto
  if (advanced) {
    instrument = 'microssonda'
    Object.assign(signal, { thermal, strength, advanced: true })
    texto = 'Microssonda · ' + decimal(thermal) + ' W/(m·K) de condutividade térmica e ' + decimal(strength) + ' MPa de resistência.'
  } else if (signal.stage === 'hipótese') {
    instrument = 'espectrômetro'
    Object.assign(signal, { composition, hardness, conductivity, stage: 'confirmada',
      survey: profile(s, signal.x, signal.y) })
    texto = composition + ' · Composição confirmada por espectro e densidade. Dureza ' + decimal(hardness) + ' Mohs.'
  } else {
    instrument = 'densímetro'
    Object.assign(signal, { density, stage: 'hipótese' })
    texto = 'Densidade de ' + decimal(density) + ' g/cm³. Hipótese de minério metálico. Compare com o espectro.'
  }
  signal.evidence.push({ instrument, at: s.t })
  signal.observedAt = s.t
  signal.available = !s.root.extractions[cell(signal.x, signal.y)]
  const result = signalView(signal)
  emit?.('medida', { ...result, texto })
  return result
}

export function takeSample(s, id, emit) {
  const signal = target(s, id)
  if (signal.stage !== 'confirmada') throw new Error('Confirme a composição antes de coletar.')
  const key = cell(signal.x, signal.y)
  if (s.root.extractions[key]) throw new Error('A porção removível deste afloramento já foi coletada.')
  s.root.extractions[key] = true
  signal.available = false
  signal.observedAt = s.t
  const { hardness, conductivity, composition, density } = signal
  emit?.('amostra', { id, texto: 'Coleta de 480 g concluída. A rocha exposta ainda permite medições.' })
  return { id, kg: 0.48, hardness, conductivity, composition, density }
}
