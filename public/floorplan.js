import { clamp, noise } from './land.js'
import { boxesOverlap, buildingFloors, buildingFootprint, buildingProfile } from './city.js'

// Motor determinístico, estocástico e arquitetonicamente coerente de plantas baixas 3D.
// Compartilhado entre simulação (src/interior.js) e renderização 3D (public/mesh3d.js).
//
// Invariantes arquitetônicos rigorosos:
// 1. Coerência tipológica real:
//    - Casas residenciais: sala/cozinha no térreo (com lareira OU fogão a lenha somente quando
//      o perfil possui chaminé, ou sofá + bancada moderna quando não há chaminé!) e suítes no topo.
//    - Prédios de escritório (`usage === 'escritorio'`): recepção corporativa no térreo (bancada,
//      sofá, plantas) e salas de escritório nos andares superiores (escrivaninha, cadeiras, armário
//      de arquivo, estantes, mesa de reunião — zero camas, zero fogões, zero chaminés!).
//    - Prédios mistos (`usage === 'misto'`): café/comércio no térreo e apartamentos residenciais acima.
// 2. Sincronia 1-para-1 Chaminé <-> Lareira/Fogão: o campo `chimney` retornado no térreo aponta
//    para a coordenada (x, y) EXATA da chaminé externa no telhado (ou `null` se não houver lareira/fogão).
// 3. Todo móvel direcional possui `facing` ('N'|'S'|'E'|'W') voltado para o interior livre do cômodo.
// 4. Zero sobreposição AABB e 100% caminhável por BFS.

export const WALL_THICKNESS = 1.6
export const FLOOR_HEIGHT = 18

// Alturas exatas dos tampos de mobília para apoio de objetos pequenos (frutos, livros, velas, potes)
export const SURFACE_HEIGHTS = {
  mesa: 5.85,
  bancada: 6.55,
  escrivaninha: 5.95,
}

// Slots locais limpos (sem colidir com fruteira central da mesa, jarras da bancada ou luminária da escrivaninha!)
const SURFACE_SLOTS = {
  mesa: [
    [-2.75, -1.05],
    [2.75, 0.95],
    [-2.55, 1.15],
    [2.55, -1.1],
  ],
  bancada: [
    [0.0, 0.25],
    [-0.95, -0.55],
    [0.95, -0.55],
    [3.45, -0.2],
    [-3.65, 0.25],
  ],
  escrivaninha: [
    [2.65, -0.35],
    [2.55, 1.05],
    [-0.85, -1.55],
  ],
}

export const TABLETOP_TYPES = new Set(['fruto', 'livro', 'vela', 'mel', 'vidro', 'farinha', 'especiaria', 'erva', 'refeicao'])
export const TALL_WALL_BLOCKERS = new Set(['armario', 'estante', 'lareira', 'fogao', 'luminaria'])
export const WINDOW_WALL_BLOCKERS = new Set(['armario', 'estante', 'lareira', 'fogao', 'luminaria', 'cama'])

// Dimensões locais proporcionais (antes da rotação por `facing`: +Y = frente, -Y = costas/parede)
export const FURNITURE_DIMS = {
  mesa: { hw: 4.4, hd: 3.0, solid: true, directional: false },
  escrivaninha: { hw: 4.4, hd: 2.4, solid: true, directional: true },
  cadeira: { hw: 1.9, hd: 1.9, solid: true, directional: true },
  cama: { hw: 3.9, hd: 4.9, solid: true, directional: true },
  sofa: { hw: 4.4, hd: 2.3, solid: true, directional: true },
  armario: { hw: 3.8, hd: 2.3, solid: true, directional: true },
  bau: { hw: 3.6, hd: 2.2, solid: true, directional: true },
  estante: { hw: 3.8, hd: 1.8, solid: true, directional: true },
  fogao: { hw: 3.6, hd: 2.6, solid: true, directional: true },
  lareira: { hw: 4.0, hd: 2.2, solid: true, directional: true },
  bancada: { hw: 4.6, hd: 2.2, solid: true, directional: true },
  luminaria: { hw: 1.5, hd: 1.5, solid: true, directional: false },
  vaso_planta: { hw: 1.7, hd: 1.7, solid: true, directional: false },
  escultura: { hw: 3.4, hd: 3.4, solid: true, directional: false },
  escada_interior: { hw: 6.4, hd: 3.2, solid: false, directional: false },
  porta_saida: { hw: 4.6, hd: 1.3, solid: false, directional: false },
  // Itens pequenos em escala física humana (apoiados em tampos)
  fruto: { hw: 0.78, hd: 0.78, solid: false, directional: false },
  livro: { hw: 1.05, hd: 0.8, solid: false, directional: false },
  vela: { hw: 0.78, hd: 0.78, solid: false, directional: false },
  vidro: { hw: 0.75, hd: 0.75, solid: false, directional: false },
  mel: { hw: 0.82, hd: 0.82, solid: false, directional: false },
  especiaria: { hw: 0.78, hd: 0.78, solid: false, directional: false },
  farinha: { hw: 1.15, hd: 1.05, solid: false, directional: false },
  erva: { hw: 1.0, hd: 1.0, solid: false, directional: false },
  refeicao: { hw: 1.65, hd: 1.65, solid: false, directional: false },
}

function localToWorld2D(parent, lx, ly) {
  const f = parent.facing || 'S'
  if (f === 'N') return { x: parent.x - lx, y: parent.y - ly }
  if (f === 'E') return { x: parent.x + ly, y: parent.y - lx }
  if (f === 'W') return { x: parent.x - ly, y: parent.y + lx }
  return { x: parent.x + lx, y: parent.y + ly }
}

// Calcula intervalos livres [s, e] dentro de [lo, hi] descontando intervalos bloqueados [a, b]
function freeIntervals(lo, hi, blocked) {
  if (hi <= lo) return []
  const merged = blocked
    .map(([a, b]) => [Math.max(lo, a), Math.min(hi, b)])
    .filter(([a, b]) => b > a)
    .sort((u, v) => u[0] - v[0])
  const out = []
  let cur = lo
  for (const [a, b] of merged) {
    if (a > cur) out.push([cur, a])
    if (b > cur) cur = b
  }
  if (cur < hi) out.push([cur, hi])
  return out
}

export function facingVec(facing = 'S') {
  if (facing === 'N') return { x: 0, y: -1 }
  if (facing === 'E') return { x: 1, y: 0 }
  if (facing === 'W') return { x: -1, y: 0 }
  return { x: 0, y: 1 }
}

export function itemDims(type, facing = 'S') {
  const base = FURNITURE_DIMS[type] ?? { hw: 1.6, hd: 1.5, solid: false, directional: false }
  const rotated = facing === 'E' || facing === 'W'
  return {
    hw: rotated ? base.hd : base.hw,
    hd: rotated ? base.hw : base.hd,
    solid: base.solid,
    directional: base.directional,
  }
}

export function interiorItemBox(o) {
  const { hw, hd } = itemDims(o.type, o.facing)
  return { x0: o.x - hw, x1: o.x + hw, y0: o.y - hd, y1: o.y + hd }
}

// Caixa de acesso frontal de um móvel direcional (portas de armário, lareira, fogão, escrivaninha, sofá, cama)
export function frontAccessBox(o, depth = 3.0) {
  const b = interiorItemBox(o)
  const f = o.facing || 'S'
  const margin = 0.5
  if (f === 'S') return { x0: b.x0 + margin, x1: b.x1 - margin, y0: b.y1 + 0.2, y1: b.y1 + depth }
  if (f === 'N') return { x0: b.x0 + margin, x1: b.x1 - margin, y0: b.y0 - depth, y1: b.y0 - 0.2 }
  if (f === 'E') return { x0: b.x1 + 0.2, x1: b.x1 + depth, y0: b.y0 + margin, y1: b.y1 - margin }
  return { x0: b.x0 - depth, x1: b.x0 - 0.2, y0: b.y0 + margin, y1: b.y1 - margin }
}

export function floorStyle(type, floorIdx, seed, usage = 'residencial') {
  if (type === 'farmacia' || type === 'loja') return 'ceramica'
  if (usage === 'escritorio') return floorIdx === 0 ? 'pedra' : 'ceramica'
  if (usage === 'misto' && floorIdx === 0) return 'ceramica'
  if (type === 'cabana') return 'madeira'
  if (floorIdx === 0 && noise(floorIdx, 7, seed) < 0.45) return 'pedra'
  return floorIdx % 2 ? 'taco' : 'madeira'
}

// Caixa exata do poço da escada (canto NE, encostado às paredes Norte e Leste)
export function stairwellRect(bounds) {
  const ix1 = bounds.x1 - WALL_THICKNESS - 0.25
  const iy0 = bounds.y0 + WALL_THICKNESS + 0.25
  const w = 12.8
  const d = 6.4
  return {
    x0: ix1 - w,
    x1: ix1,
    y0: iy0,
    y1: iy0 + d,
    cx: Math.round(ix1 - w * 0.5),
    cy: Math.round(iy0 + d * 0.5),
  }
}

// Verifica por BFS em grade de 2 px se os pontos críticos (entrada/escada/centro) são alcançáveis
export function isFloorWalkable(bounds, placedItems, requiredPoints, holeBox = null) {
  const padWall = WALL_THICKNESS + 2.0
  const x0 = bounds.x0 + padWall,
    x1 = bounds.x1 - padWall
  const y0 = bounds.y0 + padWall,
    y1 = bounds.y1 - padWall
  const step = 2
  const cols = Math.max(1, Math.floor((x1 - x0) / step) + 1)
  const rows = Math.max(1, Math.floor((y1 - y0) / step) + 1)
  const solidBoxes = placedItems
    .filter((o) => itemDims(o.type, o.facing).solid)
    .map((o) => interiorItemBox(o))
  if (holeBox) solidBoxes.push(holeBox)

  const cellOpen = (gx, gy) => {
    const px = x0 + gx * step
    const py = y0 + gy * step
    for (const b of solidBoxes) {
      if (px > b.x0 - 1.8 && px < b.x1 + 1.8 && py > b.y0 - 1.8 && py < b.y1 + 1.8) return false
    }
    return true
  }

  const toGrid = (pt) => [
    clamp(Math.round((pt.x - x0) / step), 0, cols - 1),
    clamp(Math.round((pt.y - y0) / step), 0, rows - 1),
  ]

  const findOpenNear = (pt) => {
    const [cx, cy] = toGrid(pt)
    if (cellOpen(cx, cy)) return [cx, cy]
    for (let rad = 1; rad <= 3; rad++) {
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const nx = cx + dx,
            ny = cy + dy
          if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && cellOpen(nx, ny)) return [nx, ny]
        }
      }
    }
    return null
  }

  const start = findOpenNear(requiredPoints[0])
  if (!start) return false
  const visited = new Uint8Array(cols * rows)
  const queue = [start]
  visited[start[1] * cols + start[0]] = 1
  for (let head = 0; head < queue.length; head++) {
    const [gx, gy] = queue[head]
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = gx + dx,
        ny = gy + dy
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
      const idx = ny * cols + nx
      if (visited[idx] || !cellOpen(nx, ny)) continue
      visited[idx] = 1
      queue.push([nx, ny])
    }
  }

  for (let i = 1; i < requiredPoints.length; i++) {
    const goal = findOpenNear(requiredPoints[i])
    if (!goal || !visited[goal[1] * cols + goal[0]]) return false
  }
  return true
}

// Gera a planta baixa arquitetônica validada e estocasticamente coerente de um pavimento.
export function generateFloorPlan(building, floorIdx, totalFloors = buildingFloors(building), worldSeed = 0) {
  const bounds = buildingFootprint(building)
  const profile = buildingProfile(building, worldSeed)
  const seed = (worldSeed | 0) + (building.id || 1) * 131 + floorIdx * 37
  const { x0, x1, y0, y1 } = bounds
  const ix0 = x0 + WALL_THICKNESS + 0.55
  const ix1 = x1 - WALL_THICKNESS - 0.55
  const iy0 = y0 + WALL_THICKNESS + 0.55
  const iy1 = y1 - WALL_THICKNESS - 0.55
  const cx = Math.round((ix0 + ix1) * 0.5)
  const cy = Math.round((iy0 + iy1) * 0.5)
  const hasUp = floorIdx < totalFloors - 1
  const hasDown = floorIdx > 0

  const items = []
  const reserved = []
  const keyPoints = []

  let door = null
  if (floorIdx === 0) {
    door = { x: cx, y: Math.round(y1 - WALL_THICKNESS - 1.3) }
    items.push({ type: 'porta_saida', x: door.x, y: door.y, facing: 'N' })
    reserved.push({
      x0: door.x - 4.8,
      x1: door.x + 4.8,
      y0: y1 - WALL_THICKNESS - 6.6,
      y1: y1 - WALL_THICKNESS,
    })
    keyPoints.push({ x: door.x, y: Math.round(y1 - WALL_THICKNESS - 4.4) })
  }

  let stairs = null
  let stairwell = null
  if (hasUp || hasDown) {
    stairwell = stairwellRect(bounds)
    const climbDir = 'W'
    stairs = {
      x: stairwell.cx,
      y: stairwell.cy,
      up: hasUp,
      down: hasDown,
      climbDir,
      hole: hasDown ? { x0: stairwell.x0, x1: stairwell.x1, y0: stairwell.y0, y1: stairwell.y1 } : null,
    }
    items.push({
      type: 'escada_interior',
      x: stairwell.cx,
      y: stairwell.cy,
      up: hasUp,
      down: hasDown,
      climbDir,
    })
    reserved.push({
      x0: stairwell.x0 - 3.8,
      x1: ix1,
      y0: iy0,
      y1: Math.min(iy1, stairwell.y1 + 2.2),
    })
    const landingPt =
      floorIdx === 0
        ? { x: Math.round(stairwell.x1 - 2.6), y: Math.min(Math.round(iy1 - 3), Math.round(stairwell.y1 + 2.2)) }
        : { x: Math.max(Math.round(ix0 + 3), Math.round(stairwell.x0 - 2.6)), y: Math.round(stairwell.cy) }
    keyPoints.push(landingPt)
  }

  const spawn = keyPoints[0] ?? { x: cx, y: cy }
  keyPoints.push({ x: cx, y: cy + 1 })

  const holeObstacle = hasDown ? stairwell : null

  const tryPlace = (type, rawX, rawY, facing = 'S', extra = {}) => {
    const dims = itemDims(type, facing)
    const minX = ix0 + dims.hw + 0.05,
      maxX = ix1 - dims.hw - 0.05
    const minY = iy0 + dims.hd + 0.05,
      maxY = iy1 - dims.hd - 0.05
    if (minX > maxX || minY > maxY) return null
    const px = Math.round(clamp(rawX, minX, maxX) * 10) / 10
    const py = Math.round(clamp(rawY, minY, maxY) * 10) / 10
    const box = { x0: px - dims.hw, x1: px + dims.hw, y0: py - dims.hd, y1: py + dims.hd }

    if (box.x0 < ix0 - 0.05 || box.x1 > ix1 + 0.05 || box.y0 < iy0 - 0.05 || box.y1 > iy1 + 0.05) return null

    const candidate = { type, x: px, y: py, facing, ...extra }
    if (dims.directional) {
      const access = frontAccessBox(candidate, type === 'cadeira' ? 1.6 : 3.0)
      if (access.x0 < ix0 || access.x1 > ix1 || access.y0 < iy0 || access.y1 > iy1) return null
      if (type !== 'cadeira') {
        for (const other of items) {
          if (!itemDims(other.type, other.facing).solid) continue
          if (boxesOverlap(access, interiorItemBox(other), 0.15)) return null
        }
      }
    }

    const resPad = dims.solid ? 0.45 : 0.25
    for (const r of reserved) {
      if (boxesOverlap(box, r, resPad)) return null
    }

    for (const other of items) {
      if (other.onSurface) continue
      const oDims = itemDims(other.type, other.facing)
      const isChairAtDesk =
        (type === 'cadeira' && (other.type === 'mesa' || other.type === 'escrivaninha')) ||
        ((type === 'mesa' || type === 'escrivaninha') && other.type === 'cadeira')
      const pad = isChairAtDesk ? 0.25 : dims.solid && oDims.solid ? 0.95 : 0.6
      if (boxesOverlap(box, interiorItemBox(other), pad)) return null
      if (dims.solid && oDims.directional && other.type !== 'cadeira' && !isChairAtDesk) {
        if (boxesOverlap(box, frontAccessBox(other, 2.8), 0.15)) return null
      }
    }

    if (dims.solid && !isFloorWalkable(bounds, [...items, candidate], keyPoints, holeObstacle)) return null

    items.push(candidate)
    return candidate
  }

  // Posiciona itens pequenos (frutos, livros, velas, potes, ervas) EXCLUSIVAMENTE sobre tampos
  // reais (mesa, bancada, escrivaninha) — nunca jogados aleatoriamente no meio do chão!
  const usedSlots = new Map()
  const placeOnSurface = (type, preferredParents, extra = {}) => {
    const dims = itemDims(type, 'S')
    for (const pType of preferredParents) {
      const parent = items.find((o) => o.type === pType && !o.onSurface)
      if (!parent) continue
      const slots = SURFACE_SLOTS[pType]
      const surfaceZ = SURFACE_HEIGHTS[pType]
      if (!slots || surfaceZ == null) continue
      const pBox = interiorItemBox(parent)
      const taken = usedSlots.get(parent) ?? new Set()
      for (let si = 0; si < slots.length; si++) {
        if (taken.has(si)) continue
        const [lx, ly] = slots[si]
        const pos = localToWorld2D(parent, lx, ly)
        const px = Math.round(pos.x * 10) / 10
        const py = Math.round(pos.y * 10) / 10
        const box = { x0: px - dims.hw, x1: px + dims.hw, y0: py - dims.hd, y1: py + dims.hd }
        // Garante que o item pequeno cabe 100% dentro do tampo do móvel
        if (box.x0 < pBox.x0 + 0.15 || box.x1 > pBox.x1 - 0.15 || box.y0 < pBox.y0 + 0.15 || box.y1 > pBox.y1 - 0.15) {
          continue
        }
        // Evita sobreposição com outros itens sobre o mesmo tampo
        let collides = false
        for (const other of items) {
          if (!other.onSurface) continue
          if (boxesOverlap(box, interiorItemBox(other), 0.35)) {
            collides = true
            break
          }
        }
        if (collides) continue
        taken.add(si)
        usedSlots.set(parent, taken)
        const placed = {
          type,
          x: px,
          y: py,
          facing: parent.facing || 'S',
          onSurface: true,
          surfaceType: pType,
          surfaceZ,
          ...extra,
        }
        items.push(placed)
        return placed
      }
    }
    return null
  }

  const againstWall = (type, wall, frac = 0.5, extra = {}) => {
    const wallFacing = { N: 'S', S: 'N', W: 'E', E: 'W' }[wall] ?? 'S'
    const { hw, hd } = itemDims(type, wallFacing)
    const spanX = Math.max(0, ix1 - ix0 - hw * 2)
    const spanY = Math.max(0, iy1 - iy0 - hd * 2)
    let x = cx,
      y = cy
    if (wall === 'N') {
      x = ix0 + hw + spanX * clamp(frac, 0, 1)
      y = iy0 + hd
    } else if (wall === 'S') {
      x = ix0 + hw + spanX * clamp(frac, 0, 1)
      y = iy1 - hd
    } else if (wall === 'W') {
      x = ix0 + hw
      y = iy0 + hd + spanY * clamp(frac, 0, 1)
    } else if (wall === 'E') {
      x = ix1 - hw
      y = iy0 + hd + spanY * clamp(frac, 0, 1)
    }
    return tryPlace(type, x, y, wallFacing, extra)
  }

  const placeAlongWalls = (type, candidates, extra = {}) => {
    for (const [wall, frac] of candidates) {
      const placed = againstWall(type, wall, frac, extra)
      if (placed) return placed
    }
    return null
  }

  let rug = null
  let chimney = null
  const variantRoll = noise(building.id || 1, floorIdx + 11, seed)

  // =========================================================================
  // 1. COMÉRCIO (loja, farmácia ou térreo de prédio misto)
  // =========================================================================
  if (building.type === 'loja' || (profile.usage === 'misto' && floorIdx === 0)) {
    placeAlongWalls('bancada', [['N', 0.12], ['N', 0.45], ['W', 0.18]])
    placeAlongWalls('armario', [['W', 0.14], ['W', 0.85], ['E', 0.85]])
    placeAlongWalls('estante', stairs ? [['E', 0.92], ['S', 0.94], ['W', 0.85]] : [['E', 0.15], ['E', 0.84], ['N', 0.86]])
    placeAlongWalls('vaso_planta', [['S', 0.04], ['S', 0.96], ['N', 0.92]])
    if (profile.usage === 'misto') {
      const tbl = tryPlace('mesa', cx - 1, cy + 1, 'S')
      if (tbl) {
        rug = { x: tbl.x, y: tbl.y, hw: 6.2, hd: 4.5, style: 'warm' }
        tryPlace('cadeira', tbl.x + 6.8, tbl.y, 'W') || tryPlace('cadeira', tbl.x - 6.8, tbl.y, 'E')
      }
    } else {
      placeAlongWalls('bau', [['W', 0.92], ['E', 0.92], ['S', 0.08]])
    }
    placeAlongWalls('luminaria', [['E', 0.95], ['S', 0.94], ['W', 0.5]])
    placeOnSurface('fruto', ['bancada', 'mesa'], { species: Math.floor(noise(1, 7, seed) * 5) })
    placeOnSurface('mel', ['bancada', 'mesa'])
    placeOnSurface('farinha', ['bancada', 'mesa'])
  } else if (building.type === 'farmacia') {
    placeAlongWalls('bancada', [['N', 0.5], ['N', 0.2]])
    placeAlongWalls('armario', [['W', 0.18], ['W', 0.78]])
    placeAlongWalls('estante', [['E', 0.18], ['E', 0.78]])
    placeAlongWalls('vaso_planta', [['S', 0.06], ['S', 0.94]])
    placeAlongWalls('luminaria', [['E', 0.95], ['W', 0.95]])
    placeOnSurface('erva', ['bancada', 'mesa'])
    placeOnSurface('vidro', ['bancada', 'mesa'])
    placeOnSurface('mel', ['bancada', 'mesa'])
  } else if (profile.usage === 'escritorio') {
    // =========================================================================
    // 2. PRÉDIO DE ESCRITÓRIO (recepção corporativa no térreo, salas de trabalho acima!)
    //    ZERO camas, ZERO fogões a lenha, ZERO chaminés, ZERO frutas no chão!
    // =========================================================================
    if (floorIdx === 0) {
      // Recepção / Lobby corporativo moderno
      placeAlongWalls('bancada', [['N', 0.08], ['W', 0.12]])
      placeAlongWalls('sofa', [['W', 0.88], ['E', 0.88], ['S', 0.06]])
      placeAlongWalls('estante', [['E', 0.92], ['S', 0.94], ['W', 0.45]])
      placeAlongWalls('vaso_planta', [['N', 0.44], ['S', 0.04], ['S', 0.96]])
      placeAlongWalls('luminaria', [['S', 0.94], ['W', 0.48], ['E', 0.52]])
      const coffeeTbl = tryPlace('mesa', cx, cy + 1, 'S')
      if (coffeeTbl) {
        rug = { x: coffeeTbl.x, y: coffeeTbl.y, hw: 6.8, hd: 4.8, style: 'slate' }
        tryPlace('cadeira', coffeeTbl.x + 6.8, coffeeTbl.y, 'W') || tryPlace('cadeira', coffeeTbl.x - 6.8, coffeeTbl.y, 'E')
      }
      placeOnSurface('livro', ['mesa', 'bancada'])
    } else {
      // Andar corporativo: escrivaninha executiva + cadeira + arquivo (armario) + estante + mesa de reunião!
      const desk = placeAlongWalls('escrivaninha', [['N', 0.04], ['W', 0.08]])
      if (desk) {
        const fv = facingVec(desk.facing)
        tryPlace('cadeira', desk.x + fv.x * 4.7, desk.y + fv.y * 4.7, desk.facing === 'S' ? 'N' : desk.facing === 'E' ? 'W' : 'S')
      }
      placeAlongWalls('armario', [['W', 0.94], ['S', 0.06], ['E', 0.94], ['S', 0.94]])
      placeAlongWalls('estante', [['E', 0.94], ['S', 0.94], ['S', 0.5], ['W', 0.58]])
      placeAlongWalls('vaso_planta', [['N', 0.44], ['S', 0.96], ['S', 0.04]])
      const meet = tryPlace('mesa', cx + 1, cy + 3, 'S') || tryPlace('mesa', cx, cy + 2, 'S')
      if (meet) {
        rug = { x: meet.x, y: meet.y, hw: 6.4, hd: 4.6, style: 'slate' }
        tryPlace('cadeira', meet.x - 6.8, meet.y, 'E') || tryPlace('cadeira', meet.x + 6.8, meet.y, 'W')
      }
      placeAlongWalls('luminaria', [['S', 0.5], ['W', 0.5], ['E', 0.55]])
      placeOnSurface('livro', ['escrivaninha', 'mesa'])
      placeOnSurface('vidro', ['mesa', 'escrivaninha'])
    }
  } else if (building.type === 'cabana' || building.type === 'comodo') {
    // =========================================================================
    // 3. CABANA RÚSTICA OU CÔMODO ISOLADO
    // =========================================================================
    if (profile.heating !== 'none') {
      const hearth = placeAlongWalls(profile.heating, [['N', 0.08], ['W', 0.12]])
      if (hearth) chimney = { x: hearth.x, y: hearth.y, kind: hearth.type }
    }
    placeAlongWalls('cama', [['N', 0.92], ['E', 0.12], ['W', 0.88]])
    placeAlongWalls('armario', [['W', 0.92], ['E', 0.90], ['S', 0.06]])
    placeAlongWalls('bau', [['E', 0.92], ['S', 0.92], ['S', 0.08]])
    placeAlongWalls('luminaria', [['S', 0.94], ['W', 0.5], ['N', 0.48]])
    const tbl = tryPlace('mesa', cx + 1, cy + 1, 'S') || tryPlace('mesa', cx, cy, 'S')
    if (tbl) rug = { x: tbl.x, y: tbl.y, hw: 6.2, hd: 4.6, style: 'warm' }
    placeOnSurface('fruto', ['mesa', 'bancada'], { species: Math.floor(noise(2, 9, seed) * 5) })
    placeOnSurface('vela', ['mesa', 'bancada'])
  } else if (floorIdx === 0) {
    // =========================================================================
    // 4. TÉRREO RESIDENCIAL (casas e prédios residenciais):
    //    Coerência estrita com chaminé + objetos pequenos SEMPRE sobre bancada/mesa!
    // =========================================================================
    if (profile.heating === 'lareira') {
      const hearth = placeAlongWalls('lareira', [['N', 0.05], ['W', 0.08]])
      if (hearth) chimney = { x: hearth.x, y: hearth.y, kind: 'lareira' }
      placeAlongWalls('sofa', [['W', 0.90], ['E', 0.90], ['S', 0.06]])
      placeAlongWalls('armario', [['E', 0.92], ['W', 0.92], ['S', 0.94]])
    } else if (profile.heating === 'fogao') {
      const stove = placeAlongWalls('fogao', [['N', 0.04], ['W', 0.06]])
      if (stove) chimney = { x: stove.x, y: stove.y, kind: 'fogao' }
      placeAlongWalls('armario', [['W', 0.92], ['W', 0.62], ['E', 0.92], ['S', 0.04]])
      placeAlongWalls('estante', stairs ? [['E', 0.92], ['S', 0.96], ['W', 0.48]] : [['E', 0.14], ['E', 0.88], ['N', 0.86]])
    } else {
      // Residência moderna / tropical SEM chaminé: bancada de cozinha + sofá + planta interna!
      placeAlongWalls('bancada', [['N', 0.05], ['W', 0.08]])
      placeAlongWalls('sofa', [['W', 0.90], ['E', 0.90], ['S', 0.05]])
      placeAlongWalls('armario', [['E', 0.92], ['S', 0.94], ['W', 0.48]])
      placeAlongWalls('vaso_planta', [['S', 0.04], ['S', 0.96], ['N', 0.44]])
    }
    if (!items.some((o) => o.type === 'estante')) {
      placeAlongWalls('estante', stairs ? [['E', 0.92], ['S', 0.95], ['W', 0.52]] : [['E', 0.14], ['E', 0.88], ['N', 0.86]])
    }
    const tbl =
      tryPlace('mesa', cx + 1, cy + 1, 'S') ||
      tryPlace('mesa', cx, cy, 'S') ||
      tryPlace('mesa', cx - 1, cy + 1, 'S')
    if (tbl) {
      rug = { x: tbl.x, y: tbl.y, hw: 6.6, hd: 4.8, style: profile.heating === 'lareira' ? 'warm' : 'terracotta' }
      tryPlace('cadeira', tbl.x + 6.85, tbl.y, 'W')
      tryPlace('cadeira', tbl.x - 6.85, tbl.y, 'E')
    } else {
      rug = { x: cx, y: cy + 1, hw: 6.2, hd: 4.5, style: 'terracotta' }
    }
    // Prefere cantos livres para a luminária, mantendo a parede Norte aberta para janela!
    placeAlongWalls('luminaria', [['S', 0.96], ['S', 0.04], ['W', 0.12], ['N', 0.44], ['W', 0.5]])
    if (profile.heating === 'fogao') placeOnSurface('farinha', ['bancada', 'mesa'])
    placeOnSurface('fruto', ['bancada', 'mesa'], { species: Math.floor(noise(3, 11, seed) * 5) })
    placeOnSurface(variantRoll < 0.5 ? 'livro' : 'vela', ['mesa', 'bancada'])
  } else {
    // =========================================================================
    // 5. ANDARES SUPERIORES RESIDENCIAIS (suíte com cama + guarda-roupa orientado!)
    // =========================================================================
    const bed = placeAlongWalls('cama', [['N', 0.04], ['W', 0.06]])
    placeAlongWalls('armario', [['W', 0.95], ['S', 0.06], ['E', 0.95], ['S', 0.94], ['W', 0.58]])
    if (floorIdx === totalFloors - 1) {
      placeAlongWalls('bau', [['E', 0.95], ['S', 0.94], ['S', 0.06], ['W', 0.95]])
      placeAlongWalls('estante', [['S', 0.5], ['E', 0.65], ['W', 0.65]])
    } else {
      placeAlongWalls('estante', [['E', 0.95], ['S', 0.94], ['S', 0.5], ['W', 0.62]])
      placeAlongWalls('vaso_planta', [['S', 0.04], ['N', 0.42]])
    }
    const tbl =
      tryPlace('mesa', cx + 1, cy + 2, 'S') ||
      tryPlace('mesa', cx, cy + 1, 'S') ||
      tryPlace('mesa', cx + 2, cy + 3, 'S')
    if (tbl) {
      rug = { x: tbl.x, y: tbl.y, hw: 6.4, hd: 4.6, style: floorIdx === totalFloors - 1 ? 'teal' : 'warm' }
      tryPlace('cadeira', tbl.x - 6.85, tbl.y, 'E') || tryPlace('cadeira', tbl.x + 6.85, tbl.y, 'W')
    } else if (bed) {
      rug = { x: cx + 1, y: cy + 2, hw: 6.0, hd: 4.4, style: 'teal' }
    }
    placeAlongWalls('luminaria', [['S', 0.5], ['W', 0.5], ['E', 0.55], ['N', 0.42]])
    placeOnSurface('livro', ['mesa', 'escrivaninha'])
    placeOnSurface(variantRoll < 0.5 ? 'vela' : 'vidro', ['mesa', 'escrivaninha'])
  }

  // =========================================================================
  // 6. SOLUCIONADOR UNIFICADO DE JANELAS E QUADROS EM PAREDES ('N', 'W', 'E')
  //    Garante matematicamente: ZERO quadros sobre janelas, ZERO janelas/quadros
  //    atrás de lareiras, armários, estantes, fogões, luminárias ou escadas!
  // =========================================================================
  const wallSpan = (wall) => (wall === 'N' ? [ix0, ix1] : [iy0, iy1])
  const wallBlockers = (wall, blockerSet, pad = 1.2) => {
    const spans = []
    for (const item of items) {
      if (item.onSurface || !blockerSet.has(item.type)) continue
      const b = interiorItemBox(item)
      if (wall === 'N' && b.y0 <= iy0 + 3.4) spans.push([b.x0 - pad, b.x1 + pad])
      else if (wall === 'W' && b.x0 <= ix0 + 3.4) spans.push([b.y0 - pad, b.y1 + pad])
      else if (wall === 'E' && b.x1 >= ix1 - 3.4) spans.push([b.y0 - pad, b.y1 + pad])
    }
    if (stairwell) {
      if (wall === 'N') spans.push([stairwell.x0 - 1.4, ix1])
      else if (wall === 'E') spans.push([iy0, stairwell.y1 + 1.4])
    }
    return spans
  }

  const windows = []
  for (const wall of ['N', 'E', 'W']) {
    if (windows.length >= 2) break
    const [lo, hi] = wallSpan(wall)
    const free = freeIntervals(lo + 2.4, hi - 2.4, wallBlockers(wall, WINDOW_WALL_BLOCKERS, 1.3))
    free.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))
    if (!free.length) continue
    const [s, e] = free[0]
    const avail = e - s
    if (avail < 4.8) continue
    const winW = Math.min(wall === 'N' ? 6.4 : 5.6, Math.floor((avail - 0.6) * 2) / 2)
    const center = Math.round(((s + e) * 0.5) * 10) / 10
    windows.push({
      wall,
      ...(wall === 'N' ? { x: center } : { y: center }),
      z: 9.7,
      w: winW,
      h: 6.0,
    })
  }

  const paintings = []
  const wallOrder = ['W', 'N', 'E'].sort((a, b) => {
    const hasWinA = windows.some((w) => w.wall === a) ? 1 : 0
    const hasWinB = windows.some((w) => w.wall === b) ? 1 : 0
    return hasWinA - hasWinB
  })
  for (const wall of wallOrder) {
    if (paintings.length >= 2) break
    const [lo, hi] = wallSpan(wall)
    const blocked = wallBlockers(wall, TALL_WALL_BLOCKERS, 1.4)
    for (const win of windows) {
      if (win.wall !== wall) continue
      const c = wall === 'N' ? win.x : win.y
      blocked.push([c - win.w * 0.5 - 2.0, c + win.w * 0.5 + 2.0])
    }
    const free = freeIntervals(lo + 2.2, hi - 2.2, blocked)
    free.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))
    if (!free.length) continue
    const [s, e] = free[0]
    const avail = e - s
    if (avail < 4.4) continue
    const pW = Math.min(4.8, Math.floor((avail - 0.8) * 2) / 2)
    const center = Math.round(((s + e) * 0.5) * 10) / 10
    paintings.push({
      wall,
      ...(wall === 'N' ? { x: center } : { y: center }),
      z: 10.2,
      w: pW,
      h: 3.5,
      palette: (floorIdx + (building.id || 1) + paintings.length) % 3,
    })
  }

  return {
    level: floorIdx,
    usage: profile.usage,
    heating: profile.heating,
    chimney,
    bounds,
    material: floorStyle(building.type, floorIdx, seed, profile.usage),
    door,
    stairs,
    stairwell,
    rug,
    windows,
    paintings,
    spawn,
    items,
  }
}
