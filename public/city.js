import { noise, stream } from './land.js'

// Traçado urbano compartilhado entre a geração de mundo (src/world.js)
// e a renderização fotorrealista (public/shaders.js + public/realistic.js).
// Preserva o corredor verde ribeirinho em y≈69 e y≈172 (compatível com toda
// a simulação de hidrologia e testes) cercado por ruas, calçadas, quarteirões,
// praças, casas, sobrados, lojas e farmácias.

export const BLOCK_W = 192 // avenidas norte-sul: ..., 34, 226 (ponte), 418, ...
export const BLOCK_H = 144 // ruas leste-oeste ao norte de y=26 e ao sul de y=232
export const ROAD_HALF = 11
export const WALK_HALF = 18 // calçada portuguesa de 7 px de cada lado da pista

export const AVENUE_ORIGIN = 226
export const NORTH_ROAD_Y = 24
export const SOUTH_ROAD_Y = 234

// Distância horizontal até a avenida norte-sul mais próxima
export function distToAvenue(x) {
  const k = Math.round((x - AVENUE_ORIGIN) / BLOCK_W)
  return Math.abs(x - (AVENUE_ORIGIN + k * BLOCK_W))
}

// Distância vertical até a rua leste-oeste mais próxima
export function distToStreetY(y) {
  if (y < NORTH_ROAD_Y) {
    const k = Math.round((NORTH_ROAD_Y - y) / BLOCK_H)
    return Math.abs(y - (NORTH_ROAD_Y - k * BLOCK_H))
  }
  if (y > SOUTH_ROAD_Y) {
    const k = Math.round((y - SOUTH_ROAD_Y) / BLOCK_H)
    return Math.abs(y - (SOUTH_ROAD_Y + k * BLOCK_H))
  }
  return Math.min(Math.abs(y - NORTH_ROAD_Y), Math.abs(y - SOUTH_ROAD_Y))
}

export function blockCoords(x, y) {
  const bx = Math.floor((x - AVENUE_ORIGIN) / BLOCK_W)
  let by
  if (y < NORTH_ROAD_Y) by = -1 - Math.floor((NORTH_ROAD_Y - y) / BLOCK_H)
  else if (y > SOUTH_ROAD_Y) by = 1 + Math.floor((y - SOUTH_ROAD_Y) / BLOCK_H)
  else by = 0 // faixa do Parque Linear Beira-Rio
  return { bx, by }
}

export function isParkBlock(bx, by, seed) {
  if (by === 0) return true // corredor ribeirinho com parques e praças centrais
  return noise(bx * 13 + 7, by * 17 + 3, seed + 809) < 0.24
}

// Classifica cada coordenada (x, y) em zonas urbanas coerentes:
// 'rio' | 'ponte' | 'rua' | 'calcada' | 'praca' | 'parque' | 'quarteirao'
export function cityZone(x, y, seed, level = 14) {
  const ry = stream(x, seed)
  const dRiver = Math.abs(y - ry)
  const dAv = distToAvenue(x)
  const dSt = distToStreetY(y)
  const { bx, by } = blockCoords(x, y)

  // Travessia da ponte na Av. da Ponte (x=226)
  if (Math.abs(x - AVENUE_ORIGIN) < ROAD_HALF && dRiver < level + 5) return 'ponte'
  if (dRiver < level + 1) return 'rio'

  // Faixa do Parque Linear Beira-Rio (y entre 44 e 214): avenidas atravessando, praça central e parques ribeirinhos
  if (by === 0) {
    if (dSt <= ROAD_HALF) return 'rua'
    if (dAv <= ROAD_HALF && (Math.abs(x - AVENUE_ORIGIN) < 20 || dRiver > level + 5)) return 'rua'
    if (dSt <= WALK_HALF) return 'calcada'
    if (dAv <= WALK_HALF && (Math.abs(x - AVENUE_ORIGIN) < 24 || dRiver > level + 4)) return 'calcada'
    // Praça pavimentada ao redor do chafariz central (x=142, y=194) + passeios ligando às calçadas
    if (Math.hypot(x - 142, y - 194) < 21) return 'praca'
    if ((Math.abs(x - 142) < 4.5 && y >= 194 && y <= 220) || (Math.abs(y - 194) < 4.5 && x >= 142 && x <= 212))
      return 'calcada'
    // Calçadão de pedra beira-rio nas margens do parque central
    if (dRiver < level + 6.5 && dAv < 130) return 'calcada'
    return 'parque'
  }

  // Malha urbana completa (ruas, cruzamentos, calçadas, praças e quarteirões edificáveis)
  if (dAv <= ROAD_HALF || dSt <= ROAD_HALF) return 'rua'
  if (dAv <= WALK_HALF || dSt <= WALK_HALF) return 'calcada'

  if (isParkBlock(bx, by, seed)) {
    // Praças de bairro com núcleo pavimentado e bordas ajardinadas
    const cx = AVENUE_ORIGIN + (bx + 0.5) * BLOCK_W
    const cy = by < 0 ? NORTH_ROAD_Y + (by + 0.5) * BLOCK_H : SOUTH_ROAD_Y + (by - 0.5) * BLOCK_H
    if (Math.hypot(x - cx, y - cy) < 22) return 'praca'
    return 'parque'
  }

  return 'quarteirao'
}
