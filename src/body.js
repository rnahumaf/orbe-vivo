import {
  activeItems,
  BAG_LIMIT,
  bagLoad,
  blocked,
  builds,
  canCarryMore,
  cell,
  enterableBuilding,
  enterableFurniture,
  fitsInBag,
  label,
  portable,
  solid,
  dist,
  tile,
  ground,
  UNIT,
  clamp,
  round,
  position,
  stamp,
  radius,
  noise,
  description,
} from '../public/land.js'
import {
  canDisassemble,
  cookMeal,
  disassembleYield,
  discoverRecipes,
  makeElementTraits,
  pickRecipeIngredients,
  RECIPES,
} from './crafting.js'
import {
  enterBuilding,
  enterFurniture,
  exitBuilding,
  exitFurniture,
  useStairs,
} from './interior.js'
import { exposure, regulate, sky, terrain } from '../public/environment.js'
import { appearance, fruit } from '../public/nature.js'
import { syncCanalMoisture, tread } from './hydrology.js'
import { moisture } from '../public/soil.js'
import { moveAnimals } from './fauna.js'
import { exert, watchMovement } from './organism.js'
import { ecology, expand, landmark, look, nearObjects, object } from './world.js'
import { MANUAL } from './mind.js'
import { CRAFTED_HOUSE_VARIANT, boxesOverlap, cityZone, objectFootprint } from '../public/city.js'
import { resistance, turnAside } from './contact.js'
import { fertile, price, scent, smellChange, uncover, viableSeed, workSite } from './field.js'
import { bearings, direction, nextPassage, passage } from './navigation.js'

export function remember(s, text) {
  s.memory.push({ segundos: s.t, texto: text })
  s.memory = s.memory.slice(-24)
}
function target(s, d) {
  return nearObjects(s).find((o) => 'v' + o.id === d.alvo)
}
function moment(s) {
  const fractional = String(Math.round(s.t * 100) % 100).padStart(2, '0')
  return {
    ...position(s.body),
    at: s.t,
    instant: 'D' + (1 + Math.floor(s.clock / 86400)) + ' ' + stamp(s.clock) + '.' + fractional,
    leg: s.turn,
  }
}
function refresh(s) {
  s.lastLook = null
  look(s)
}
export function note(s, emit, label) {
  const event = { ...moment(s), ordem: ++s.noteNumber, label }
  s.notes.push(event)
  if (s.notes.length > 160) s.notes.shift()
  const leg = s.legs.at(-1)
  if (leg && leg.id === s.turn) leg.notes.push(event)
  emit('percepcao', event)
}
export function trace(s, emit, forced = false, cut = false) {
  const pt = moment(s)
  if (!forced && s.route.length && dist(s.route.at(-1), pt) < 3) return
  pt.cut = cut
  s.route.push(pt)
  if (s.route.length > 3000) s.route.shift()
  const leg = s.legs.at(-1)
  if (leg && leg.id === s.turn) {
    leg.path.push(pt)
    look(s, leg)
    const visible = nearObjects(s)
    if (leg.lastView) {
      const changes = visible.filter((o) => !leg.lastView.includes(o.id))
      if (s.plan?.trigger === 'marco' && changes.some(landmark)) s.plan.found = true
      if (changes.length)
        note(
          s,
          emit,
          'À vista · ' +
            changes.map((o) => 'v' + o.id + ' · ' + appearance(o, description[o.type])).join(', '),
        )
    }
    leg.lastView = visible.map((o) => o.id)
  }
  emit('posicao', pt)
}
function pathFor(s, d) {
  const start = position(s.body)
  const points = [start]
  if (d.ato === 'aproximar') {
    const o = target(s, d)
    if (!o) return points
    const distance = dist(start, o)
    const length = distance - radius(o) - (d.cautela ? 16.9 : 16)
    if (length > 0) {
      const end = position({
        x: start.x + ((o.x - start.x) * length) / distance,
        y: start.y + ((o.y - start.y) * length) / distance,
      })
      if (dist(start, end) > 0) points.push(end)
    }
  } else if (d.ato === 'explorar') {
    const next = passage(s, direction(d.rumo), UNIT)
    points.push(...next)
  } else {
    const v = direction(d.direcao)
    const length = d.ato === 'pular' ? 18 : UNIT * ({ curta: 1, media: 3, longa: 6 }[d.metros] || 3)
    const count = Math.ceil(length / 3)
    for (let i = 1; i <= count; i++) {
      const t = i / count
      const angle = t * Math.PI * 2
      const travel = d.forma === 'volta' ? (Math.sin(angle) * length) / (2 * Math.PI) : length * t
      const deviation =
        d.forma === 'volta'
          ? ((1 - Math.cos(angle)) * length) / (2 * Math.PI)
          : (d.forma === 'arcoE' ? -1 : d.forma === 'arcoD' ? 1 : 0) * Math.sin(Math.PI * t) * length * 0.24
      points.push(
        position({
          x: start.x + v.x * travel - v.y * deviation,
          y: start.y + v.y * travel + v.x * deviation,
        }),
      )
    }
  }
  return points
}

export function interrupt(s, emit, cause) {
  if (s.plan?.kind === 'rolar') {
    trace(s, emit, true)
    note(s, emit, cause)
    const leg = s.legs.at(-1)
    const moved = s.distance - leg.distance
    const { reflex } = s.plan
    s.feedback = {
      direcao: s.lastAction.rumo ?? s.lastAction.direcao,
      deslocamentoM: round(moved),
      contato: reflex?.cause ?? cause,
    }
    if (reflex) {
      s.feedback.desvio = {
        direitaM: round((s.body.x - reflex.origin.x) / UNIT),
        baixoM: round((s.body.y - reflex.origin.y) / UNIT),
        resultado: cause,
      }
    }
    remember(s, [s.feedback.direcao, round(moved) + ' m', cause].filter(Boolean).join(' · '))
    emit(s.plan.recovered ? 'fim_reflexo' : 'fim_percurso', {
      turno: leg.id,
      motivo: cause,
      desvio: s.feedback.desvio,
      executado: leg.path.length,
      metros: moved,
      corpo: position(s.body),
    })
    if (moved >= 0.04) s.attempts = 0
  }
  s.plan = null
  s.body.height = 0
  s.wake = cause
  s.lastTouch = cause
}

function contact(s, emit, reason, aim) {
  const plan = s.plan
  if (!plan.reflex) {
    s.learned.alarm = clamp(s.learned.alarm + 0.32, 0, 1)
    s.learned.affect = -0.35
  }
  trace(s, emit, true)
  const found = turnAside(s, aim, reason)
  emit('reflexo_motor', {
    turno: s.turn,
    contato: reason,
    posicao: position(s.body),
    tentativa: plan.reflex.turns,
    alvo: found ? position(plan.points[1]) : null,
  })
  if (found) {
    note(s, emit, reason + ' · mudança de direção por reflexo')
    return
  }
  // Sem espaço para um passo, a leitura seguinte é espaçada. O relógio, os
  // sentidos e as intervenções da pessoa continuam ativos nesse intervalo.
  const progress = dist(s.body, plan.reflex.origin)
  interrupt(s, emit, 'Pouco espaço para rolar')
  if (progress >= UNIT / 2) return
  s.attempts = Math.min(6, s.attempts + 1)
  const seconds = 5 * 2 ** (s.attempts - 1)
  s.wake = ''
  s.plan = { kind: 'observação', until: s.t + seconds, weather: s.weather, trigger: 'tempo', retry: true }
  emit('intervalo_motor', { segundos: seconds, tentativa: s.attempts })
}

// Vidas salvas pela versão anterior podem já estar paradas contra um
// obstáculo. Retome o impulso sem inventar outra decisão nem pagar por ela.
export function resumeContact(s, emit) {
  const feedback = s.feedback
  if (
    !feedback ||
    feedback.desvio ||
    s.plan ||
    s.pending ||
    s.body.sleepUntil ||
    s.body.held ||
    s.wake !== feedback.contato ||
    feedback.deslocamentoM >= 0.04 ||
    s.legs.at(-1)?.id !== s.turn ||
    !bearings.includes(feedback.direcao)
  )
    return
  const p = s.body,
    v = direction(feedback.direcao)
  const aim = { x: p.x + v.x * 0.5, y: p.y + v.y * 0.5 }
  const reason = resistance(s, p, aim)
  if (!reason || reason !== feedback.contato) return
  s.plan = {
    kind: 'rolar',
    speed: 4,
    start: s.t,
    weather: s.weather,
    terreno: terrain(s, p.x, p.y),
    recovered: true,
  }
  s.wake = ''
  s.legs = [{ id: s.turn, path: [], notes: [], known: {}, seen: {}, start: s.clock, distance: s.distance }]
  contact(s, emit, reason, aim)
}

function changeSoil(s, p, kind, emit) {
  const key = cell(p.x, p.y)
  if (s.soil[key] === kind || ['rio', 'ponte'].includes(ground(p.x, p.y, s.seed, s.level))) return false
  s.soil[key] = kind
  delete s.wear[key]
  s.lastLook = null
  emit('solo', { turno: s.turn, celula: key, tipo: kind, posicao: position(p) })
  return true
}

function finishDigging(s, emit) {
  const point = workSite(s, s.plan.direction, 9)
  const traits = point && uncover(s, point)
  let result = point && changeSoil(s, point, 'terra', emit) ? 'Terra escavada' : 'O solo resistiu à escavação'
  if (traits) {
    const piece = object(s, 'material', point.x, point.y)
    piece.traits = traits
    result = 'Ao cavar encontrei ' + traits.form
    emit('achado', { turno: s.turn, objeto: piece })
  }
  refresh(s)
  remember(s, result)
  note(s, emit, result)
  interrupt(s, emit, result)
}

function finishCanal(s, emit) {
  const point =
    workSite(s, s.plan.direction, 9) ||
    workSite(s, s.plan.direction, 6) ||
    workSite(s, s.plan.direction, 3)
  let result = 'O solo resistiu à escavação do canal'
  if (point && changeSoil(s, point, 'canal', emit)) {
    const flooded = syncCanalMoisture(s)
    const key = cell(point.x, point.y)
    if (flooded.has(key)) {
      s.joy = clamp((s.joy ?? 0.28) + 0.14, 0, 1)
      s.learned.affect = clamp(s.learned.affect + 0.28, -1, 1)
      result = 'Canal escavado e preenchido com água desviada do rio'
    } else {
      result = 'Vala de canal escavada; conecte ao rio para desviar a água'
    }
  }
  refresh(s)
  remember(s, result)
  note(s, emit, result)
  interrupt(s, emit, result)
}

function finishDisassemble(s, emit) {
  const list = activeItems(s)
  const item = list.find((o) => 'v' + o.id === s.plan.alvo)
  let result = 'O alvo não pôde ser desmontado.'
  if (item && canDisassemble(item) && dist(item, s.body) <= radius(item) + 19) {
    const yields = disassembleYield(item)
    const idx = list.indexOf(item)
    if (idx >= 0) list.splice(idx, 1)
    if (!s.body.inside && ['abrigo', 'teto', 'casa', 'cabana', 'comodo'].includes(item.type)) {
      const ri = s.roofs.findIndex((r) => dist(r, item) < 4)
      if (ri >= 0) s.roofs.splice(ri, 1)
    }
    const produced = []
    const wearing = s.body.bagWorn !== false
    for (let i = 0; i < yields.length; i++) {
      const type = yields[i]
      const piece = {
        id: ++s.serial,
        type,
        born: s.t,
        traits: makeElementTraits(type),
      }
      if (canCarryMore(s.body.items, piece, wearing).ok) {
        s.body.items.push(piece)
      } else {
        const ang = (i / Math.max(1, yields.length)) * Math.PI * 2
        piece.x = Math.round(item.x + Math.cos(ang) * 6)
        piece.y = Math.round(item.y + Math.sin(ang) * 6)
        list.push(piece)
      }
      produced.push(piece)
    }
    s.body.energy = Math.max(0, s.body.energy - 0.8)
    s.body.skill = clamp(s.body.skill + 0.012, 0, 1)
    s.joy = clamp((s.joy ?? 0.28) + 0.08, 0, 1)
    discoverRecipes(s, emit)
    const names = yields.map((t) => (label[t] ?? t).toLowerCase()).join(', ')
    result = 'Desmontei ' + (label[item.type] ?? item.type).toLowerCase() + ' e obtive ' + names + '.'
    emit('desconstrucao', {
      turno: s.turn,
      alvo: item.id,
      tipo: item.type,
      elementos: produced.map((p) => ({ id: p.id, type: p.type })),
      texto: result,
    })
  }
  refresh(s)
  remember(s, result)
  note(s, emit, result)
  interrupt(s, emit, result)
}

function handleObject(s, d, emit) {
  const p = s.body,
    list = activeItems(s),
    item = target(s, d)
  const index = d.peca
    ? p.items.findIndex((item) => 'v' + item.id === d.peca)
    : d.bolsa === 'ultimo'
      ? p.items.length - 1
      : 0
  const take = () => {
    const i = list.indexOf(item)
    if (i >= 0) list.splice(i, 1)
  }
  const close = item && dist(item, p) <= radius(item) + 17
  const bag = p.items[index]
  if (d.ato === 'entrar') {
    if (!close) return 'Alvo fora do alcance para entrar.'
    if (!p.inside && enterableBuilding(item)) {
      const interior = enterBuilding(s, item, emit)
      return interior ? 'Entrei em ' + interior.name + ' (1º andar).' : 'Não consegui entrar.'
    }
    if (enterableFurniture(item)) {
      return enterFurniture(s, item, emit)
        ? 'Entrei em ' + (label[item.type] ?? item.type).toLowerCase() + '.'
        : 'Não consegui entrar nesse móvel.'
    }
    return 'Não há entrada nesse objeto.'
  }
  if (d.ato === 'sair') {
    if (p.inFurniture) {
      const name = p.inFurniture.name
      exitFurniture(s, emit)
      return 'Saí de ' + name.toLowerCase() + '.'
    }
    if (p.inside) {
      exitBuilding(s, emit)
      return 'Saí para o exterior.'
    }
    return 'Já estou no exterior.'
  }
  if (d.ato === 'escada') {
    if (!p.inside) return 'Não estou dentro de uma edificação com escadas.'
    const nextFloor = useStairs(s, d.lance || 'subir', emit)
    if (!nextFloor) return 'Não há pavimento nessa direção pela escada.'
    return (
      (d.lance === 'descer' ? 'Desci' : 'Subi') +
      ' para o ' +
      (p.inside.floor + 1) +
      'º andar.'
    )
  }
  if (d.ato === 'cozinhar') {
    const nearStove = list.some((o) => o.type === 'fogao' && dist(o, p) <= 26)
    const cooked = cookMeal(s, d.receita, nearStove)
    if (!cooked) return 'Preciso combinar frutas ou ingredientes frescos na bolsa para cozinhar.'
    p.energy = Math.max(0, p.energy - 0.5)
    s.joy = clamp((s.joy ?? 0.28) + cooked.recipe.joy, 0, 1)
    s.learned.affect = clamp(s.learned.affect + 0.3, -1, 1)
    const text =
      'Preparei ' +
      cooked.meal.mealName +
      (nearStove ? ' no fogão' : '') +
      ' usando ' +
      cooked.meal.ingredients.join(' e ') +
      '.'
    emit('culinaria', { turno: s.turn, refeicao: cooked.meal, texto: text })
    return text
  }
  if (d.ato === 'desmontar') {
    if (!close || !canDisassemble(item)) return 'Não há objeto desmontável ao alcance.'
    s.plan = { kind: 'desmontagem', alvo: 'v' + item.id, until: s.t + 4, weather: s.weather }
    note(s, emit, 'Início da desconstrução de ' + (label[item.type] ?? item.type).toLowerCase())
    return null
  }
  if (d.ato === 'plantar') {
    if (p.inside) return 'Preciso de solo externo escavado para plantar.'
    const site = workSite(s, d.direcao, 9)
    if (!viableSeed(bag) || !fertile(s, site)) return 'Preciso de terra livre escavada e de um fruto fresco.'
    const sprout = object(s, 'broto', site.x, site.y)
    sprout.species = bag.species
    p.items.splice(index, 1)
    p.energy = Math.max(0, p.energy - 0.35)
    emit('plantio', { turno: s.turn, fruto: bag.id, objeto: sprout })
    return 'Plantei uma semente de ' + fruit[bag.species].name.toLowerCase() + '.'
  }
  if (d.ato === 'construir') {
    const requested = d.obra
    const kind = requested || (bag && builds(bag))
    if (!kind) return 'Sem material de construção nessa posição da bolsa'
    const recipe = RECIPES[kind]
    if (!recipe) return 'Receita de construção desconhecida'
    if (p.inside && recipe.outdoorOnly) return 'Essa construção precisa ser erguida no exterior.'
    const indices = pickRecipeIngredients(p.items, kind, index)
    if (!indices)
      return (
        'Preciso de mais insumos na bolsa para construir ' + recipe.name.toLowerCase() + '.'
      )
    const reach = p.inside ? Math.min(recipe.reach, 11) : recipe.reach
    const point = workSite(s, d.direcao || 'L', reach)
    const isCraftedBldg = ['casa', 'cabana', 'comodo'].includes(kind)
    const anchorY = point ? Math.round(point.y + (isCraftedBldg ? 15 : 0)) : 0
    const probeBuilt = point
      ? { type: kind, x: Math.round(point.x), y: anchorY, variant: kind === 'casa' ? CRAFTED_HOUSE_VARIANT : 0, scale: 1 }
      : null
    const fpBuilt = probeBuilt && !p.inside ? objectFootprint(probeBuilt) : null
    const badOutdoor =
      fpBuilt &&
      ([[fpBuilt.x0, fpBuilt.y0], [fpBuilt.x1, fpBuilt.y0], [fpBuilt.x0, fpBuilt.y1], [fpBuilt.x1, fpBuilt.y1]].some(
        ([px, py]) => ['rio', 'ponte'].includes(cityZone(px, py, s.seed, s.level)),
      ) ||
        list.some((o) => solid(o) && boxesOverlap(fpBuilt, objectFootprint(o), 1)))
    if (
      !point ||
      badOutdoor ||
      list.some((o) => solid(o) && dist(o, point) < radius(o) + recipe.pad)
    )
      return 'Sem espaço livre para construir ' + recipe.name.toLowerCase()
    const primary = p.items[indices[0]]
    const built = {
      id: ++s.serial,
      type: kind,
      x: Math.round(point.x),
      y: anchorY,
      born: s.t,
      crafted: true,
      source: primary.id,
      traits: {
        form: recipe.name.toLowerCase(),
        material: primary.traits?.material || 'madeira e pedra',
        strength: Math.max(...indices.map((i) => p.items[i].traits?.strength ?? 62)),
        portable: false,
      },
    }
    if (kind === 'casa') {
      built.variant = CRAFTED_HOUSE_VARIANT
      built.scale = 1
      built.radius = 16
    }
    list.push(built)
    if (recipe.roof && !p.inside) s.roofs.push(position(built))
    for (const removeIdx of [...indices].sort((a, b) => b - a)) p.items.splice(removeIdx, 1)
    p.energy = Math.max(0, p.energy - recipe.energy)
    s.joy = clamp((s.joy ?? 0.28) + recipe.joy, 0, 1)
    s.learned.affect = clamp(s.learned.affect + Math.min(0.4, recipe.joy * 1.5), -1, 1)
    emit('construcao', {
      turno: s.turn,
      insumo: primary.id,
      insumos: indices.length,
      objeto: built,
      interior: p.inside?.buildingId ?? null,
    })
    return kind === 'abrigo'
      ? 'Abrigo construído'
      : kind === 'mureta'
        ? 'Mureta construída'
        : kind === 'casa'
          ? 'Casa artesanal construída'
          : recipe.name + ' construído(a)'
  }
  if (d.ato === 'deixar_mala') {
    if (p.bagWorn === false) return 'Minha mala já está deixada no chão.'
    const v = d.direcao ? direction(d.direcao) : { x: 1, y: 0 }
    let loc = position({ x: p.x + v.x * 7, y: p.y + v.y * 7 })
    if (blocked(s, loc)) loc = position({ x: p.x, y: p.y })
    const stored = p.items.splice(0, p.items.length)
    const load = bagLoad(stored, true)
    const pack = {
      id: ++s.serial,
      type: 'mala',
      ...loc,
      born: s.t,
      items: stored,
      weightKg: load.weightKg,
      volumeL: load.volumeL,
      fillRatio: load.fillRatio,
    }
    list.push(pack)
    p.bagWorn = false
    p.droppedBag = {
      id: pack.id,
      x: pack.x,
      y: pack.y,
      inside: p.inside ? { ...p.inside } : null,
      count: stored.length,
      weightKg: load.weightKg,
    }
    emit('mala', { turno: s.turn, acao: 'deixar', id: pack.id, itens: stored.length, pesoKg: load.weightKg })
    return stored.length
      ? `Deixei minha mala no chão (${load.weightKg.toFixed(1).replace('.', ',')} kg · ${stored.length} itens) para me mover leve.`
      : 'Deixei minha mala vazia no chão.'
  }
  if (d.ato === 'pegar_mala') {
    const pack = item?.type === 'mala' ? item : list.find((o) => o.type === 'mala' && dist(o, p) <= radius(o) + 17)
    if (!pack || dist(pack, p) > radius(pack) + 17) return 'Não há mala ao alcance para pegar.'
    const pi = list.indexOf(pack)
    if (pi >= 0) list.splice(pi, 1)
    const handItems = p.items.splice(0, p.items.length)
    p.bagWorn = true
    p.droppedBag = null
    const merged = [...(pack.items || [])]
    const overflow = []
    for (const hItem of handItems) {
      if (canCarryMore(merged, hItem, true).ok) merged.push(hItem)
      else overflow.push(hItem)
    }
    p.items = merged
    for (let i = 0; i < overflow.length; i++) {
      const a = (i / Math.max(1, overflow.length)) * Math.PI * 2
      list.push({ ...overflow[i], x: Math.round(p.x + Math.cos(a) * 6), y: Math.round(p.y + Math.sin(a) * 6) })
    }
    const load = bagLoad(p.items, true)
    discoverRecipes(s, emit)
    emit('mala', { turno: s.turn, acao: 'pegar', id: pack.id, itens: p.items.length, pesoKg: load.weightKg })
    return `Coloquei minha mala de volta nas costas (${load.weightKg.toFixed(1).replace('.', ',')} kg · ${p.items.length} itens).`
  }
  if (d.ato === 'soltar') {
    if (!bag) return 'Bolsa vazia'
    const v = d.direcao ? direction(d.direcao) : { x: 1, y: 0 }
    const stepLen = p.inside ? 8 : 14
    const loc = position({ x: p.x + v.x * stepLen, y: p.y + v.y * stepLen })
    if (blocked(s, loc)) return 'Sem espaço para soltar'
    list.push({ ...p.items.splice(index, 1)[0], ...loc, placed: true })
    s.joy = clamp((s.joy ?? 0.28) + 0.04, 0, 1)
    return d.direcao ? 'Objeto posicionado em ' + d.direcao : 'Objeto retirado da bolsa'
  }
  if (d.ato === 'comer' || d.ato === 'tratar') {
    const usable = (o) =>
      d.ato === 'comer'
        ? o?.type === 'fruto' || o?.type === 'refeicao'
        : ['erva', 'remedio'].includes(o?.type) || (o?.type === 'refeicao' && o.cures)
    const fromBag = usable(bag) && (d.alimento || !close || !usable(item))
    const o = fromBag ? bag : close ? item : null
    if (!usable(o)) return 'Tentativa sem efeito. Não consegui ingerir.'
    if (fromBag) p.items.splice(index, 1)
    else take()
    if (o.type === 'refeicao') {
      const before = p.reserve
      p.reserve = clamp(p.reserve + (o.rot ? 5 : o.food ?? 55), 0, 100)
      if (o.rot) {
        p.health = Math.max(0, p.health - 8)
        p.ill = true
      } else {
        p.health = Math.min(100, p.health + (o.health ?? 10))
        if (o.cures) p.ill = false
      }
      s.learned.sweet = clamp(s.learned.sweet + (o.rot ? -0.5 : 0.35), -1, 1)
      s.learned.affect = o.rot ? -0.75 : 0.85
      if (!o.rot) s.joy = clamp((s.joy ?? 0.28) + 0.2, 0, 1)
      return o.rot
        ? 'Refeição estragada e desconforto'
        : 'Saboreei ' + (o.mealName ?? 'a refeição') + '. Ganho de reserva de ' + round(p.reserve - before) + ' pontos.'
    }
    if (o.type === 'fruto') {
      const before = p.reserve
      p.reserve = clamp(p.reserve + (o.rot ? 4 : fruit[o.species].food), 0, 100)
      if (o.rot) {
        p.health = Math.max(0, p.health - 8)
        p.ill = true
      } else p.health = Math.min(100, p.health + 3)
      s.learned.sweet = clamp(s.learned.sweet + (o.rot ? -0.6 : 0.3), -1, 1)
      s.learned.affect = o.rot ? -0.8 : clamp(0.65 + (o.gifted ? 0.25 : 0), -1, 1)
      if (!o.rot) s.joy = clamp((s.joy ?? 0.28) + (o.gifted ? 0.22 : 0.06), 0, 1)
      s.concepts[appearance(o, description[o.type])] = 'Possível alimento'
      return o.rot
        ? 'Sabor azedo e desconforto'
        : (o.gifted ? 'Sabor doce do presente da pessoa. ' : 'Sabor doce. ') +
            'Ganho de reserva de ' +
            round(p.reserve - before) +
            ' pontos.'
    }
    p.ill = false
    p.health = clamp(p.health + (o.type === 'erva' ? 6 : 12), 0, 100)
    return 'Desconforto diminuiu'
  }
  if (!close) return 'Alvo fora do alcance ou ausente'
  if (d.ato === 'trocar') {
    if (item.type === 'loja') {
      const i = d.peca ? index : p.items.findIndex((o) => price(o, item, s.clock) > 0)
      const value = i >= 0 ? price(p.items[i], item, s.clock) : 0
      if (!value) return 'O balcão solicita um fruto fresco ou uma peça solta.'
      const sold = p.items.splice(i, 1)[0]
      p.coins += value
      emit('venda', { turno: s.turn, item: sold.id, moedas: value })
      return (sold.type === 'fruto' ? 'Fruto' : 'Material') + ' trocado por ' + value + ' moedas'
    }
    if (item.type === 'farmacia' && p.coins > 0 && p.items.length < BAG_LIMIT) {
      p.coins--
      p.items.push({ type: 'remedio', id: ++s.serial, born: s.t })
      return 'Recebi um frasco de dose única.'
    }
    return 'Troca recusada'
  }
  if (!portable(item)) return 'O objeto resistiu ao esforço.'
  if (d.ato === 'guardar') {
    if (item.type === 'mala') return handleObject(s, { ...d, ato: 'pegar_mala' }, emit)
    const check = canCarryMore(p.items, item, p.bagWorn !== false)
    if (!check.ok) return check.reason
    take()
    const { x, y, ...stored } = item
    p.items.push(stored)
    discoverRecipes(s, emit)
    return p.bagWorn === false ? 'Objeto segurado nas mãos' : 'Objeto guardado na mala'
  }
  const v = direction(d.direcao)
  const loc = position({ x: item.x + v.x * 15, y: item.y + v.y * 15 })
  if (blocked(s, loc) || dist(p, loc) < radius(item) + 6) return 'Deslocamento bloqueado'
  Object.assign(item, loc)
  return 'O objeto se deslocou.'
}

export function act(s, d, emit, recall, consulta) {
  const p = s.body
  s.turn++
  s.wake = ''
  s.lastAction = { ...d }
  emit('decisao', { turno: s.turn, consulta, escolha: d, posicao: position(p) })
  if (d.ato === 'cavar') {
    s.plan = { kind: 'escavação', direction: d.direcao, until: s.t + 6 }
    note(s, emit, 'Início da escavação')
    return
  }
  if (d.ato === 'canal') {
    s.plan = { kind: 'canal', direction: d.direcao, until: s.t + 5 }
    note(s, emit, 'Início da escavação de canal')
    return
  }
  if (d.ato === 'brincar') {
    const gesture = d.gesto || 'pirueta'
    const text =
      {
        pirueta: 'Pirueta alegre para divertir a pessoa',
        salto_alegre: 'Pulinhos animados para celebrar',
        desafio: 'Gesto brincalhão convidando a pessoa para um jogo',
      }[gesture] ?? 'Gesto brincalhão para divertir a pessoa'
    s.care = { kind: 'brincar', gesture, at: s.t, until: s.t + 3.8 }
    s.joy = clamp((s.joy ?? 0.28) + 0.14, 0, 1)
    s.learned.affect = clamp(s.learned.affect + 0.22, -1, 1)
    s.lastTouch = text
    remember(s, text)
    note(s, emit, text)
    emit('brincadeira', { turno: s.turn, gesto: gesture, texto: text })
    s.plan = { kind: 'brincadeira', gesture, start: s.t, until: s.t + 3.5, weather: s.weather }
    return
  }
  const o = target(s, d)
  if (o && d.hipotese) s.concepts[appearance(o, description[o.type])] = d.hipotese
  const preferred = p.items[d.bolsa === 'ultimo' ? p.items.length - 1 : 0]
  const approach =
    o &&
    d.foraDeAlcance === 'ir' &&
    dist(p, o) > radius(o) + 17 &&
    !(d.alimento && (preferred?.type === 'fruto' || preferred?.type === 'refeicao'))
  if (approach || ['andar', 'explorar', 'aproximar', 'pular', 'caminho'].includes(d.ato)) {
    if (p.inFurniture) exitFurniture(s, emit)
    const points = pathFor(s, approach ? { ...d, ato: 'aproximar' } : d)
    if (points.length > 1) {
      s.legs = [
        { id: s.turn, path: [], notes: [], known: {}, seen: {}, start: s.clock, distance: s.distance },
      ]
      s.plan = {
        kind: 'rolar',
        points,
        cursor: 1,
        speed:
          d.ato === 'pular'
            ? 26
            : d.ato === 'caminho'
              ? 2
              : { calma: 2, normal: 4, rapida: 7 }[d.marcha] || 4,
        paving: d.ato === 'caminho',
        start: s.t,
        weather: s.weather,
        terreno: terrain(s, p.x, p.y),
        trigger: d.acordar,
        alert: d.alerta,
        jump: d.ato === 'pular',
        scent: scent(s),
        ...(approach ? { interaction: { type: o.type, rot: !!o.rot } } : {}),
        ...(d.ato === 'explorar'
          ? { explore: ({ curta: 4, media: 8, longa: 12 }[d.trecho] ?? 4) * UNIT, heading: direction(d.rumo) }
          : {}),
      }
      emit('percurso_planejado', {
        turno: s.turn,
        unidade: '16 px/m',
        pontos: points,
        velocidade: s.plan.speed,
        condicao: d.acordar,
        alcanceM: s.plan.explore ? s.plan.explore / UNIT : undefined,
      })
      trace(s, emit, true)
      note(s, emit, d.ato === 'pular' ? 'Impulso de salto' : 'Início do movimento')
      return
    }
  }
  observe(s, d, emit, recall)
}

function observe(s, d, emit, recall) {
  const p = s.body
  let result
  if (d.ato === 'descansar') result = 'Descanso iniciado'
  else if (d.ato === 'consultar') {
    result = d.memoria === 'manual' ? MANUAL : recall(d.memoria)
  } else if (d.ato === 'aproximar') result = 'Alvo próximo demais ou fora de vista.'
  else if (d.ato === 'explorar') result = 'Não percebi uma passagem livre.'
  else result = handleObject(s, d, emit)
  if (result === null) return
  s.lastTouch = result
  s.attempts = 0
  remember(s, result)
  note(s, emit, result)
  refresh(s)
  emit('interacao', { turno: s.turn, escolha: d, resultado: result, corpo: p })
  const seconds =
    d.ato === 'descansar'
      ? { breve: 30, media: 300, longa: 900, cheia: Math.max(1, Math.ceil((100 - p.energy) / recovery)) }[
          d.pausa
        ]
      : d.ato === 'consultar'
        ? 3
        : 8
  s.plan = {
    kind: d.ato === 'descansar' ? 'descanso' : 'observação',
    untilFull: d.ato === 'descansar' && d.pausa === 'cheia',
    until: s.t + seconds,
    trigger: d.acordar,
    weather: s.weather,
  }
}

const recovery = 0.08
function checkArrival(s, emit) {
  const plan = s.plan
  if (plan?.kind !== 'rolar') return
  // Só descarte pontos consecutivos já alcançados. Uma volta pode terminar na origem.
  while (plan.cursor < plan.points.length && dist(plan.points[plan.cursor], s.body) === 0) plan.cursor++
  if (plan.cursor !== plan.points.length) return
  if ((plan.reflex ? plan.reflex.limit > 1 : plan.explore) && nextPassage(s, emit)) return
  const short = plan.explore && (s.distance - s.legs.at(-1).distance) * UNIT < plan.explore - 0.05
  interrupt(
    s,
    emit,
    plan.reflex ? 'Fim do desvio por reflexo' : short ? 'Sem passagem visível' : 'Destino alcançado',
  )
  if (!plan.interaction || plan.reflex || s.messages.length || s.end || s.body.energy <= 0) return
  const d = s.lastAction,
    item = target(s, d)
  if (
    !item ||
    dist(s.body, item) > radius(item) + 17 ||
    item.type !== plan.interaction.type ||
    !!item.rot !== plan.interaction.rot
  ) {
    note(s, emit, 'O alvo mudou ou saiu do alcance')
    return
  }
  s.wake = ''
  observe(s, d, emit)
}

export function advance(s, dt, emit) {
  const p = s.body
  if (!p.held && !p.sleepUntil) checkArrival(s, emit)
  const before = s.distance
  const working =
    s.plan?.kind === 'escavação' ||
    s.plan?.kind === 'canal' ||
    s.plan?.kind === 'desmontagem' ||
    s.plan?.paving
  step(s, dt, emit, working)
  exert(s, dt, s.distance - before, working)
  watchMovement(s)
}

function step(s, dt, emit, working) {
  const p = s.body
  s.t = round(s.t + dt)
  s.clock = 8 * 3600 + s.t
  const resting = p.sleepUntil > 0 || s.plan?.kind === 'descanso'
  const speed = s.plan?.speed ?? 0
  const moving = speed > 0
  const weather = s.weather,
    oldHealth = p.health,
    wasIll = p.ill
  ecology(s, emit)
  moveAnimals(s, dt)
  if (weather !== s.weather) note(s, emit, s.weather)
  const water =
    p.held || p.height || p.inside || ground(p.x, p.y, s.seed, s.level) === 'ponte' ? 0 : moisture(s, p.x, p.y)
  const transfer = Math.max(0, water - 0.55) * 0.42
  p.wet = clamp(p.wet + dt * ((s.weather === 'Chuva' && !p.inside ? 0.22 : -0.08) + transfer), 0, 100)
  regulate(s, dt)
  const light = p.inside ? 'interior' : exposure(sky(s), p)
  if (s.lastLight && light !== s.lastLight)
    note(s, emit, 'Luz · ' + light + ' · ' + p.temperature.toFixed(1).replace('.', ',') + ' °C')
  s.lastLight = light
  s.learned.affect *= Math.exp(-dt / 160)
  s.learned.alarm *= Math.exp(-dt / 32)
  if (s.joy != null) s.joy = clamp(0.28 + (s.joy - 0.28) * Math.exp(-dt / 420), 0, 1)
  if (s.care && s.t > s.care.until) s.care = null
  const nearBed = resting && activeItems(s).some((o) => o.type === 'cama' && dist(o, p) <= 18)
  const carry = bagLoad(p.items, p.bagWorn !== false)
  p.reserve = clamp(p.reserve - dt * (0.0015 + speed * 0.0002 * carry.energyMult + (p.ill ? 0.001 : 0)), 0, 100)
  p.energy = clamp(
    p.energy +
      dt *
        (p.sleepUntil
          ? 100 / 14400
          : resting
            ? recovery * (nearBed ? 1.6 : 1)
            : working
              ? -0.09 * (0.85 + 0.15 * carry.energyMult)
              : moving
                ? -0.006 * speed * carry.energyMult
                : -0.0007),
    0,
    100,
  )
  if (!p.reserve || p.ill)
    p.health = clamp(p.health - dt * ((p.reserve ? 0 : 0.017) + (p.ill ? 0.003 : 0)), 0, 100)
  if (!p.health) {
    s.end = p.reserve ? 'doença' : 'inanição'
    return
  }
  if (p.sleepUntil) {
    if (s.t >= p.sleepUntil) {
      p.energy = 100
      p.sleepUntil = 0
      s.wake = 'Despertar após desmaio'
      note(s, emit, s.wake)
    }
    return
  }
  if (p.energy <= 0) {
    interrupt(s, emit, 'Desmaio')
    p.sleepUntil = s.t + 14400
    s.wake = ''
    note(s, emit, 'Perda de consciência por quatro horas')
    return
  }
  const plan = s.plan
  if (p.held || !plan) return
  if (!wasIll && p.ill) {
    note(s, emit, 'Mal-estar súbito')
    interrupt(s, emit, 'Mudança corporal involuntária')
    return
  }
  if (s.t >= s.recallAt && s.memory.length) {
    const pool = s.anchors.length ? s.anchors : s.memory
    const pick = pool[Math.floor(noise(s.turn, s.t, s.seed) * pool.length)]
    s.recallAt = s.t + 180 + Math.floor(noise(s.t, 2, s.seed) * 720)
    const partial = noise(s.t, 3, s.seed) < 0.33
    s.spontaneous = {
      fragmento: partial ? pick.texto.slice(0, Math.ceil(pick.texto.length * 0.6)) + '…' : pick.texto,
    }
    emit('evocacao', { original: pick.segundos, texto: s.spontaneous.fragmento, parcial: partial })
    if (s.learned.alarm > 0.4 || noise(s.t, 4, s.seed) < 0.12) {
      interrupt(s, emit, 'Lembrança espontânea')
      return
    }
  }
  if (
    (plan.trigger === 'tempo' && s.weather !== plan.weather) ||
    (plan.alert && [25, 10].some((level) => oldHealth >= level && p.health < level))
  ) {
    interrupt(s, emit, 'Mudança percebida')
    return
  }
  if (!moving) {
    if (plan.kind === 'escavação' && s.t >= plan.until) return finishDigging(s, emit)
    if (plan.kind === 'canal' && s.t >= plan.until) return finishCanal(s, emit)
    if (plan.kind === 'desmontagem' && s.t >= plan.until) return finishDisassemble(s, emit)
    if (plan.kind === 'brincadeira') {
      p.height = round(Math.max(0, Math.sin((s.t - plan.start) * 5.2) * (plan.gesture === 'salto_alegre' ? 5.2 : 3.2)))
    }
    if (plan.untilFull && p.energy >= 100) {
      note(s, emit, 'Energia recuperada')
      return interrupt(s, emit, 'Energia recuperada')
    }
    if (s.t >= plan.until)
      interrupt(s, emit, plan.retry ? 'Nova tentativa após contato' : 'Fim de ' + plan.kind)
    return
  }
  const pt = plan.points[plan.cursor]
  if (!plan.jump && s.learned.alarm > 0.65 && plan.cursor === 1 && !plan.hesitated) {
    plan.hesitated = true
    plan.blockedUntil = s.t + 2
    note(s, emit, 'Tensão sem deslocamento')
  }
  if (s.t < plan.blockedUntil) return
  const speedFactor = plan.jump
    ? Math.max(0.7, carry.speedMult)
    : ({ areia: 0.68, grama: 0.85, barro: 0.54, terra: 0.76, canal: 0.72, caminho: 1.15 }[plan.terreno] ?? 1) *
      (1 - 0.24 * Math.max(0, water - 0.28)) *
      (0.85 + p.skill * 0.15) *
      carry.speedMult *
      (p.reserve < 10 ? 0.55 : 1) *
      (1 - 0.25 * s.learned.alarm)
  const step = Math.min(1, (dt * speed * speedFactor) / dist(pt, p))
  const next = step === 1 ? pt : { x: p.x + (pt.x - p.x) * step, y: p.y + (pt.y - p.y) * step }
  if (plan.jump) p.height = round(Math.max(0, Math.sin((Math.PI * (s.t - plan.start)) / 0.7) * 7))
  const block = resistance(s, p, next)
  if (block && !(plan.jump && p.height > 4 && block === 'contato com superfície firme')) {
    contact(s, emit, block, pt)
    return
  }
  const traveled = dist(next, p) / UNIT
  if (plan.paving && !plan.reflex && !p.inside && traveled > 0) {
    changeSoil(s, p, 'caminho', emit)
    if (cell(p.x, p.y) !== cell(next.x, next.y)) changeSoil(s, next, 'caminho', emit)
  }
  if (!plan.jump && !p.inside && traveled > 0) tread(s, p, next)
  s.distance += traveled
  p.skill = clamp(p.skill + traveled * 0.001, 0, 1)
  const before = tile(p.x, p.y)
  Object.assign(p, next)
  if (before !== tile(p.x, p.y)) expand(s, false, emit)
  look(s)
  trace(s, emit)
  if (plan.found) return interrupt(s, emit, 'Ponto de referência à vista')
  if (s.learned.sweet > 0.7 && p.reserve < 28 && !plan.jump) {
    const fruit = nearObjects(s).find((o) => o.type === 'fruto' && !o.rot && dist(o, p) < 12)
    if (fruit) {
      const result = handleObject(s, { ato: 'comer', alvo: 'v' + fruit.id })
      note(s, emit, result)
      emit('habito', { ato: 'comer', objeto: fruit.id, resultado: result, corpo: p })
      remember(s, result)
      refresh(s)
      interrupt(s, emit, 'Movimento involuntário junto ao aroma doce')
      return
    }
  }
  const now = terrain(s, p.x, p.y)
  if (now !== plan.terreno) {
    note(s, emit, 'Contato com ' + now)
    plan.terreno = now
    if (plan.trigger === 'toque' && !plan.paving) return interrupt(s, emit, 'Mudança no tato')
  }
  if (
    plan.trigger === 'cheiro' &&
    smellChange(s, (label) => note(s, emit, 'Olfato · ' + label)) &&
    !plan.reflex
  )
    return interrupt(s, emit, 'Mudança de cheiro')
  if (step === 1) checkArrival(s, emit)
}
