import { noise, radius, stream } from './land.js'

// Traçado urbano autoritativo e validador geométrico compartilhado entre
// geração de mundo (src/world.js), interiores (public/floorplan.js, src/interior.js),
// malhas 3D (public/mesh3d.js) e renderização GPU (public/shaders.js).
//
// Invariantes urbanísticos rígidos:
// 1. Nenhuma rua jamais "cai" ou termina dentro do rio: apenas a Av. da Ponte (x=226)
//    atravessa o Parque Linear Beira-Rio por ponte; todas as demais avenidas N-S
//    terminam em cruzamentos em T nas avenidas marginais Norte (y=24) e Sul (y=234).
// 2. Toda edificação ocupa um lote validado 100% dentro de 'quarteirao', fora de ruas,
//    calçadas, parques e com margem de cheia segura acima do nível máximo do rio (level=20).
// 3. Nenhum objeto físico/sólido se sobrepõe ao retângulo real (AABB) de outro objeto.

export const BLOCK_W = 192 // avenidas norte-sul: ..., 34, 226 (ponte), 418, ...
export const BLOCK_H = 144 // ruas leste-oeste ao norte de y=24 e ao sul de y=234
export const ROAD_HALF = 11
export const WALK_HALF = 18 // calçada portuguesa de 7 px de cada lado da pista
export const CORNER_RADIUS = 13 // raio de concordância arredondado nas esquinas dos quarteirões!

export const AVENUE_ORIGIN = 226
export const NORTH_ROAD_Y = 24
export const SOUTH_ROAD_Y = 234
export const MAX_RIVER_LEVEL = 20

// Arquétipos arquitetônicos variados (compartilhados entre geração de mundo, física, 3D e atlas)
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
  { name: 'Sobrado histórico de 2 andares', w: 204, h: 250, r: 20, usage: 'residencial' },
  { name: 'Edifício residencial de 3 andares', w: 282, h: 324, r: 26, usage: 'residencial', solarium: true },
  { name: 'Torre residencial de 4 andares', w: 180, h: 398, r: 18, usage: 'residencial', solarium: true },
  { name: 'Prédio misto com comércio', w: 268, h: 312, r: 25, usage: 'misto' },
  { name: 'Edifício modernista de pilotis', w: 296, h: 318, r: 27, usage: 'escritorio', solarium: true },
  { name: 'Edifício de tijolinho (4 andares)', w: 238, h: 384, r: 23, usage: 'escritorio', solarium: true },
  { name: 'Sobrado de esquina escalonado', w: 228, h: 260, r: 21, usage: 'residencial' },
  { name: 'Bloco residencial em terraços', w: 276, h: 364, r: 26, usage: 'residencial', solarium: true },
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

// Perfil arquitetônico determinístico compartilhado entre exterior 3D (telhado, chaminé, solário)
// e planta baixa de interiores (escritório, residencial, misto, lareira/fogão <-> chaminé sincronizados!).
export function buildingProfile(o, worldSeed = 0) {
  if (!o) return { usage: 'residencial', heating: 'none', hasChimney: false, hasSolarium: false, roofType: 'hipped' }
  const v = buildingVariant(o)
  const hRoll = noise((o.id || 1) * 17 + v * 5, 31, (worldSeed | 0) + 503)

  if (o.type === 'loja' || o.type === 'farmacia') {
    return {
      usage: 'comercial',
      heating: 'none',
      hasChimney: false,
      hasSolarium: false,
      roofType: v % 2 ? 'flat' : 'hipped',
    }
  }
  if (o.type === 'cabana') {
    const heating = hRoll < 0.55 ? 'lareira' : 'fogao'
    return { usage: 'cabana', heating, hasChimney: true, hasSolarium: false, roofType: 'gable' }
  }
  if (o.type === 'comodo') {
    return { usage: 'residencial', heating: 'none', hasChimney: false, hasSolarium: false, roofType: 'flat' }
  }
  if (o.type === 'predio') {
    const spec = BUILDING_ARCH[v] ?? BUILDING_ARCH[0]
    const usage = spec.usage ?? 'residencial'
    const roofType = [0, 3, 6].includes(v) ? 'hipped' : [4, 7].includes(v) ? 'garden' : 'flat'
    const hasSolarium = roofType === 'flat' || roofType === 'garden'
    // Prédios modernos de escritório e torres de laje plana NÃO possuem chaminé de lenha nem lareira!
    // Apenas sobrados históricos de telhado inclinado (v=0, v=6) podem ter lareira ou fogão com chaminé!
    let heating = 'none'
    if (usage === 'residencial' && roofType === 'hipped') {
      heating = hRoll < 0.48 ? 'lareira' : hRoll < 0.82 ? 'fogao' : 'none'
    }
    return { usage, heating, hasChimney: heating !== 'none', hasSolarium, roofType }
  }

  // Casas residenciais (`casa`): casas modernas de platibanda (v=3, v=9) não têm chaminé/lareira;
  // casas de telhado inclinado sorteiam estocasticamente lareira (~45%), fogão a lenha (~35%) ou sem chaminé (~20%)!
  const modernHouse = v === 3 || v === 9
  const roofType = modernHouse ? 'flat' : v === 0 || v === 11 ? 'gable' : 'hipped'
  const heating = modernHouse ? 'none' : hRoll < 0.45 ? 'lareira' : hRoll < 0.80 ? 'fogao' : 'none'
  return {
    usage: 'residencial',
    heating,
    hasChimney: heating !== 'none',
    hasSolarium: modernHouse,
    roofType,
  }
}

// Número autoritativo de pavimentos por edificação (usado por interior.js, mesh3d.js, app.js e realistic.js)
export function buildingFloors(o) {
  if (!o) return 1
  const v = buildingVariant(o)
  if (o.type === 'predio') {
    if ([2, 5, 7].includes(v)) return 4
    if ([1, 3, 4].includes(v)) return 3
    return 2
  }
  if (o.type === 'casa') {
    if (v === 4 || v === 6) return 2
    return 1
  }
  return 1
}

// Pegada retangular 3D exata da edificação no plano do chão (âncora na fachada sul: y = y1)
// Fonte única de verdade entre geração de cidade, plantas de interior, colisões e malhas 3D!
export function buildingFootprint(o) {
  const spec = buildingSpec(o)
  const scale = o.scale ?? 1
  const w =
    o.type === 'cabana' || o.type === 'comodo'
      ? 36
      : Math.max(36, Math.min(58, Math.round(((spec?.w ?? 186) / 4.2) * scale * 0.84)))
  const d =
    o.type === 'cabana' || o.type === 'comodo'
      ? 30
      : Math.max(30, Math.min(38, Math.round(w * 0.66)))
  const x0 = Math.round(o.x - w / 2)
  const y1 = Math.round(o.y)
  return {
    w,
    d,
    x0,
    x1: x0 + w,
    y0: y1 - d,
    y1,
  }
}

export function isBuildingType(type) {
  return ['casa', 'predio', 'loja', 'farmacia', 'cabana', 'comodo'].includes(type)
}

// Caixa envolvente 2D exata (AABB) de qualquer objeto no mundo para detecção rigorosa de sobreposição
export function objectFootprint(o) {
  if (isBuildingType(o.type)) return buildingFootprint(o)
  const x = o.x,
    y = o.y
  if (o.type === 'fonte') return { x0: x - 13, x1: x + 13, y0: y - 12, y1: y + 12 }
  if (o.type === 'banco') return { x0: x - 7, x1: x + 7, y0: y - 3.5, y1: y + 3.5 }
  if (o.type === 'poste') return { x0: x - 2.5, x1: x + 2.5, y0: y - 2.5, y1: y + 2.5 }
  if (o.type === 'placa') return { x0: x - 5.5, x1: x + 5.5, y0: y - 2, y1: y + 2 }
  if (o.type === 'tronco') return { x0: x - 8, x1: x + 8, y0: y - 4, y1: y + 4 }
  if (o.type === 'abrigo' || o.type === 'teto') return { x0: x - 11, x1: x + 11, y0: y - 8, y1: y + 8 }
  if (o.type === 'parede' || o.type === 'mureta') return { x0: x - 7, x1: x + 7, y0: y - 3, y1: y + 3 }
  if (o.type === 'arvore') {
    const r = 4.5 + (o.stage ?? 2) * 1.5
    return { x0: x - r, x1: x + r, y0: y - r, y1: y + r }
  }
  if (o.type === 'arbusto') return { x0: x - 4, x1: x + 4, y0: y - 4, y1: y + 4 }
  const r = Math.max(2.5, radius(o))
  return { x0: x - r, x1: x + r, y0: y - r, y1: y + r }
}

export function boxesOverlap(a, b, pad = 0) {
  return a.x0 - pad < b.x1 && a.x1 + pad > b.x0 && a.y0 - pad < b.y1 && a.y1 + pad > b.y0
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

// Retorna os limites úteis do quarteirão (x0..x1, y0..y1) descontando pistas e calçadas
export function blockInteriorBounds(bx, by) {
  const x0 = AVENUE_ORIGIN + bx * BLOCK_W + WALK_HALF
  const x1 = AVENUE_ORIGIN + (bx + 1) * BLOCK_W - WALK_HALF
  let y0, y1
  if (by < 0) {
    y1 = NORTH_ROAD_Y + (by + 1) * BLOCK_H - WALK_HALF
    y0 = NORTH_ROAD_Y + by * BLOCK_H + WALK_HALF
  } else if (by > 0) {
    y0 = SOUTH_ROAD_Y + (by - 1) * BLOCK_H + WALK_HALF
    y1 = SOUTH_ROAD_Y + by * BLOCK_H - WALK_HALF
  } else {
    y0 = NORTH_ROAD_Y + WALK_HALF
    y1 = SOUTH_ROAD_Y - WALK_HALF
  }
  return { x0, x1, y0, y1 }
}

export function isParkBlock(bx, by, seed) {
  if (by === 0) return true // corredor ribeirinho com parques e praças centrais
  return noise(bx * 13 + 7, by * 17 + 3, seed + 809) < 0.24
}

// Distância com sinal de um retângulo de cantos arredondados (exatamente igual a TERRAIN_FS na GPU!)
export function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r
  const qy = Math.abs(py) - by + r
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r
}

// Distância de canto arredondado (meio-plano duplo com raio r) para as esquinas do Parque Beira-Rio
export function sdCornerFillet(dxIn, dyIn, r) {
  const qx = r - dxIn
  const qy = r - dyIn
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r
}

function smin(a, b, k) {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k))
  return b * (1 - h) + a * h - k * h * (1 - h)
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax,
    pay = py - ay
  const bax = bx - ax,
    bay = by - ay
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / Math.max(1e-6, bax * bax + bay * bay)))
  return Math.hypot(pax - bax * h, pay - bay * h)
}

// Classifica cada coordenada (x, y) em zonas urbanas geometricamente coerentes:
// 'rio' | 'ponte' | 'rua' | 'calcada' | 'praca' | 'parque' | 'quarteirao'
// Garantido: nenhuma pista 'rua' jamais termina ou cai dentro de 'rio', e TODAS as
// esquinas de quarteirões e passeios possuem cantos arredondados realistas!
export function cityZone(x, y, seed, level = 14) {
  const ry = stream(x, seed)
  const dRiver = Math.abs(y - ry)
  const { bx, by } = blockCoords(x, y)
  const walkW = WALK_HALF - ROAD_HALF

  // Travessia da ponte na Av. da Ponte (x=226)
  if (Math.abs(x - AVENUE_ORIGIN) < ROAD_HALF && dRiver < level + 5) return 'ponte'
  if (dRiver < level + 1) return 'rio'

  // Faixa do Parque Linear Beira-Rio (entre Marginal Norte y=24 e Marginal Sul y=234):
  // Apenas a Av. da Ponte (x=226) atravessa o parque e cruza o rio; cantos arredondados em todas as esquinas!
  if (by === 0) {
    const dxBridge = Math.abs(x - AVENUE_ORIGIN) - ROAD_HALF
    const dyMarg = (SOUTH_ROAD_Y - NORTH_ROAD_Y) * 0.5 - ROAD_HALF - Math.abs(y - (NORTH_ROAD_Y + SOUTH_ROAD_Y) * 0.5)
    const dCurb = sdCornerFillet(dxBridge, dyMarg, CORNER_RADIUS)
    if (dCurb > 0) return 'rua'
    if (dCurb > -walkW && (dxBridge > walkW || dRiver >= level + 5)) return 'calcada'
    // Praça circular do chafariz central (142, 194) e passeios com concordâncias suaves (zero cantos pontiagudos!)
    const dPlaza = Math.hypot(x - 142, y - 194) - 21
    if (dPlaza < 0) return 'praca'
    const dPathV = sdSegment(x, y, 142, 194, 142, SOUTH_ROAD_Y - ROAD_HALF) - 4.5
    const dPathH = sdSegment(x, y, 142, 194, AVENUE_ORIGIN - ROAD_HALF, 194) - 4.5
    const dPaths = smin(dPathV, dPathH, 4.0)
    const dWalkPark = smin(-(dCurb + walkW), dPaths, 4.0)
    if (dWalkPark < 0) return 'calcada'
    // Calçadão de pedra beira-rio nas margens do parque central (sempre acima da linha d'água)
    if (dRiver < level + 6.5 && Math.abs(x - AVENUE_ORIGIN) < 130) return 'calcada'
    return 'parque'
  }

  // Malha urbana completa com cantos de quarteirão suavemente arredondados (raio = CORNER_RADIUS)!
  const cx = AVENUE_ORIGIN + (bx + 0.5) * BLOCK_W
  const cy = by < 0 ? NORTH_ROAD_Y + (by + 0.5) * BLOCK_H : SOUTH_ROAD_Y + (by - 0.5) * BLOCK_H
  const dBlock = sdRoundedBox(x - cx, y - cy, BLOCK_W * 0.5 - ROAD_HALF, BLOCK_H * 0.5 - ROAD_HALF, CORNER_RADIUS)
  if (dBlock > 0) return 'rua'
  if (dBlock > -walkW) return 'calcada'

  if (isParkBlock(bx, by, seed)) {
    if (Math.hypot(x - cx, y - cy) < 22) return 'praca'
    return 'parque'
  }

  return 'quarteirao'
}

// Validador rigoroso de lote edificável: testa toda a pegada 3D + recuo contra zonas, cheias e colisões AABB
export function validateBuildingPlacement(candidate, seed, existingItems, opts = {}) {
  const { setback = 3, clearance = 6, body = null } = opts
  if (body && Math.hypot(candidate.x - body.x, candidate.y - body.y) < 34) return false
  const fp = buildingFootprint(candidate)
  const sx0 = fp.x0 - setback,
    sx1 = fp.x1 + setback
  const sy0 = fp.y0 - setback,
    sy1 = fp.y1 + setback

  // Amostra exaustiva de 4 em 4 px sobre toda a pegada + recuo (inclui cantos e perímetro!)
  const xs = [sx0, sx1]
  for (let px = sx0 + 4; px < sx1; px += 4) xs.push(px)
  const ys = [sy0, sy1]
  for (let py = sy0 + 4; py < sy1; py += 4) ys.push(py)

  for (const py of ys) {
    for (const px of xs) {
      if (cityZone(px, py, seed, MAX_RIVER_LEVEL) !== 'quarteirao') return false
      if (Math.abs(py - stream(px, seed)) < MAX_RIVER_LEVEL + 12) return false
    }
  }

  for (const o of existingItems) {
    const pad = o.type === 'arvore' ? Math.max(clearance, 8) : clearance
    if (boxesOverlap(fp, objectFootprint(o), pad)) return false
  }
  return true
}

// Validador rigoroso de objetos urbanos e naturais (árvores, bancos, postes, chafarizes, pedras, frutos)
export function validateObjectPlacement(candidate, seed, allowedZones, existingItems, opts = {}) {
  const { pad = 4, body = null, riverMargin = MAX_RIVER_LEVEL + 4 } = opts
  if (body && Math.hypot(candidate.x - body.x, candidate.y - body.y) < 20) return false
  const fp = objectFootprint(candidate)
  const samples = [
    [candidate.x, candidate.y],
    [fp.x0, fp.y0],
    [fp.x1, fp.y0],
    [fp.x0, fp.y1],
    [fp.x1, fp.y1],
    [(fp.x0 + fp.x1) * 0.5, fp.y0],
    [(fp.x0 + fp.x1) * 0.5, fp.y1],
  ]
  for (const [px, py] of samples) {
    const z = cityZone(px, py, seed, MAX_RIVER_LEVEL)
    if (!allowedZones.includes(z)) return false
    if (Math.abs(py - stream(px, seed)) < riverMargin) return false
  }
  for (const o of existingItems) {
    const extra = isBuildingType(o.type) ? (candidate.type === 'arvore' ? 9 : 6) : pad
    if (boxesOverlap(fp, objectFootprint(o), extra)) return false
  }
  return true
}

// Subdivide um quarteirão edificável em lotes arquitetônicos regulares voltados às ruas,
// com recuo de calçada, recuos laterais entre lotes e jardim interno entre a faixa norte e a sul!
export function planBlockLots(bx, by, seed) {
  if (by === 0 || isParkBlock(bx, by, seed)) return []
  const b = blockInteriorBounds(bx, by)
  const margin = 4
  const xMin = b.x0 + margin
  const xMax = b.x1 - margin
  const yNorthMin = b.y0 + margin
  const ySouthMax = b.y1 - margin
  const lots = []

  const chooseSpec = (rowIdx, slotIdx, xGuess) => {
    const r = noise(bx * 31 + slotIdx * 7 + rowIdx * 13, by * 29 + rowIdx * 11, seed + 521)
    let type = 'casa'
    const isCorner = slotIdx === 0 || xGuess > xMax - 54
    if (rowIdx === 0 && isCorner && r < 0.22) type = 'loja'
    else if (rowIdx === 0 && isCorner && r < 0.34) type = 'farmacia'
    else if (r < 0.56) type = 'predio'

    const count =
      type === 'casa'
        ? HOUSE_ARCH.length - 1
        : type === 'predio'
          ? BUILDING_ARCH.length
          : SHOP_ARCH[type].length
    const variant = Math.floor(noise(bx * 17 + slotIdx * 19, by * 23 + rowIdx * 5, seed + 733) * count)
    const scale =
      Math.round((0.92 + noise(bx * 11 + slotIdx * 3, by * 13 + rowIdx * 9, seed + 739) * 0.16) * 100) / 100
    const spec = buildingSpec({ type, variant })
    const rPhys = Math.max(14, Math.round((spec?.r ?? 17) * scale))
    const fp = buildingFootprint({ type, x: 0, y: 0, variant, scale })
    return { type, variant, scale, radius: rPhys, w: fp.w, d: fp.d }
  }

  // Duas faixas de lotes no quarteirão: faixa sul (encostada na calçada sul) e faixa norte (com jardim central entre elas)
  const rows = [
    { rowIdx: 0, placeY: (d) => ySouthMax },
    { rowIdx: 1, placeY: (d) => yNorthMin + d },
  ]

  for (const row of rows) {
    let cursor = xMin + Math.floor(noise(bx * 7 + row.rowIdx, by * 11, seed + 41) * 5)
    let slot = 0
    while (cursor + 36 <= xMax) {
      let pick = chooseSpec(row.rowIdx, slot, cursor)
      // Se não couber na largura restante do quarteirão, tenta um modelo mais compacto
      if (cursor + pick.w > xMax) {
        pick = {
          type: 'casa',
          variant: slot % 2 ? 0 : 9,
          scale: 0.94,
          radius: 15,
          w: buildingFootprint({ type: 'casa', x: 0, y: 0, variant: slot % 2 ? 0 : 9, scale: 0.94 }).w,
          d: buildingFootprint({ type: 'casa', x: 0, y: 0, variant: slot % 2 ? 0 : 9, scale: 0.94 }).d,
        }
        if (cursor + pick.w > xMax) break
      }
      const cx = Math.round(cursor + pick.w / 2)
      const cy = Math.round(row.placeY(pick.d))
      lots.push({
        type: pick.type,
        x: cx,
        y: cy,
        variant: pick.variant,
        scale: pick.scale,
        radius: pick.radius,
      })
      const sideGap = 8 + Math.floor(noise(bx * 19 + slot, by * 13 + row.rowIdx, seed + 53) * 6)
      cursor += pick.w + sideGap
      slot++
    }
  }
  return lots
}
