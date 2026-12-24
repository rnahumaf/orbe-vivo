import { randomInt } from 'node:crypto'
import { populate, perceivedAnimals } from './fauna.js'
import { rhythms, sightLine } from './organism.js'
import { hollowGround, order, plantingSites, price, scent, viableSeed } from './field.js'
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
import { coverAt, moisture, muddy, soilName } from '../public/soil.js'
import { BLOCK_H, BLOCK_W, AVENUE_ORIGIN, NORTH_ROAD_Y, SOUTH_ROAD_Y, cityZone } from '../public/city.js'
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

  function canPlace(x, y, type, pad = 6) {
    if (ground(x, y, s.seed, 20) !== 'grama') return false
    if (dist({ x, y }, s.body) < 34) return false
    if (Math.abs(x - AVENUE_ORIGIN) < 16 && Math.abs(y - stream(x, s.seed)) < 32) return false
    const r = radius({ type })
    return s.items.every((o) => dist(o, { x, y }) > r + radius(o) + pad)
  }

  if (initial) {
    // Praça Central Beira-Rio ao redor do despertar (160, 171) + rua comercial na Orla Norte
    const pit = object(s, 'arvore', 124, 154)
    pit.species = 0 // Pitangueira autêntica logo ao lado do Orbe
    pit.stage = 2
    for (const [type, x, y] of [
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
      ['farmacia', 144, 58],
      ['loja', 301, 58],
      ['casa', 84, 58],
      ['casa', 358, 58],
      ['predio', 454, 58],
      ['banco', 274, 82],
      ['placa', 199, 82],
      ['tronco', 284, 172],
    ])
      object(s, type, x, y)
    // Canteiro urbano ajardinado no parque leste
    for (let x = 294; x < 336; x += 12)
      for (let y = 148; y < 166; y += 10) object(s, x % 3 ? 'broto' : 'erva', x, y)
  }

  const minTy = initial ? cy - 2 : cy - 1
  const maxTy = initial ? cy + 2 : cy + 1
  for (let ty = minTy; ty <= maxTy; ty++)
    for (let tx = cx - 1; tx <= cx + (initial ? 3 : 1); tx++) {
      const key = tx + ',' + ty
      if (s.tiles[key] || Math.max(Math.abs(tx), Math.abs(ty)) > EDGE) continue
      list.push(key)
      s.tiles[key] = true

      const x0 = tx * TILE,
        y0 = ty * TILE

      // 1. Quarteirões urbanos bem povoados com fachadas voltadas às ruas (casas, sobrados, lojas, farmácias)
      for (let gy = 14; gy < TILE; gy += 36) {
        for (let gx = 16; gx < TILE; gx += 38) {
          const x = x0 + gx + Math.floor((noise(tx * 17 + gx, ty * 19 + gy, s.seed + 31) - 0.5) * 4)
          const y = y0 + gy + Math.floor((noise(ty * 23 + gy, tx * 13 + gx, s.seed + 37) - 0.5) * 3)
          const z = cityZone(x, y, s.seed, s.level)
          if (z !== 'quarteirao') continue
          const r = noise(x, y, s.seed + 521)
          const nearStreet =
            cityZone(x, y - 24, s.seed, s.level) === 'calcada' ||
            cityZone(x, y + 24, s.seed, s.level) === 'calcada' ||
            cityZone(x - 24, y, s.seed, s.level) === 'calcada' ||
            cityZone(x + 24, y, s.seed, s.level) === 'calcada'
          if (r < 0.86) {
            let bType = 'casa'
            if (nearStreet && r < 0.16) bType = 'loja'
            else if (nearStreet && r < 0.22) bType = 'farmacia'
            else if (r < 0.50) bType = 'predio'
            if (canPlace(x, y, bType, 2)) object(s, bType, x, y, true)
          } else if (r < 0.95 && canPlace(x, y, 'arvore', 5)) {
            object(s, 'arvore', x, y, true)
          }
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
export const landmark = (o) => ['placa', 'loja', 'farmacia', 'abrigo'].includes(o.type)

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
              ? o.rot
                ? 'Manchas escuras, cheiro azedo'
                : 'Cheiro ' + fruit[o.species].scent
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
  const noiseWater = Array.from({ length: 11 }, (_, i) =>
    ground(p.x, p.y + (i - 5) * 12, s.seed, s.level),
  ).includes('rio')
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
        terreno: 'Grama verde, terra marrom, barro escuro, água azul e caminhos ocre.',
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
  const remove = new Set(),
    changes = []
  for (const o of [...s.items]) {
    const r = noise(o.id, Math.floor(s.t), s.seed),
      age = s.t - o.born
    if (o.type === 'broto' && age > 300 && r < 0.11) {
      o.type = 'arvore'
      o.born = s.t
      o.initialAge = 0
      diversify(s, o)
      changes.push(o)
    } else if (o.type === 'arvore' && o.stage !== treeStage(o, s.t)) {
      o.stage = treeStage(o, s.t)
      changes.push(o)
    } else if (o.type === 'arvore' && r < bounty(o, s.t) && s.items.length < 2500) {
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
