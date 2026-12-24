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
  BUILDING_ARCH,
  HOUSE_ARCH,
  SHOP_ARCH,
  buildingSpec,
  cityZone,
} from '../public/city.js'
import { prepareGround, updateGround } from './hydrology.js'
import {
  builds,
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

export function restoreEnvironment(s) {
  s.body.temperature ??= initialTemperature
  s.body.effort ??= 0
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

  function chooseBuilding(type, x, y, forcedVariant = null) {
    const count =
      type === 'casa'
        ? HOUSE_ARCH.length - 1
        : type === 'predio'
          ? BUILDING_ARCH.length
          : SHOP_ARCH[type]?.length ?? 1
    const variant =
      forcedVariant ?? Math.floor(noise(x * 3 + 11, y * 5 + 17, s.seed + 733) * count)
    const scale =
      Math.round((0.9 + noise(x * 7 + 3, y * 11 + 5, s.seed + 739) * 0.24) * 100) / 100
    const spec = buildingSpec({ type, variant })
    const r = Math.max(14, Math.round((spec?.r ?? 17) * scale))
    return { variant, scale, radius: r }
  }

  function buildingBox(type, x, y, variant, scale = 1) {
    const spec = buildingSpec({ type, variant })
    const w = ((spec?.w ?? 196) / 4.2) * scale
    const h = ((spec?.h ?? 186) / 4.2) * scale
    return { x0: x - w * 0.5, x1: x + w * 0.5, yTop: y - h, yBot: y, w, h }
  }

  function canPlaceBuilding(x, y, type, meta) {
    if (ground(x, y, s.seed, 20) !== 'grama') return false
    if (dist({ x, y }, s.body) < 34) return false
    const box = buildingBox(type, x, y, meta.variant, meta.scale)
    // Garante que a base inteira fique no quarteirão e o topo nunca avance sobre a rua ao norte
    if (
      cityZone(box.x0 + 2, y, s.seed, s.level) !== 'quarteirao' ||
      cityZone(box.x1 - 2, y, s.seed, s.level) !== 'quarteirao' ||
      cityZone(box.x0 + 2, y - 16, s.seed, s.level) !== 'quarteirao' ||
      cityZone(box.x1 - 2, y - 16, s.seed, s.level) !== 'quarteirao' ||
      cityZone(x, y - Math.min(box.h * 0.62, 54), s.seed, s.level) === 'rua'
    )
      return false
    for (const o of s.items) {
      if (['casa', 'predio', 'loja', 'farmacia'].includes(o.type)) {
        const ob = buildingBox(o.type, o.x, o.y, o.variant, o.scale ?? 1)
        const hOverlap = box.x0 - 4 < ob.x1 && box.x1 + 4 > ob.x0
        if (!hOverlap) continue
        // Sem sobreposição visual 2.5D: o prédio mais ao sul nunca encobre a porta do prédio ao norte
        const north = box.yBot <= ob.yBot ? box : ob
        const south = box.yBot <= ob.yBot ? ob : box
        if (south.yTop < north.yBot - 6) return false
      } else if (dist(o, { x, y }) <= meta.radius + radius(o) + 4) {
        return false
      }
    }
    return true
  }

  function canPlace(x, y, type, pad = 6, customRadius = null) {
    if (ground(x, y, s.seed, 20) !== 'grama') return false
    if (dist({ x, y }, s.body) < 34) return false
    if (Math.abs(x - AVENUE_ORIGIN) < 16 && Math.abs(y - stream(x, s.seed)) < 32) return false
    const r = customRadius ?? radius({ type })
    return s.items.every((o) => dist(o, { x, y }) > r + radius(o) + pad)
  }

  if (initial) {
    // Praça Central Beira-Rio ao redor do despertar (160, 171) + rua comercial variada na Orla Norte
    const pit = object(s, 'arvore', 124, 154)
    pit.species = 0 // Pitangueira autêntica logo ao lado do Orbe
    pit.stage = 2
    for (const [type, x, y, variant, scale] of [
      ['fruto', 136, 163],
      ['fruto', 183, 182],
      ['erva', 202, 157],
      ['pedra', 102, 204],
      ['fonte', 142, 194],
      ['banco', 112, 182],
      ['banco', 186, 160],
      ['poste', 207, 156],
      ['poste', 245, 156],
      ['poste', 207, 214],
      ['poste', 245, 214],
      ['poste', 207, 44],
      ['poste', 245, 44],
      ['farmacia', 144, 58, 0, 1.0],
      ['loja', 301, 58, 0, 1.0],
      ['casa', 76, 58, 1, 1.0],
      ['casa', 362, 58, 4, 0.96],
      ['predio', 462, 58, 0, 1.0],
      ['banco', 274, 82],
      ['placa', 199, 82],
      ['tronco', 284, 172],
    ]) {
      const created = object(s, type, x, y)
      if (variant != null) {
        created.variant = variant
        created.scale = scale ?? 1
        const spec = buildingSpec(created)
        if (spec) created.radius = Math.round(spec.r * created.scale)
      }
    }
    // Canteiro urbano ajardinado no parque leste
    for (let x = 294; x < 336; x += 12)
      for (let y = 148; y < 166; y += 10) object(s, x % 3 ? 'broto' : 'erva', x, y)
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

      // 1. Quarteirões urbanos com lotes orgânicos, dimensões variadas e zero sobreposição de fachadas
      // Percorre faixas de sul para norte para abrigar desde casas térreas até edifícios de 4 andares dentro do quarteirão
      for (const baseGy of [70, 44, 18, 86]) {
        let cursorX = 8 + Math.floor(noise(tx * 13 + baseGy, ty * 29, s.seed + 41) * 10)
        while (cursorX < TILE - 2) {
          const gy = baseGy + Math.floor((noise(tx * 19 + cursorX, ty * 23 + baseGy, s.seed + 37) - 0.5) * 8)
          const x = x0 + cursorX
          const y = y0 + gy
          const z = cityZone(x, y, s.seed, s.level)
          if (z !== 'quarteirao') {
            cursorX += 16
            continue
          }
          const r = noise(x, y, s.seed + 521)
          const nearAnyStreet =
            cityZone(x, y + 24, s.seed, s.level) === 'calcada' ||
            cityZone(x, y - 24, s.seed, s.level) === 'calcada' ||
            cityZone(x - 24, y, s.seed, s.level) === 'calcada' ||
            cityZone(x + 24, y, s.seed, s.level) === 'calcada'
          if (r < 0.88) {
            let bType = 'casa'
            if (nearAnyStreet && r < 0.13) bType = 'loja'
            else if (nearAnyStreet && r < 0.19) bType = 'farmacia'
            else if (r < 0.54) bType = 'predio'
            let meta = chooseBuilding(bType, x, y)
            let placed = canPlaceBuilding(x, y, bType, meta)
            if (!placed && bType === 'predio') {
              for (const alt of [
                (meta.variant + 2) % BUILDING_ARCH.length,
                (meta.variant + 5) % BUILDING_ARCH.length,
                6,
                0,
              ]) {
                meta = chooseBuilding('predio', x, y, alt)
                placed = canPlaceBuilding(x, y, bType, meta)
                if (placed) break
              }
            }
            if (!placed && bType === 'predio') {
              bType = 'casa'
              meta = chooseBuilding('casa', x, y)
              placed = canPlaceBuilding(x, y, bType, meta)
            }
            if (placed) {
              const b = object(s, bType, x, y, true)
              Object.assign(b, meta)
              cursorX += Math.round(meta.radius * 2 + 6 + noise(x + 3, y, s.seed + 53) * 12)
              continue
            }
          } else if (r < 0.96 && canPlace(x, y, 'arvore', 6)) {
            object(s, 'arvore', x, y, true)
          }
          cursorX += 16
        }
      }

      // 2. Mobiliário urbano nas calçadas (postes de iluminação, bancos, árvores de calçada)
      for (let gy = 10; gy < TILE; gy += 32) {
        for (let gx = 10; gx < TILE; gx += 32) {
          const x = x0 + gx
          const y = y0 + gy
          const z = cityZone(x, y, s.seed, s.level)
          if (z === 'calcada') {
            const r = noise(x, y, s.seed + 613)
            if (r < 0.14 && canPlace(x, y, 'poste', 14)) object(s, 'poste', x, y, true)
            else if (r < 0.22 && canPlace(x, y, 'banco', 12)) object(s, 'banco', x, y, true)
            else if (r < 0.30 && canPlace(x, y, 'arvore', 10)) object(s, 'arvore', x, y, true)
          } else if (z === 'praca') {
            const r = noise(x, y, s.seed + 619)
            if (r < 0.12 && canPlace(x, y, 'fonte', 18)) object(s, 'fonte', x, y, true)
            else if (r < 0.30 && canPlace(x, y, 'banco', 10)) object(s, 'banco', x, y, true)
          }
        }
      }

      // 3. Vegetação e elementos naturais em parques, praças e quintais urbanos
      for (let n = 0; n < 38; n++) {
        const x = x0 + Math.floor(noise(tx * 67 + n, ty, s.seed) * TILE)
        const y = y0 + Math.floor(noise(tx, ty * 67 + n, s.seed + 3) * TILE)
        const z = cityZone(x, y, s.seed, s.level)
        if (z === 'rua' || z === 'calcada' || z === 'ponte' || z === 'rio') continue
        const inPark = z === 'parque' || z === 'praca'
        const r = noise(x, y, s.seed)
        if (!inPark && r > 0.42) continue
        const type =
          r < 0.38 ? 'arvore' : r < 0.56 ? 'pedra' : r < 0.70 ? 'fruto' : r < 0.88 ? 'erva' : 'broto'
        const minPad = inPark ? 10 : 8
        if (!canPlace(x, y, type, minPad)) continue
        object(s, type, x, y, true)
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
  return s.items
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
    balcao: o.type === 'loja' || o.type === 'farmacia' || undefined,
    ...properties(o),
    detalhe:
      o.type === 'farmacia'
        ? 'Dose única de remédio por 1 moeda para mal-estar após umidade'
        : o.type === 'loja'
          ? 'Encomenda do dia · ' +
            fruit[order(o, s.clock)].name +
            ' por 5 moedas. Outros frutos frescos por 2 ou peças soltas por 3.'
          : o.type === 'placa'
            ? 'Seta para o leste. Balcão de trocas adiante. Uma marca indica a ponte ao sul.'
            : o.type === 'fruto'
              ? (o.rot ? 'Manchas escuras, cheiro azedo' : 'Cheiro ' + fruit[o.species].scent) +
                (o.gifted ? ' · presente da pessoa' : '')
              : o.gifted
                ? 'Presente da pessoa'
                : undefined,
  }))
  const fauna = perceivedAnimals(s)
  const focus = sightLine(s)?.signal
  const groundHere = terrain(s, p.x, p.y)
  const grass = groundHere === 'grama' ? grassAt(p.x, p.y, s.seed, s.t) : null
  const hollow = hollowGround(s)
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
  return {
    dia: 1 + Math.floor(s.clock / 86400),
    hora: stamp(s.clock),
    estado: s.wake,
    clima: s.weather,
    luz: exposure(air, p),
    passagensM: openings(s),
    marcosLembrados: bearingsFromMemory(s, nearby),
    terraParaPlantar: p.items.some(viableSeed) ? plantingSites(s) : undefined,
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
      ...(careTouch ? [careTouch] : []),
      ...(!p.held && !p.height && !['rio', 'ponte'].includes(groundHere)
        ? ['Solo ' + soilName(s, p.x, p.y) + ' · umidade ' + Math.round(moisture(s, p.x, p.y) * 100) + '%']
        : []),
      ...(grass ? [grasses[grass.species] + ' ' + ['nova', 'crescida', 'madura'][grass.stage]] : []),
      ...(hollow.length ? ['Solo com som oco · ' + hollow.join(', ')] : []),
      p.held ? 'pressão e suspensão' : 'contato com o chão',
    ],
    som: noiseWater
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
      bolsa: p.items.map((o) => ({
        sinal: 'v' + o.id,
        aspecto: appearance(o, description[o.type]),
        semente: viableSeed(o) || undefined,
        venda: price(o, shop, s.clock) || undefined,
        ...properties(o),
        detalhe: o.rot
          ? 'Cheiro azedo'
          : o.type === 'remedio'
            ? 'Bula do frasco. Dose única em caso de indisposição.'
            : undefined,
      })),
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
        ground(x, y, s.seed, s.level) !== 'rio' &&
        !s.items.some((f) => dist(f, { x, y }) < (solid(f) ? radius(f) + 5 : 5))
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
    }
  }
  if (changes.length || remove.size) emit('ciclo_organico', { alterados: changes, removidos: [...remove] })
  s.lastLook = null
  look(s)
  if (s.body.wet > 68 && noise(4, Math.floor(s.t), s.seed) < 0.012) s.body.ill = true
}
