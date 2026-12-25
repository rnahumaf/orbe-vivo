import { randomInt } from 'node:crypto'
import { populate, perceivedAnimals } from './fauna.js'
import { rhythms, sightLine } from './organism.js'
import { hollowGround, irrigated, order, plantingSites, price, scent, viableSeed } from './field.js'
import { openings } from './navigation.js'
import {
  appearance,
  bounty,
  diversify,
  fruit,
  grassAt,
  grasses,
  plantAge,
  rocks,
  treeStage,
} from '../public/nature.js'
import { exposure, initialTemperature, sky, surfaceHeat, terrain } from '../public/environment.js'
import { canalFlow, coverAt, moisture, muddy, soilName } from '../public/soil.js'
import {
  AVENUE_ORIGIN,
  MAX_RIVER_LEVEL,
  NORTH_ROAD_Y,
  WALK_HALF,
  blockCoords,
  buildingSpec,
  cityZone,
  planBlockLots,
  validateBuildingPlacement,
  validateObjectPlacement,
} from '../public/city.js'
import { prepareGround, updateGround } from './hydrology.js'
import {
  activeItems,
  BAG_LIMIT,
  BAG_MAX_KG,
  BAG_MAX_VOLUME,
  bagLoad,
  builds,
  enterableBuilding,
  enterableFurniture,
  fitsInBag,
  itemWeightKg,
  portable,
  radius,
  TILE,
  EDGE,
  SIGHT,
  UNIT,
  ground,
  stream,
  cell,
  tile,
  noise,
  dist,
  visible,
  solid,
  position,
  stamp,
  description,
  round,
  clamp,
} from '../public/land.js'
import {
  availableMeals,
  bagSummary,
  canDisassemble,
  craftableRecipes,
  RECIPES,
} from './crafting.js'
import { currentFloor, currentInterior } from './interior.js'

export function restoreEnvironment(s) {
  s.body.temperature ??= initialTemperature
  s.body.effort ??= 0
  s.body.z ??= 0
  s.body.inside ??= null
  s.body.inFurniture ??= null
  s.interiors ??= {}
  s.recipes ??= []
  s.soil ??= {}
  s.roofs ??= []
  s.frontiers ??= []
  s.vision ??= 'terreno'
  const oldGround = !s.moisture
  prepareGround(s)
  if (oldGround && Object.keys(s.tiles).length) {
    s.lastLook = null
    if (s.plan?.terreno) s.plan.terreno = terrain(s, s.body.x, s.body.y)
  }
  s.dug ??= {}
  s.aromas ??= {}
  s.joy ??= 0.28
  s.care ??= null
  if (!s.fauna) {
    s.fauna = []
    s.animalSerial = 0
    for (const o of [...s.items, ...s.body.items, ...Object.values(s.seen)]) diversify(s, o, true)
    if (Object.keys(s.tiles).length) populate(s, Object.keys(s.tiles), true)
  }
}
export function create(seed = randomInt(1, 100000000)) {
  const s = {
    seed,
    t: 0,
    clock: 8 * 3600,
    turn: 0,
    level: 14,
    weather: 'Céu aberto',
    climateAt: 240,
    organicAt: 60,
    body: {
      x: 160,
      y: 171,
      energy: 100,
      reserve: 76,
      health: 100,
      wet: 0,
      ill: false,
      sleepUntil: 0,
      items: [],
      coins: 0,
      skill: 0,
      held: false,
    },
    tiles: {},
    items: [],
    serial: 0,
    known: {},
    seen: {},
    memory: [],
    messages: [],
    notes: [],
    route: [],
    legs: [],
    distance: 0,
    plan: null,
    wake: 'Primeiro despertar',
    pause: true,
    reason: '',
    end: null,
    lastTouch: 'Contorno apoiado no chão',
    concepts: {},
    lastLook: null,
    lastAction: null,
    goal: '',
    pending: null,
    reflectionAt: 0,
    attempts: 0,
    noteNumber: 0,
    learned: { sweet: 0, alarm: 0, affect: 0 },
    anchors: [],
    spontaneous: null,
    recallAt: 180,
  }
  restoreEnvironment(s)
  expand(s, true)
  look(s)
  return s
}

export function object(s, type, x, y, wild = false) {
  const item = { id: ++s.serial, type, x: Math.round(x), y: Math.round(y), born: s.t }
  diversify(s, item, wild)
  s.items.push(item)
  return item
}
const URBAN_FIXED = new Set(['loja', 'farmacia', 'casa', 'predio', 'banco', 'poste', 'fonte'])

export function expand(s, initial = false, emit) {
  const first = s.items.length
  const list = [],
    cx = Math.floor(s.body.x / TILE),
    cy = Math.floor(s.body.y / TILE)

  const placeValidatedBuilding = (lot) => {
    if (!validateBuildingPlacement(lot, s.seed, s.items, { body: s.body })) return null
    const b = object(s, lot.type, lot.x, lot.y, !initial)
    b.variant = lot.variant
    b.scale = lot.scale ?? 1
    b.radius = lot.radius ?? Math.round((buildingSpec(b)?.r ?? 17) * b.scale)
    return b
  }

  const placeValidatedObject = (type, x, y, allowedZones, opts = {}) => {
    const probe = { type, x, y, stage: opts.stage ?? 2, size: opts.size ?? 6 }
    if (!validateObjectPlacement(probe, s.seed, allowedZones, s.items, { body: s.body, ...opts })) return null
    const created = object(s, type, x, y, Boolean(opts.wild))
    if (opts.species != null) created.species = opts.species
    if (opts.stage != null) created.stage = opts.stage
    if (opts.size != null) created.size = opts.size
    return created
  }

  if (initial) {
    // 1) Fachada comercial e residencial validada nos quarteirões ao norte da Marginal Norte (y = 2)
    const northRowY = NORTH_ROAD_Y - WALK_HALF - 4 // y = 2 (recuo limpo atrás da calçada norte!)
    for (const [type, x, variant, scale] of [
      ['casa', 82, 1, 1.0],
      ['farmacia', 142, 0, 1.0],
      ['casa', 186, 4, 0.96],
      ['loja', 272, 0, 1.0],
      ['predio', 326, 0, 1.0],
      ['predio', 376, 5, 0.96],
    ]) {
      const spec = buildingSpec({ type, variant })
      placeValidatedBuilding({
        type,
        x,
        y: northRowY,
        variant,
        scale,
        radius: Math.round((spec?.r ?? 17) * scale),
      })
    }

    // 2) Praça Central Beira-Rio, Pitangueira autêntica, chafariz, bancos e postes sobre as calçadas
    placeValidatedObject('arvore', 120, 160, ['parque'], { species: 0, stage: 2, pad: 6 })
    placeValidatedObject('fonte', 142, 194, ['praca'], { pad: 4 })
    placeValidatedObject('banco', 112, 194, ['parque', 'praca'], { pad: 4 })
    placeValidatedObject('banco', 188, 166, ['parque'], { pad: 4 })
    placeValidatedObject('banco', 274, 66, ['parque'], { pad: 4 })
    placeValidatedObject('placa', 202, 70, ['parque'], { pad: 4 })
    placeValidatedObject('tronco', 286, 174, ['parque'], { pad: 4 })
    placeValidatedObject('pedra', 96, 204, ['parque'], { pad: 4, size: 6 })
    placeValidatedObject('fruto', 134, 168, ['parque'], { species: 0, pad: 3 })
    placeValidatedObject('fruto', 184, 184, ['parque'], { pad: 3 })
    placeValidatedObject('erva', 198, 158, ['parque'], { pad: 3 })
    // Arbustos floridos ornamentais em canteiros do Parque Beira-Rio (hibisco, azaleia, manacá, alamanda, jasmim, hortênsia!)
    for (const [ax, ay, asp] of [
      [172, 160, 0],
      [200, 174, 1],
      [160, 206, 2],
      [126, 208, 3],
      [178, 208, 4],
      [256, 172, 5],
      [258, 76, 1],
    ]) {
      placeValidatedObject('arbusto', ax, ay, ['parque'], { species: asp, pad: 3 })
    }
    for (const [px, py] of [
      [211, 160],
      [241, 160],
      [211, 210],
      [241, 210],
      [211, 52],
      [241, 52],
    ]) {
      placeValidatedObject('poste', px, py, ['calcada'], { pad: 6 })
    }
    // Canteiro urbano ajardinado no parque leste (validado contra rio e colisões)
    for (let x = 296; x < 336; x += 14)
      for (let y = 158; y < 176; y += 12)
        placeValidatedObject(x % 3 ? 'broto' : 'erva', x, y, ['parque'], { pad: 3 })
  }

  const minTy = initial ? cy - 2 : cy - 1
  const maxTy = initial ? cy + 2 : cy + 1
  for (let ty = maxTy; ty >= minTy; ty--)
    for (let tx = cx - 1; tx <= cx + (initial ? 3 : 1); tx++) {
      const key = tx + ',' + ty
      if (s.tiles[key] || Math.max(Math.abs(tx), Math.abs(ty)) > EDGE) continue
      list.push(key)
      s.tiles[key] = true

      const x0 = tx * TILE,
        y0 = ty * TILE

      // 1. Quarteirões urbanos subdivididos por lotes arquitetônicos determinísticos (sem invasão de vias ou água!)
      const b0 = blockCoords(x0 + 1, y0 + 1)
      const b1 = blockCoords(x0 + TILE - 1, y0 + TILE - 1)
      for (let by = b0.by; by <= b1.by; by++) {
        for (let bx = b0.bx; bx <= b1.bx; bx++) {
          const lots = planBlockLots(bx, by, s.seed)
          for (const lot of lots) {
            if (Math.floor(lot.x / TILE) !== tx || Math.floor(lot.y / TILE) !== ty) continue
            placeValidatedBuilding(lot)
          }
        }
      }

      // 2. Mobiliário urbano rigorosamente alinhado às calçadas e praças (nunca na pista nem dentro de prédios)
      for (let gy = 12; gy < TILE; gy += 32) {
        for (let gx = 12; gx < TILE; gx += 32) {
          const x = x0 + gx
          const y = y0 + gy
          const z = cityZone(x, y, s.seed, MAX_RIVER_LEVEL)
          if (z === 'calcada') {
            const r = noise(x, y, s.seed + 613)
            if (r < 0.14) placeValidatedObject('poste', x, y, ['calcada'], { pad: 14, wild: true })
            else if (r < 0.22) placeValidatedObject('banco', x, y, ['calcada'], { pad: 12, wild: true })
          } else if (z === 'praca') {
            const r = noise(x, y, s.seed + 619)
            if (r < 0.10) placeValidatedObject('fonte', x, y, ['praca'], { pad: 16, wild: true })
            else if (r < 0.26) placeValidatedObject('banco', x, y, ['praca'], { pad: 10, wild: true })
          }
        }
      }

      // 3. Vegetação e elementos naturais em parques, praças e jardins internos dos quarteirões
      for (let n = 0; n < 36; n++) {
        const x = x0 + Math.floor(noise(tx * 67 + n, ty, s.seed) * TILE)
        const y = y0 + Math.floor(noise(tx, ty * 67 + n, s.seed + 3) * TILE)
        const z = cityZone(x, y, s.seed, MAX_RIVER_LEVEL)
        if (z !== 'parque' && z !== 'quarteirao') continue
        const inPark = z === 'parque'
        const r = noise(x, y, s.seed)
        if (!inPark && r > 0.42) continue
        const type =
          r < 0.30
            ? 'arvore'
            : r < 0.46
              ? 'pedra'
              : r < 0.58
                ? 'fruto'
                : r < 0.78
                  ? 'arbusto'
                  : r < 0.90
                    ? 'erva'
                    : 'broto'
        const spOpt = type === 'arbusto' ? { species: Math.floor(noise(x + 17, y + 31, s.seed + 91) * 6) } : {}
        placeValidatedObject(type, x, y, inPark ? ['parque'] : ['quarteirao'], {
          pad: inPark ? 8 : 6,
          wild: true,
          riverMargin: MAX_RIVER_LEVEL + 6,
          ...spOpt,
        })
      }
    }
  if (list.length) prepareGround(s, list)
  const animalStart = s.fauna.length
  if (list.length) populate(s, list, initial)
  if (list.length && emit) {
    const items = s.items.slice(first)
    if (!initial && items.length) {
      // Uma peça aproveitável por região nova (nunca substitui edificações ou mobiliário urbano).
      const placed = new Set()
      for (const item of items) {
        if (URBAN_FIXED.has(item.type)) continue
        const region = tile(item.x, item.y)
        if (!placed.has(region)) {
          item.type = 'material'
          placed.add(region)
        }
      }
      s.frontiers.push({ regions: list, ids: items.map((o) => o.id), weather: s.weather, at: s.t })
    }
    emit('expansao', { regioes: list, objetos: items, fauna: s.fauna.slice(animalStart) })
  }
  return list
}

export function look(s, leg = null) {
  const p = s.body
  if (!leg && s.lastLook && dist(p, s.lastLook) < 3 && s.t - s.lastLook.at < 3) return
  const near = s.items.filter((o) => dist(p, o) <= SIGHT)
  const w = { tiles: s.tiles, occluders: near.filter(solid) }
  const air = sky(s)
  for (let y = Math.floor(p.y / 8) - 8; y <= Math.floor(p.y / 8) + 8; y++)
    for (let x = Math.floor(p.x / 8) - 8; x <= Math.floor(p.x / 8) + 8; x++) {
      const a = x * 8 + 4,
        b = y * 8 + 4
      if (visible(w, p, a, b)) {
        const key = cell(a, b)
        const soil = coverAt(s, key),
          water = moisture(s, a, b)
        const observed = { level: s.level, soil, wet: muddy(soil, water), at: s.t }
        s.known[key] = observed
        if (leg)
          leg.known[key] = { ...observed, heat: Math.round(surfaceHeat(air, a, b, terrain(s, a, b), water)) }
      }
    }
  for (const [id, o] of Object.entries(s.seen)) {
    if (visible(w, p, o.x, o.y)) delete s.seen[id]
  }
  if (leg)
    for (const [id, o] of Object.entries(leg.seen)) {
      if (visible(w, p, o.x, o.y)) delete leg.seen[id]
    }
  for (const o of near)
    if (visible(w, p, o.x, o.y)) {
      s.seen[o.id] = { ...o }
      if (leg) leg.seen[o.id] = { ...o }
    }
  s.lastLook = { ...position(p), at: s.t }
}
export function nearObjects(s) {
  return activeItems(s)
    .filter((o) => dist(o, s.body) <= SIGHT && visible(s, s.body, o.x, o.y))
    .sort((a, b) => dist(a, s.body) - dist(b, s.body))
    .slice(0, 14)
}
export const landmark = (o) =>
  ['placa', 'loja', 'farmacia', 'abrigo'].includes(o.type) || (o.type === 'casa' && Boolean(o.crafted))

// Só o último registro sensorial. Uma mudança fora de vista não corrige a lembrança.
function bearingsFromMemory(s, nearby) {
  return Object.values(s.seen)
    .filter((o) => landmark(o) && !nearby.some((item) => item.id === o.id))
    .sort((a, b) => dist(a, s.body) - dist(b, s.body))
    .slice(0, 3)
    .map((o) => ({
      aspecto: description[o.type],
      direitaM: round((o.x - s.body.x) / UNIT),
      baixoM: round((o.y - s.body.y) / UNIT),
    }))
}
function properties(o) {
  const t = o.traits
  return {
    forma: t?.form,
    material: o.type === 'pedra' ? rocks[o.composition] : t?.material,
    massaG: t?.grams,
    firmeza: t?.strength,
    construir: builds(o) || undefined,
  }
}

export function sense(s) {
  const p = s.body
  const air = sky(s)
  const rhythm = rhythms(s)
  const inside = s.body.inside
  const interior = currentInterior(s)
  const floor = currentFloor(s)
  const nearby = nearObjects(s)
  const shop = nearby.find((o) => o.type === 'loja')
  const objetos = nearby.map((o) => ({
    sinal: 'v' + o.id,
    aspecto: appearance(o, description[o.type]),
    hipotese: s.concepts[appearance(o, description[o.type])] || undefined,
    direitaM: round((o.x - p.x) / UNIT),
    baixoM: round((o.y - p.y) / UNIT),
    distanciaM: round(dist(p, o) / UNIT),
    alcance: dist(p, o) <= radius(o) + 17,
    portatil: portable(o),
    cabeNaMala: fitsInBag(o),
    pesoKg: portable(o) || o.type === 'mala' ? round(itemWeightKg(o)) : undefined,
    mala: o.type === 'mala' || undefined,
    balcao: o.type === 'loja' || o.type === 'farmacia' || undefined,
    entravel: (!inside && enterableBuilding(o)) || enterableFurniture(o) || undefined,
    desmontavel: canDisassemble(o) || undefined,
    ...properties(o),
    detalhe:
      o.type === 'mala'
        ? `Sua mala no chão (${(o.weightKg ?? 0).toFixed(1).replace('.', ',')} kg · ${(o.items || []).length} itens)`
        : o.type === 'farmacia'
        ? 'Dose única de remédio por 1 moeda para mal-estar após umidade'
        : o.type === 'loja'
          ? 'Encomenda do dia · ' +
            fruit[order(o, s.clock)].name +
            ' por 5 moedas. Outros frutos frescos por 2 ou peças soltas por 3.'
          : o.type === 'placa'
            ? 'Seta para o leste. Balcão de trocas adiante. Uma marca indica a ponte ao sul.'
            : o.type === 'escada_interior'
              ? [o.up ? 'sobe ao andar superior' : null, o.down ? 'desce ao andar inferior' : null]
                  .filter(Boolean)
                  .join(' · ')
              : o.type === 'porta_saida'
                ? 'Saída para o exterior'
                : o.type === 'refeicao'
                  ? o.rot
                    ? 'Refeição estragada'
                    : (o.mealName ?? 'Refeição preparada') + ' · nutre ' + (o.food ?? 50) + ' pts'
                  : o.type === 'fruto'
                    ? (o.rot ? 'Manchas escuras, cheiro azedo' : 'Cheiro ' + fruit[o.species].scent) +
                      (o.gifted ? ' · presente da pessoa' : '')
                    : o.gifted
                      ? 'Presente da pessoa'
                      : undefined,
  }))
  const fauna = inside ? [] : perceivedAnimals(s)
  const focus = sightLine(s)?.signal
  const groundHere = floor ? 'piso_' + floor.material : terrain(s, p.x, p.y)
  const grass = !inside && groundHere === 'grama' ? grassAt(p.x, p.y, s.seed, s.t) : null
  const hollow = inside ? [] : hollowGround(s)
  const samples = []
  for (const dy of [-1, 0, 1])
    for (const dx of [-1, 0, 1]) {
      const x = p.x + UNIT * dx,
        y = p.y + UNIT * dy
      if (!visible(s, p, x, y)) {
        samples.push(null)
        continue
      }
      const kind = terrain(s, x, y)
      samples.push([kind, Math.round(surfaceHeat(air, x, y, kind, moisture(s, x, y)))])
    }
  const flooded = canalFlow(s)
  const noiseWater =
    Array.from({ length: 11 }, (_, i) => ground(p.x, p.y + (i - 5) * 12, s.seed, s.level)).includes('rio') ||
    irrigated(s, p, flooded)
  const activeCare = s.care && s.t <= s.care.until ? s.care : null
  const careTouch =
    activeCare?.kind === 'carinho'
      ? 'Carinho suave da pessoa'
      : activeCare?.kind === 'cocegas'
        ? 'Cócegas divertidas da pessoa'
        : activeCare?.kind === 'alimentar'
          ? 'Alimento oferecido pela pessoa'
          : null
  const craftable = craftableRecipes(p.items, Boolean(inside))
  const meals = availableMeals(p.items)
  const bagSlice = p.items.length <= 24 ? p.items : p.items.slice(0, 24)
  return {
    dia: 1 + Math.floor(s.clock / 86400),
    hora: stamp(s.clock),
    estado: s.wake,
    clima: s.weather,
    luz: inside ? 'interior' : exposure(air, p),
    ambiente:
      inside || p.inFurniture
        ? {
            local: inside ? 'interior' : 'exterior',
            edificio: interior?.name,
            andar: inside ? inside.floor + 1 : 0,
            totalAndares: interior?.totalFloors ?? 0,
            escadaSobe: Boolean(floor?.stairs?.up),
            escadaDesce: Boolean(floor?.stairs?.down),
            dentroDeMovel: p.inFurniture?.name,
          }
        : undefined,
    passagensM: openings(s),
    marcosLembrados: bearingsFromMemory(s, nearby),
    terraParaPlantar: !inside && p.items.some(viableSeed) ? plantingSites(s) : undefined,
    visao: {
      camada: s.vision,
      foco: focus && (objetos.some((o) => o.sinal === focus) || fauna.some((a) => a.sinal === focus))
        ? focus
        : undefined,
      legenda: {
        terreno:
          'Grama verde, terra marrom, barro escuro, água azul, canal de água azul-claro e caminhos ocre.',
        objetos: 'Amarelo ao alcance, verde-água distante, rosa móvel e centro escuro sólido.',
        termica:
          'Do frio ao quente em °C. Azul abaixo de 20, celeste até 24, verde até 28, amarelo até 32, laranja até 36 e vermelho acima.',
      }[s.vision],
      grade: '3×3 de NO a SE, passo de 1 m, [piso, °C], centro sob o corpo. Nulo fora de vista.',
      vizinhanca: samples,
    },
    tato: [
      s.lastTouch,
      groundHere,
      ...(p.inFurniture ? ['Acomodado dentro de ' + p.inFurniture.name.toLowerCase()] : []),
      ...(careTouch ? [careTouch] : []),
      ...(!inside && !p.held && !p.height && !['rio', 'ponte'].includes(groundHere)
        ? ['Solo ' + soilName(s, p.x, p.y) + ' · umidade ' + Math.round(moisture(s, p.x, p.y) * 100) + '%']
        : []),
      ...(grass ? [grasses[grass.species] + ' ' + ['nova', 'crescida', 'madura'][grass.stage]] : []),
      ...(hollow.length ? ['Solo com som oco · ' + hollow.join(', ')] : []),
      p.held ? 'pressão e suspensão' : 'contato com o chão',
    ],
    som: inside
      ? 'ambiente interno abrigado'
      : noiseWater
        ? 'ruído de água corrente'
        : s.weather === 'Chuva'
          ? 'gotas batendo no chão'
          : 'folhas ao vento',
    odor: scent(s),
    corpo: {
      energia: round(p.energy),
      respiracoesPorMin: rhythm.breaths,
      batimentosPorMin: rhythm.pulse,
      temperaturaC: round(p.temperature),
      reserva: round(p.reserve),
      integridade: round(p.health),
      alegria: round(s.joy ?? 0.28),
      afetoRecente: activeCare ? activeCare.kind : undefined,
      umidade: round(p.wet),
      desconforto: p.ill,
      usandoMala: p.bagWorn !== false,
      malaDeixada: p.droppedBag || undefined,
      pesoCarregadoKg: bagLoad(p.items, p.bagWorn !== false).weightKg,
      pesoLimiteKg: p.bagWorn !== false ? BAG_MAX_KG : 2.5,
      volumeCarregadoL: bagLoad(p.items, p.bagWorn !== false).volumeL,
      volumeLimiteL: p.bagWorn !== false ? BAG_MAX_VOLUME : 6,
      esforcoLocomocao: bagLoad(p.items, p.bagWorn !== false).energyMult,
      bolsaCapacidade: BAG_LIMIT,
      bolsaTotal: p.items.length,
      bolsaResumo: p.items.length ? bagSummary(p.items) : undefined,
      bolsa: bagSlice.map((o) => ({
        sinal: 'v' + o.id,
        aspecto: appearance(o, description[o.type]),
        pesoKg: round(itemWeightKg(o)),
        semente: viableSeed(o) || undefined,
        venda: price(o, shop, s.clock) || undefined,
        ...properties(o),
        detalhe: o.rot
          ? 'Cheiro azedo'
          : o.type === 'refeicao'
            ? (o.mealName ?? 'Refeição preparada') + ' · nutre ' + (o.food ?? 50) + ' pts'
            : o.type === 'remedio'
              ? 'Bula do frasco. Dose única em caso de indisposição.'
              : undefined,
      })),
      receitasDisponiveis: craftable.length ? craftable.map((k) => k + ': ' + RECIPES[k].name) : undefined,
      receitasAprendidas: s.recipes?.length ? s.recipes : undefined,
      refeicoesDisponiveis: meals.length ? meals.map((m) => m.id + ': ' + m.name) : undefined,
      moedas: p.coins,
      ultimoImpulso: s.lastAction,
      sinais: [
        round(s.learned.affect),
        round(s.learned.alarm),
        round(objetos.some((o) => o.detalhe?.startsWith('Cheiro doce')) ? s.learned.sweet : 0),
      ],
      fluidez: round(p.skill),
      ecoMotor: s.feedback,
    },
    objetos,
    fauna,
    voz: s.messages.map((m) => m.text),
    intencao: s.goal,
    lembrancas: s.memory.slice(-6),
    referencias: s.anchors,
    evocacao: s.spontaneous,
  }
}

export function ecology(s, emit) {
  if (updateGround(s)) look(s)
  if (s.t >= s.climateAt) {
    const n = noise(Math.floor(s.t), 56, s.seed)
    s.weather = n < 0.33 ? 'Chuva' : n < 0.62 ? 'Nublado' : 'Céu aberto'
    s.level = clamp(s.level + (n < 0.33 ? 3 : -1), 6, 20)
    s.lastLook = null
    look(s)
    s.climateAt = s.t + 120 + Math.floor(noise(13, s.t, s.seed) * 420)
    emit('clima', { tempo: s.weather, largura: s.level })
  }
  if (s.t < s.organicAt) return
  s.organicAt = s.t + 60
  const flooded = canalFlow(s)
  const remove = new Set(),
    changes = []
  for (const o of [...s.items]) {
    const r = noise(o.id, Math.floor(s.t), s.seed),
      age = s.t - o.born
    const watered = irrigated(s, o, flooded)
    if (o.type === 'broto' && (watered ? age > 120 && r < 0.28 : age > 300 && r < 0.11)) {
      o.type = 'arvore'
      o.born = s.t
      o.initialAge = 0
      diversify(s, o)
      changes.push(o)
    } else if (o.type === 'arvore' && o.stage !== treeStage(o, s.t)) {
      o.stage = treeStage(o, s.t)
      changes.push(o)
    } else if (o.type === 'arvore' && r < bounty(o, s.t) * (watered ? 1.45 : 1) && s.items.length < 2500) {
      const x = o.x + 10,
        y = o.y + 6
      if (
        s.tiles[tile(x, y)] &&
        validateObjectPlacement(
          { type: 'fruto', x, y },
          s.seed,
          ['parque', 'praca', 'quarteirao'],
          s.items,
          { pad: 3, riverMargin: MAX_RIVER_LEVEL + 3 },
        )
      ) {
        const drop = object(s, 'fruto', x, y)
        drop.species = o.species
        changes.push(drop)
      }
    } else if (o.type === 'fruto' && !o.rot && age > fruit[o.species].life && r < 0.06) {
      o.rot = true
      changes.push(o)
    } else if (
      (o.rot && r > 0.85) ||
      (['arvore', 'erva'].includes(o.type) && plantAge(o, s.t) > 7200 && r < 0.005)
    )
      remove.add(o.id)
  }
  s.items = s.items.filter((o) => !remove.has(o.id))
  for (const o of s.body.items) {
    if (
      o.type === 'fruto' &&
      !o.rot &&
      s.t - o.born > fruit[o.species].life &&
      noise(o.id, Math.floor(s.t), s.seed) < 0.06
    ) {
      o.rot = true
      changes.push({ ...o, bolsa: true })
    } else if (
      o.type === 'refeicao' &&
      !o.rot &&
      s.t - o.born > (o.life ?? 2400) &&
      noise(o.id, Math.floor(s.t), s.seed) < 0.05
    ) {
      o.rot = true
      changes.push({ ...o, bolsa: true })
    }
  }
  if (changes.length || remove.size) emit('ciclo_organico', { alterados: changes, removidos: [...remove] })
  s.lastLook = null
  look(s)
  if (s.body.wet > 68 && noise(4, Math.floor(s.t), s.seed) < 0.012) s.body.ill = true
}
