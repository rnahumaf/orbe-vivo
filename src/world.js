import { outer, instrument } from './machines.js'
import { identify } from './parts.js'
import { caracterizar } from '../public/nature.js'
import { noise, radius } from '../public/land.js'
import { around } from './spatial.js'
import { embark } from './launch.js'
import { randomInt } from 'node:crypto'
import {
  activeItems, aoAlcance, BAG_LIMIT, bagLoad, buried, canCarryMore, clearance, door, cell, dist, gerador, HAND_MAX_ITEMS, itemWeightKg,
  label, LIMITE_DEPOSITO, PESO_DEPOSITO, portable, position, round, SIGHT, solid, stamp, UNIT, visible, vivo,
} from '../public/land.js'
import { exposure, potencia, sky, surfaceHeat } from '../public/environment.js'
import { appearance, especies, faseVegetal, protecaoRestante } from '../public/nature.js'
import { centro, moisture, terrain } from '../public/soil.js'
import { foco, gerarRecursos, telemetria } from './robo.js'
import { locaisDeTrabalho } from './field.js'
import { atualizarCultivo, avaliarExtracao } from './cultivo.js'
import { openings } from './navigation.js'
import { prepareGround, protegida, updateGround } from './hydrology.js'
import { desmontavel, disponiveis, receitas, resumoCarga } from './crafting.js'
import { expand } from './ruinas.js'
import { attach, drive, newOrb, pilot } from './crew.js'
import { forecast, instruments, sediment, solar } from './weather.js'
import { draw, worldKey } from './resources.js'
import { detectable, pileReading, summary, survey } from './survey.js'
export { detectable } from './survey.js'
import { aboveHorizon, altitude, heightAt, scanSurface } from '../public/relief.js'
import { coordinates, local as adjacent } from '../public/planet.js'
export { expand, object } from './ruinas.js'

export function create(seed, t = 0, serial = 0, expedition = false, docked = false, geologyVersion = seed == null ? 2 : 1) {
  const s = attach({
    versaoMundo: 3,
    ...(expedition ? { exoplanet: 1, extractions: {}, geologyVersion } : {}),
    worldKey: seed == null ? worldKey() : 'amostra/' + seed,
    seed: seed ?? randomInt(1, 2 ** 32), t, serial,
    clock: 8 * 3600 + t, oxigenio: 4.2, weather: 'Céu aberto', climateAt: t + 240, cultivoEm: t,
    air: { elapsed: 0, sand: 0, rain: 0, wind: 0, wet: 0 }, drift: {}, tracks: {}, tunnels: {}, tiles: {}, items: [], soil: {}, dug: {}, team: [], beacons: [],
    pause: true, reason: '', end: null, ...newOrb(1),
  })
  expand(s, true)
  if (docked) embark(s)
  s.body.solar = solar(s)
  look(s)
  return s
}

// O instantâneo antigo fica no histórico. O mapa, as coordenadas e as tarefas
// dependem da versão da superfície; lembranças e contadores pertencem à vida.
export function restoreEnvironment(s) {
  if (s.versaoMundo == null) {
    const novo = create(s.seed, s.t, s.serial)
    for (const chave of ['id', 'turn', 'distance', 'noteNumber', 'memory', 'anchors', 'messages'])
      if (s[chave] != null) novo[chave] = s[chave]
    for (const chave of Object.keys(s)) delete s[chave]
    Object.assign(s, novo, { wake: 'Conexão com o robô de exploração' })
    attach(s)
    return true
  }
  const legacy = s.versaoMundo === 2
  if (legacy) {
    // Mantenha o território explorado, a carga e as descobertas.
    Object.assign(s, { versaoMundo: 3, worldKey: s.worldKey ?? worldKey(), player: 1, team: [], beacons: [],
      pilot: pilot(), alarm: 0, plan: null, wake: 'Piloto automático de fábrica', lastAction: null })
    Object.assign(s.body, drive())
    delete s.body.held
    delete s.body.bateria
    s.body.dust = 0
    s.scouts = []
    s.body.solar = solar(s)
    s.body.desligado = s.body.solar < 0.25
    for (const key of ['joy', 'care', 'learned', 'pending', 'frontiers', 'radio']) delete s[key]
    // A versão 2 calculava a próxima camada quando o usuário cavava.
    // Materialize uma única vez os resultados que restavam naquela missão.
    const migrate = (o) => {
      delete o.gifted
      if (o.variant == null) {
        const charge = o.carga
        identify(s, o)
        if (charge != null) o.carga = charge
      }
      if (o.type === 'monte' && !o.members) {
        o.radius = radius(o)
        o.members = Array.from({ length: o.camadas }, (_, i) => {
          const n = noise(o.x + (i + 1) * 37, o.y, s.seed + 842)
          const type = n < 0.012 ? 'broto' : n < 0.05 ? 'agua' : n < 0.15 ? 'substrato' :
            n < 0.27 ? 'pilha' : n < 0.41 ? 'peca' : n < 0.59 ? 'circuito' : 'sucata'
          return identify(s, caracterizar(s, { type, id: ++s.serial, x: o.x, y: o.y, born: s.t }, true))
        })
      }
      for (const part of o.estoque ?? o.items ?? []) migrate(part)
    }
    for (const o of [...s.items, ...s.body.items]) migrate(o)
    const shelter = s.items.find((o) => o.type === 'conteiner' && clearance(s.body, o) < 5)
    if (shelter && !s.body.inside) Object.assign(s.body, door(shelter, 9))
    s.shelters = Object.values(s.seen).filter((o) => o.type === 'conteiner').map(({ id, type, x, y }) => ({ id, type, x, y }))
    s.lastLook = null
  }
  if (s.versaoMundo !== 3) throw new Error('Versão de mundo incompatível.')
  s.air ??= { elapsed: 0, sand: 0, rain: 0, wind: 0, wet: 0 }
  s.drift ??= {}
  s.tracks ??= {}
  s.tunnels ??= {}
  attach(s)
  for (const orb of s.team) attach(s, orb)
  prepareGround(s)
  if (legacy) look(s)
  return false
}

// Um registro visual não contém o inventário oculto. A cópia impede que
// uma alteração posterior fora do campo de visão corrija a lembrança.
function registrar(s, o, emit) {
  const { estoque, items, members, ...vista } = o.mechanical ? outer(o) : o
  vista.observedAt = s.t
  if (o.type === 'turbina_eolica') vista.observedWind = sky(s).vento
  vista.observedZ = o.z ?? (o.type === 'monte' ? altitude(s, o.x, o.y) : heightAt(s, o))
  if (vista.links) vista.links = [...vista.links]
  if (vista.supports) vista.supports = [...vista.supports]
  if (aoAlcance(s.body, o) && (estoque || items)) vista.quantidade = (estoque ?? items).length
  const anterior = s.seen[o.id]
  if (o.type === 'monte') Object.assign(vista, pileReading(s, o))
  if (o.type === 'conteiner') {
    s.shelters ??= []
    if (!s.shelters.some((q) => q.id === o.id)) {
      s.shelters.push({ id: o.id, type: o.type, ...position(o) })
      if (s.shelters.length > 40) s.shelters.shift()
    }
  }
  if ((vivo(o) || ['agua', 'platina'].includes(o.type)) && !s.beacons.some((b) => b.id === o.id)) {
    const beacon = { id: o.id, type: o.type, ...position(o), player: s.player, at: s.t }
    s.beacons.push(beacon)
    if (s.beacons.length > 64) s.beacons.shift()
    emit?.('sinal', { ...beacon, texto: 'Orbe ' + s.player + ' avistou ' + label[o.type].toLowerCase() + '.' })
  }
  if (vivo(anterior) && o.type === 'residuo')
    emit?.('perda_observada', { objeto: o.id, texto: `O exemplar de ${especies[anterior.especie]} secou.` })
  if (vivo(o)) {
    if (anterior?.type === 'broto' && o.type !== 'broto')
      emit?.('maturacao_observada', { objeto: o.id, texto: `O broto de ${especies[o.especie]} amadureceu.` })
    if (!s.missao.descobertas.includes(o.especie)) {
      s.missao.descobertas.push(o.especie)
      emit?.('descoberta', { objeto: o.id, especie: o.especie, texto: `Encontrei ${especies[o.especie]}!` })
    }
    if (o.matriz && !s.missao.descendentes.includes(o.id)) {
      s.missao.descendentes.push(o.id)
      emit?.('descendente', {
        objeto: o.id, matriz: o.matriz, texto: `Vi uma nova geração de ${especies[o.especie]} no canteiro.`,
      })
    }
  }
  return vista
}
export function look(s, leg = null, emit) {
  const p = s.body
  if (p.desligado || p.end) return
  if (p.inside) {
    const o = activeItems(s)[0]
    if (o) s.seen[o.id] = registrar(s, o, emit)
    return
  }
  if (!leg && s.lastLook && dist(p, s.lastLook) < 3 && s.t - s.lastLook.at < 3) return
  const perto = around(s).filter((o) => clearance(p, o) <= SIGHT)
  const local = { surface: s, tiles: s.tiles, weather: s.weather, occluders: perto.filter(solid) }
  const ceu = sky(s), sample = scanSurface(s, p)
  for (let y = Math.floor(p.y / 8) - 8; y <= Math.floor(p.y / 8) + 8; y++)
    for (let x = Math.floor(p.x / 8) - 8; x <= Math.floor(p.x / 8) + 8; x++) {
      const a = x * 8 + 4, b = y * 8 + 4
      if (!visible(local, p, a, b) || !aboveHorizon(s, p, { x: a, y: b }, 0, sample)) continue
      const chave = cell(a, b), solo = terrain(s, a, b), agua = moisture(s, a, b)
      const elevation = Math.round(altitude(s, x * 8, y * 8) * 100) / 100
      const observado = { soil: solo, umidade: agua, at: s.t, elevation: elevation === 0 ? 0 : elevation }
      const profile = s.known[chave]?.profile
      s.known[chave] = profile ? { ...observado, profile } : observado
      if (leg) leg.known[chave] = { ...observado, heat: Math.round(surfaceHeat(ceu, a, b, solo, agua)) }
    }
  const atuais = {}
  const { detail, rest } = survey(s)
  for (const o of detail) atuais[o.id] = registrar(s, o, emit)
  const presentes = new Set(rest.map((o) => o.id))
  for (const vistos of leg ? [s.seen, leg.seen] : [s.seen]) {
    for (const [id, o] of Object.entries(vistos))
      if (!atuais[id] && !presentes.has(o.id) && detectable(local, p, o)) delete vistos[id]
    Object.assign(vistos, atuais)
  }
  s.lastLook = { ...position(p), at: s.t }
}
export function nearObjects(s) {
  return survey(s).detail
}
export const landmark = (o) => ['conteiner', 'ruina', 'condensador', 'estufa'].includes(o.type) || gerador(o)
const relativo = (p, o) => ({
  direitaM: round((adjacent(p, o).x - p.x) / UNIT),
  baixoM: round((adjacent(p, o).y - p.y) / UNIT),
  distanciaM: round(dist(p, o) / UNIT),
})
const sinal = (o) => 'v' + o.id
function descrever(s, o) {
  return {
    sinal: sinal(o),
    tipo: o.type,
    junta: instrument(o),
    aspecto: appearance(o),
    ...(o.type === 'monte' ? pileReading(s, o) : {}),
    material: o.perfil?.material,
    pesoKg: portable(o) ? itemWeightKg(o) : undefined,
    tensaoV: o.volts, energiaWh: o.wh, pinca: o.pinca,
    carga: o.carga == null ? undefined : round(o.carga),
    vigor: vivo(o) ? round(o.vigor) : undefined,
    protecaoRestanteS: o.extraido ? round(protecaoRestante(o, s.t)) : undefined,
  }
}
function lerObjeto(s, ceu, o, estufas) {
  const p = s.body, alcance = aoAlcance(p, o)
  const proximo = alcance && o.type === 'conteiner'
  const agua = vivo(o) ? moisture(s, o.x, o.y) : null
  return {
    ...descrever(s, o),
    ...relativo(p, o),
    alcance,
    hipotese: s.concepts[appearance(o)],
    portatil: portable(o),
    podeGuardar: portable(o) && canCarryMore(p.items, o, p.bagWorn).ok,
    desmontavel: !p.inside && (o.type !== 'conteiner' || alcance) && desmontavel(o),
    deposito: proximo ? o.estoque.map((it) => descrever(s, it)) : undefined,
    capacidade: proximo ? `${LIMITE_DEPOSITO} itens, até ${PESO_DEPOSITO} kg` : undefined,
    geracaoPorSegundo: gerador(o) ? round(potencia(ceu, o)) : undefined,
    ampolas: o.type === 'condensador' ? Math.floor(o.agua) : undefined,
    umidade: vivo(o) ? round(agua * 100) : undefined,
    fase: vivo(o) ? faseVegetal(o, agua) : undefined,
    podeExtrair: vivo(o) ? !avaliarExtracao(s, o).erro : undefined,
    sobEstufa: vivo(o) ? protegida(estufas, o) : undefined,
    cultivado: o.cultivado,
  }
}
export function sense(s) {
  const p = s.body, ceu = sky(s), carga = bagLoad(p.items, p.bagWorn)
  const { detail: perto, rest, page } = survey(s), locais = locaisDeTrabalho(s)
  const estufas = perto.filter((o) => o.type === 'estufa')
  const objetos = perto.map((o) => lerObjeto(s, ceu, o, estufas))
  const campo = []
  for (const dy of [-1, 0, 1])
    for (const dx of [-1, 0, 1]) {
      const x = p.x + UNIT * dx, y = p.y + UNIT * dy
      if (!visible(s, p, x, y)) campo.push(null)
      else if (p.inside) campo.push(['aço', 21])
      else {
        const tipo = terrain(s, x, y)
        campo.push([tipo, Math.round(surfaceHeat(ceu, x, y, tipo, moisture(s, x, y)))])
      }
    }
  const atencao = foco(s)?.signal
  const marcos = Object.values(s.seen)
    .filter((o) => (landmark(o) || vivo(o)) && !perto.some((item) => item.id === o.id))
    .sort((a, b) => dist(a, p) - dist(b, p)).slice(0, 4)
  const canteiros = Object.entries(s.known)
    .filter(([, registro]) => registro.soil === 'canteiro')
    .map(([chave, registro]) => ({
      ...relativo(p, centro(chave)), umidade: round(registro.umidade * 100), observadoHaS: round(s.t - registro.at),
    }))
    .sort((a, b) => a.distanciaM - b.distanciaM).slice(0, 4)
  return {
    dia: 1 + Math.floor(s.clock / 86400), hora: stamp(s.clock), estado: s.wake,
    clima: s.weather, instrumentos: instruments(s), luz: exposure(ceu, p), ventoKmH: ceu.vento, oxigenioPercentual: s.oxigenio,
    ambiente: p.inside ? 'contêiner vedado' : 'superfície',
    missao: {
      especiesEncontradas: s.missao.descobertas.map((tipo) => especies[tipo]),
      plantios: s.missao.plantios, descendentesObservados: s.missao.descendentes.length,
    },
    passagensM: openings(s), marcosLembrados: marcos.map((o) => ({ aspecto: appearance(o), ...relativo(p, o) })),
    soloAoAlcance: locais, canteirosLembrados: canteiros,
    visao: {
      camada: s.vision, leitura: page, sinaisDifusos: summary(rest),
      foco: objetos.some((o) => o.sinal === atencao) ? atencao : undefined,
      legenda: {
        terreno: 'Areia ocre, crosta bege, cascalho cinza, detritos ferrugem, escavação marrom, canteiro verde-escuro.',
        objetos: 'Amarelo ao alcance, turquesa distante, centro escuro sólido e verde vivo para formas vegetais.',
        termica: 'Azul abaixo de 20 °C, celeste até 24, verde até 28, amarelo até 32, laranja até 36 e vermelho acima.',
      }[s.vision],
      grade: '3×3 de NO a SE, passo de 1 m, [piso, °C], centro sob o robô. Nulo fora de vista.',
      vizinhanca: campo,
    },
    tato: p.desligado || p.end ? ['Sensores desligados'] : [
      s.lastTouch,
      p.inside ? 'Piso metálico' : p.z - altitude(s, p.x, p.y) > 0.01 ? `Sobre detritos a ${round((p.z - altitude(s, p.x, p.y)) / UNIT)} m` : terrain(s, p.x, p.y),
      ...(p.inside ? [] : ['Umidade do solo: ' + Math.round(moisture(s, p.x, p.y) * 100) + '%']),
      ...(locais.oco.length ? ['Eco de cavidade: ' + locais.oco.join(', ')] : []),
    ],
    som: p.desligado || p.end ? 'sem sinal' : p.inside ? 'vento abafado pela vedação' : ceu.chuva ? 'gotas no metal' :
      ceu.areia ? 'abrasão de areia no chassi' : 'vento entre as estruturas',
    corpo: {
      potenciaSolarW: p.solar, poeiraPercentual: round(p.dust * 100), integridade: round(p.integridade), oxidacao: round(p.oxidacao),
      temperaturaC: round(p.temperatura), umidade: round(p.umidade), ...telemetria(s),
      altitudeM: round(altitude(s, p.x, p.y) / UNIT), inclinacaoGraus: round(p.pitch * 180 / Math.PI),
      engate: p.tow, coordenadas: coordinates(p), piloto: s.pilot.profile,
      usandoMala: p.bagWorn, malaDeixada: p.droppedBag && relativo(p, p.droppedBag),
      pesoCarregadoKg: carga.weightKg, pesoLimiteKg: carga.maxKg,
      volumeCarregadoL: carga.volumeL, volumeLimiteL: carga.maxVol, esforcoLocomocao: carga.energyMult,
      capacidadeItens: p.bagWorn ? BAG_LIMIT : HAND_MAX_ITEMS,
      totalItens: p.items.length,
      resumoCarga: resumoCarga(p.items),
      carga: p.items.map((o) => descrever(s, o)),
      receitasDisponiveis: disponiveis(p.items, p.inside).map((k) => label[k] + ': ' + receitas[k].uso),
      receitasAprendidas: s.recipes, ultimoImpulso: s.lastAction,
      fluidez: round(p.skill), ecoMotor: s.feedback,
    },
    sonda: s.probe && { profundidadeM: 1.5, trajeto: s.probe },
    exploradores: s.scouts.map(({ id, report }) => ({ id, report })),
    sinaisDaEquipe: s.beacons.slice(-8).map((o) => ({ tipo: o.type, ...relativo(p, o), observadoEm: o.at })),
    objetos, voz: s.messages.map((m) => m.text), intencao: s.goal, lembrancas: s.memory.slice(-6),
    referencias: s.anchors, evocacao: s.spontaneous,
  }
}

export function ecology(s, emit = () => {}) {
  const ceu = sky(s)
  const dt = s.t - s.waterAt
  if (updateGround(s, ceu)) {
    sediment(s, ceu, dt)
    gerarRecursos(s, ceu, dt)
    atualizarCultivo(s, ceu, s.t - s.cultivoEm, emit)
    s.cultivoEm = s.t
    s.lastLook = null
  }
  if (s.t >= s.climateAt) {
    s.weather = forecast(s)
    const storm = s.weather.startsWith('Tempestade')
    s.climateAt = s.t + Math.floor((storm ? 60 : 140) + draw(s, 'duracao', s.t, 13) * (storm ? 90 : 320))
    s.lastLook = null
    emit('clima', { tempo: s.weather, ventoKmH: sky(s).vento })
  }
  if (!s.lastLook && !s.body.desligado) look(s, null, emit)
}
