import { round, TILE } from '../public/land.js'
import { geoDraw } from './geokey.js'
import { stratum } from './resources.js'

// Fraturas expõem o minério. A rocha hospedeira, a anomalia e o calor
// reforçam a assinatura, sem determinar onde existe material coletável.
const potential = ({ fault, basalt, anomaly, heat }) =>
  0.45 * fault + 0.22 * basalt + 0.2 * anomaly + 0.13 * heat

export function outcropV2(s, i, j) {
  const draw = (lane) => geoDraw(s, 'afloramento', i, j, 0, lane)
  const offset = (lane) => 8 + Math.floor(draw(lane) * (TILE - 16))
  const x = i * TILE + offset(0), y = j * TILE + offset(1)
  const grade = potential(stratum(s, x, y))
  return draw(2) < 0.018 + 0.48 * grade ** 2 ? { x, y } : null
}

const index = (n) => Math.round(100 * n)
export function reading(s, x, y, depth = 0) {
  const rock = stratum(s, x, y, depth)
  const { fault, basalt, water } = rock
  // As colunas antigas têm uma única camada e fluxo proporcional a B × F².
  const heat = rock.heat ?? basalt * fault ** 2
  const anomaly = rock.anomaly ?? (basalt + heat) / 2
  const grade = rock.anomaly == null ? basalt * fault : potential(rock)
  return { fracture: index(fault), hydration: index(water), heat: index(heat), anomaly: index(anomaly), grade: index(grade) }
}

export function mineralV2(s, { x, y }) {
  const rock = stratum(s, x, y)
  const { basalt, heat, water, fault, anomaly } = rock
  const draw = (lane) => geoDraw(s, 'mineral', x, y, 0, lane)
  // Óxidos em basaltos quentes e sulfetos de cobre nas fraturas úmidas.
  // As inclusões variam entre amostras da mesma faixa mineralizada.
  const oxide = 0.56 * basalt + 0.22 * heat + 0.22 * draw(0) > 0.54
  const copper = !oxide && 0.56 * water + 0.16 * anomaly + 0.28 * draw(1) > 0.47
  const grade = 0.68 * potential(rock) + 0.32 * draw(2)
  const inclusions = 0.6 * draw(3) + 0.4 * (1 - anomaly)
  return mineralProperties(oxide, copper, grade, inclusions, fault)
}

export function mineralProperties(oxide, copper, grade, inclusions, fault) {
  const composition = oxide ? 'Magnetita · Fe₃O₄' : copper ? 'Calcopirita · CuFeS₂' : 'Pirita · FeS₂'
  const density = round((oxide ? 5.18 : copper ? 4.2 : 5.01) - 0.21 * inclusions)
  const hardness = round((oxide ? 5.5 : copper ? 3.5 : 6) + 0.5 * grade)
  const conductivity = Math.round((oxide ? 34000 : copper ? 8200 : 1200) * (0.18 + grade) * (1 - 0.6 * inclusions))
  const thermal = round((oxide ? 5 : copper ? 8 : 24) * (1 - 0.4 * inclusions))
  const strength = round(34 * hardness * (1 - 0.35 * fault) * (1 - 0.27 * inclusions))
  return { composition, density, hardness, conductivity, thermal, strength }
}
