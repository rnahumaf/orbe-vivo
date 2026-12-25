import {
  blocked,
  clamp,
  dist,
  enterableBuilding,
  enterableFurniture,
  label,
  noise,
  position,
  radius,
} from '../public/land.js'
import { buildingFloors, buildingFootprint, buildingSpec } from '../public/city.js'
import { FLOOR_HEIGHT, generateFloorPlan } from '../public/floorplan.js'
import { makeElementTraits } from './crafting.js'

export { FLOOR_HEIGHT, buildingFloors, buildingFootprint }

function materializeFloor(s, building, floorIdx, totalFloors) {
  const plan = generateFloorPlan(building, floorIdx, totalFloors, s.seed)
  const items = plan.items.map((raw) => {
    const item = {
      id: ++s.serial,
      ...raw,
      born: s.t,
    }
    const traits = makeElementTraits(item.type)
    if (traits && !item.traits) item.traits = traits
    if (item.type === 'fruto' && item.species == null) {
      item.species = Math.floor(noise(item.id, 11, s.seed) * 5)
    }
    return item
  })
  return {
    ...plan,
    items,
  }
}

export function ensureInterior(s, building) {
  s.interiors ??= {}
  if (s.interiors[building.id]) return s.interiors[building.id]
  const totalFloors = buildingFloors(building)
  const bounds = buildingFootprint(building)
  const floors = []
  for (let f = 0; f < totalFloors; f++) {
    floors.push(materializeFloor(s, building, f, totalFloors))
  }
  const spec = buildingSpec(building)
  const interior = {
    buildingId: building.id,
    type: building.type,
    name:
      building.type === 'cabana'
        ? 'Cabana de madeira'
        : building.type === 'comodo'
          ? 'Cômodo fechado'
          : building.crafted
            ? 'Casa artesanal do Orbe'
            : spec?.name ?? label[building.type],
    totalFloors,
    bounds,
    floors,
  }
  s.interiors[building.id] = interior
  return interior
}

export function currentInterior(s) {
  const id = s.body?.inside?.buildingId
  return id != null ? s.interiors?.[id] ?? null : null
}

export function currentFloor(s) {
  const interior = currentInterior(s)
  if (!interior) return null
  return interior.floors[s.body.inside.floor] ?? null
}

export function enterBuilding(s, building, emit) {
  if (!enterableBuilding(building)) return null
  const interior = ensureInterior(s, building)
  const floor0 = interior.floors[0]
  const prev = position(s.body)
  s.body.inFurniture = null
  s.body.inside = {
    buildingId: building.id,
    floor: 0,
    exitX: prev.x,
    exitY: prev.y,
  }
  s.body.x = floor0.door.x
  s.body.y = Math.max(floor0.bounds.y0 + 6, floor0.door.y - 5)
  s.body.z = 0
  s.body.height = 0
  s.joy = clamp((s.joy ?? 0.28) + 0.08, 0, 1)
  if (emit) {
    emit('entrada', {
      edificio: building.id,
      nome: interior.name,
      andar: 1,
      totalAndares: interior.totalFloors,
      texto: 'Entrei em ' + interior.name + ' (1º andar).',
    })
  }
  return interior
}

export function exitBuilding(s, emit) {
  const inside = s.body.inside
  if (!inside) return false
  const interior = currentInterior(s)
  const b = s.items.find((o) => o.id === inside.buildingId)
  const candidate = { x: inside.exitX ?? b?.x ?? s.body.x, y: inside.exitY ?? (b ? b.y + radius(b) + 7 : s.body.y) }
  s.body.inside = null
  s.body.inFurniture = null
  s.body.z = 0
  s.body.height = 0
  if (!blocked(s, candidate)) {
    s.body.x = candidate.x
    s.body.y = candidate.y
  } else if (b) {
    // Procura um ponto livre logo à frente da porta
    let placed = false
    for (const [dx, dy] of [
      [0, radius(b) + 7],
      [8, radius(b) + 7],
      [-8, radius(b) + 7],
      [0, radius(b) + 12],
      [radius(b) + 7, 0],
      [-(radius(b) + 7), 0],
    ]) {
      const p = { x: Math.round(b.x + dx), y: Math.round(b.y + dy) }
      if (!blocked(s, p)) {
        s.body.x = p.x
        s.body.y = p.y
        placed = true
        break
      }
    }
    if (!placed) {
      s.body.x = candidate.x
      s.body.y = candidate.y
    }
  }
  if (emit) {
    emit('saida', {
      edificio: inside.buildingId,
      nome: interior?.name ?? 'edificação',
      texto: 'Saí de ' + (interior?.name ?? 'uma edificação') + ' para o exterior.',
    })
  }
  return true
}

export function enterFurniture(s, furn, emit) {
  if (!enterableFurniture(furn)) return false
  s.body.inFurniture = {
    id: furn.id,
    type: furn.type,
    name: label[furn.type] ?? furn.type,
    exitX: s.body.x,
    exitY: s.body.y,
  }
  if (s.body.inside) s.body.inside.furnitureId = furn.id
  s.body.x = furn.x
  s.body.y = furn.y
  s.joy = clamp((s.joy ?? 0.28) + 0.12, 0, 1)
  s.learned.affect = clamp(s.learned.affect + 0.2, -1, 1)
  if (emit) {
    emit('entrou_movel', {
      movel: furn.id,
      tipo: furn.type,
      texto: 'Entrei em ' + (label[furn.type] ?? furn.type).toLowerCase() + ' para me abrigar ou brincar.',
    })
  }
  return true
}

export function exitFurniture(s, emit) {
  const f = s.body.inFurniture
  if (!f) return false
  s.body.inFurniture = null
  if (s.body.inside) s.body.inside.furnitureId = null
  const back = { x: f.exitX, y: f.exitY }
  if (!blocked(s, back)) {
    s.body.x = back.x
    s.body.y = back.y
  } else {
    for (const [dx, dy] of [
      [0, 9],
      [9, 0],
      [-9, 0],
      [0, -9],
    ]) {
      const p = { x: Math.round(f.exitX + dx), y: Math.round(f.exitY + dy) }
      if (!blocked(s, p)) {
        s.body.x = p.x
        s.body.y = p.y
        break
      }
    }
  }
  if (emit) {
    emit('saiu_movel', {
      movel: f.id,
      tipo: f.type,
      texto: 'Saí de ' + f.name.toLowerCase() + '.',
    })
  }
  return true
}

export function useStairs(s, dir, emit) {
  const interior = currentInterior(s)
  const floor = currentFloor(s)
  if (!interior || !floor?.stairs) return null
  const delta = dir === 'descer' ? -1 : 1
  const nextIdx = s.body.inside.floor + delta
  if (nextIdx < 0 || nextIdx >= interior.totalFloors) return null
  const nextFloor = interior.floors[nextIdx]
  s.body.inFurniture = null
  s.body.inside.furnitureId = null
  s.body.inside.floor = nextIdx
  s.body.z = nextIdx * FLOOR_HEIGHT
  if (nextFloor.spawn) {
    s.body.x = nextFloor.spawn.x
    s.body.y = nextFloor.spawn.y
  } else {
    s.body.x = nextFloor.stairs ? nextFloor.stairs.x - 8 : Math.round((nextFloor.bounds.x0 + nextFloor.bounds.x1) * 0.5)
    s.body.y = nextFloor.stairs ? nextFloor.stairs.y : Math.round((nextFloor.bounds.y0 + nextFloor.bounds.y1) * 0.5)
  }
  s.body.energy = Math.max(0, s.body.energy - 0.35)
  s.joy = clamp((s.joy ?? 0.28) + 0.08, 0, 1)
  if (emit) {
    emit('escada', {
      edificio: interior.buildingId,
      direcao: dir,
      andar: nextIdx + 1,
      totalAndares: interior.totalFloors,
      texto:
        (delta > 0 ? 'Subi' : 'Desci') +
        ' as escadas até o ' +
        (nextIdx + 1) +
        'º andar de ' +
        interior.name +
        '.',
    })
  }
  return nextFloor
}
