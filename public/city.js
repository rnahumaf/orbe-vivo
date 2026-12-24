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

// Arquétipos arquitetônicos variados (compartilhados entre geração de mundo, física e atlas PBR)
export const HOUSE_ARCH = [
  { name: 'Chalé de duas águas', w: 152, h: 182, r: 15 },
  { name: 'Casa colonial com varanda', w: 242, h: 192, r: 23 },
  { name: 'Casa em L com pátio', w: 256, h: 202, r: 24 },
  { name: 'Casa moderna de platibanda', w: 218, h: 174, r: 21 },
  { name: 'Sobradinho estreito de vila', w: 148, h: 238, r: 15 },
  { name: 'Casa de tijolo com garagem', w: 248, h: 192, r: 23 },
  { name: 'Casarão de frontão', w: 236, h: 228, r: 22 },
  { name: 'Casa rústica com alpendre', w: 194, h: 184, r: 19 },
  { name: 'Residência de pedra e madeira', w: 224, h: 194, r: 21 },
  { name: 'Casa térrea de bairro', w: 162, h: 168, r: 16 },
  { name: 'Casas geminadas', w: 272, h: 194, r: 25 },
  { name: 'Casa artesanal do Orbe', w: 166, h: 178, r: 16 },
]
export const CRAFTED_HOUSE_VARIANT = 11

export const BUILDING_ARCH = [
  { name: 'Sobrado histórico de 2 andares', w: 204, h: 250, r: 20 },
  { name: 'Edifício residencial de 3 andares', w: 282, h: 324, r: 26 },
  { name: 'Torre residencial de 4 andares', w: 180, h: 398, r: 18 },
  { name: 'Prédio misto com comércio', w: 268, h: 312, r: 25 },
  { name: 'Edifício modernista de pilotis', w: 296, h: 318, r: 27 },
  { name: 'Edifício de tijolinho (4 andares)', w: 238, h: 384, r: 23 },
  { name: 'Sobrado de esquina escalonado', w: 228, h: 260, r: 21 },
  { name: 'Bloco residencial em terraços', w: 276, h: 364, r: 26 },
]

export const SHOP_ARCH = {
  loja: [
    { name: 'Mercearia de esquina', w: 204, h: 186, r: 19 },
    { name: 'Empório e padaria de bairro', w: 228, h: 194, r: 21 },
  ],
  farmacia: [
    { name: 'Farmácia de bairro', w: 204, h: 186, r: 19 },
    { name: 'Drogaria de esquina', w: 228, h: 198, r: 21 },
  ],
}

export function buildingVariant(o) {
  if (o.type === 'casa') {
    if (o.crafted) return CRAFTED_HOUSE_VARIANT
    return o.variant ?? (o.id || 0) % (HOUSE_ARCH.length - 1)
  }
  if (o.type === 'predio') return o.variant ?? (o.id || 0) % BUILDING_ARCH.length
  if (o.type === 'loja' || o.type === 'farmacia') return o.variant ?? (o.id || 0) % 2
  return 0
}

export function buildingSpec(o) {
  const v = buildingVariant(o)
  if (o.type === 'casa') return HOUSE_ARCH[v] ?? HOUSE_ARCH[0]
  if (o.type === 'predio') return BUILDING_ARCH[v] ?? BUILDING_ARCH[0]
  if (o.type === 'loja' || o.type === 'farmacia') return SHOP_ARCH[o.type][v] ?? SHOP_ARCH[o.type][0]
  return null
}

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
