import { randomInt } from 'node:crypto'
import {
  activeItems, aoAlcance, BAG_LIMIT, bagLoad, canCarryMore, cell, dist, gerador, HAND_MAX_ITEMS, itemWeightKg,
  label, LIMITE_DEPOSITO, noise, PESO_DEPOSITO, portable, position, round, SIGHT, solid, stamp, UNIT, visible, vivo,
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
import { novoRadio } from './radio.js'
export { expand, object } from './ruinas.js'

export function create(seed = randomInt(1, 100000000), t = 0, serial = 0) {
  const s = {
    versaoMundo: 2,
    seed, t, serial,
    clock: 8 * 3600 + t,
    turn: 0,
    oxigenio: 4.2,
    weather: 'Céu aberto',
    climateAt: t + 240,
    cultivoEm: t,
    body: {
      x: 160, y: 171, z: 0,
      bateria: 100, integridade: 100, oxidacao: 0, umidade: 0, temperatura: 28,
      desligado: false, esforco: 0, items: [], bagWorn: true, skill: 0, held: false, inside: null,
    },
    tiles: {}, items: [], soil: {}, dug: {}, known: {}, seen: {},
    memory: [], messages: [], notes: [], route: [], legs: [], distance: 0,
    recipes: [], frontiers: [], vision: 'terreno',
    plan: null, wake: 'Primeira conexão com o robô', pause: true, reason: '', end: null,
    lastTouch: 'Esteiras apoiadas no solo', concepts: {}, lastLook: null, lastAction: null,
    goal: '', pending: null, reflectionAt: 0, attempts: 0, noteNumber: 0,
    learned: { alarm: 0, affect: 0 }, anchors: [], spontaneous: null, recallAt: t + 180,
    joy: 0.28, care: null,
    missao: { descobertas: [], plantios: 0, descendentes: [] },
    radio: novoRadio(t),
  }
  expand(s, true)
  look(s)
  return s
}

// O instantâneo antigo fica no histórico. O mapa, as coordenadas e as tarefas
// dependem da versão da superfície; lembranças e contadores pertencem à vida.
export function restoreEnvironment(s) {
  if (s.versaoMundo == null) {
    const novo = create(s.seed, s.t, s.serial)
    for (const chave of ['id', 'turn', 'distance', 'noteNumber', 'memory', 'anchors', 'messages', 'joy'])
      if (s[chave] != null) novo[chave] = s[chave]
    for (const chave of Object.keys(s)) delete s[chave]
    Object.assign(s, novo, { wake: 'Conexão com o robô de exploração' })
    return true
  }
  if (s.versaoMundo !== 2) throw new Error('Versão de mundo incompatível.')
  prepareGround(s)
  return false
}

// Um registro visual não contém o inventário oculto. A cópia impede que
// uma alteração posterior fora do campo de visão corrija a lembrança.
function registrar(s, o, emit) {
  const { estoque, items, ...vista } = o
  if (aoAlcance(s.body, o) && (estoque || items)) vista.quantidade = (estoque ?? items).length
  const anterior = s.seen[o.id]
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
  const perto = s.items.filter((o) => dist(p, o) <= SIGHT)
  const local = { tiles: s.tiles, weather: s.weather, occluders: perto.filter(solid) }
  const ceu = sky(s)
  for (let y = Math.floor(p.y / 8) - 8; y <= Math.floor(p.y / 8) + 8; y++)
    for (let x = Math.floor(p.x / 8) - 8; x <= Math.floor(p.x / 8) + 8; x++) {
      const a = x * 8 + 4, b = y * 8 + 4
      if (!visible(local, p, a, b)) continue
      const chave = cell(a, b), solo = terrain(s, a, b), agua = moisture(s, a, b)
      const observado = { soil: solo, umidade: agua, at: s.t }
      s.known[chave] = observado
      if (leg) leg.known[chave] = { ...observado, heat: Math.round(surfaceHeat(ceu, a, b, solo, agua)) }
    }
  const atuais = {}
  for (const o of perto)
    if (visible(local, p, o.x, o.y)) atuais[o.id] = registrar(s, o, emit)
  for (const vistos of leg ? [s.seen, leg.seen] : [s.seen]) {
    for (const [id, o] of Object.entries(vistos))
      if (!atuais[id] && visible(local, p, o.x, o.y)) delete vistos[id]
    Object.assign(vistos, atuais)
  }
  s.lastLook = { ...position(p), at: s.t }
}
export function nearObjects(s) {
  return activeItems(s)
    .filter((o) => dist(o, s.body) <= SIGHT && visible(s, s.body, o.x, o.y))
    .sort((a, b) => dist(a, s.body) - dist(b, s.body))
    .slice(0, 18)
}
export const landmark = (o) => ['conteiner', 'ruina', 'condensador', 'estufa'].includes(o.type) || gerador(o)
const relativo = (p, o) => ({
  direitaM: round((o.x - p.x) / UNIT),
  baixoM: round((o.y - p.y) / UNIT),
  distanciaM: round(dist(p, o) / UNIT),
})
const sinal = (o) => 'v' + o.id
function descrever(s, o) {
  return {
    sinal: sinal(o),
    tipo: o.type,
    aspecto: appearance(o),
    material: o.perfil?.material,
    pesoKg: portable(o) ? itemWeightKg(o) : undefined,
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
    presente: o.gifted,
  }
}
export function sense(s) {
  const p = s.body, ceu = sky(s), carga = bagLoad(p.items, p.bagWorn)
  const perto = nearObjects(s), locais = locaisDeTrabalho(s)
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
    clima: s.weather, luz: exposure(ceu, p), ventoKmH: ceu.vento, oxigenioPercentual: s.oxigenio,
    ambiente: p.inside ? 'contêiner vedado' : 'superfície',
    missao: {
      especiesEncontradas: s.missao.descobertas.map((tipo) => especies[tipo]),
      plantios: s.missao.plantios, descendentesObservados: s.missao.descendentes.length,
    },
    orbita: { mensagem: s.radio.mensagem, aguardandoResposta: s.radio.pendente, ultimoRelato: s.radio.ultimoRelato },
    passagensM: openings(s), marcosLembrados: marcos.map((o) => ({ aspecto: appearance(o), ...relativo(p, o) })),
    soloAoAlcance: locais, canteirosLembrados: canteiros,
    visao: {
      camada: s.vision,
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
      p.inside ? 'Piso metálico' : p.z > 0 ? `Sobre detritos a ${round(p.z / UNIT)} m` : terrain(s, p.x, p.y),
      ...(p.held || p.inside ? [] : ['Umidade do solo: ' + Math.round(moisture(s, p.x, p.y) * 100) + '%']),
      ...(locais.oco.length ? ['Eco de cavidade: ' + locais.oco.join(', ')] : []),
    ],
    som: p.desligado || p.end ? 'sem sinal' : p.inside ? 'vento abafado pela vedação' : ceu.chuva ? 'gotas no metal' :
      ceu.areia ? 'abrasão de areia no chassi' : 'vento entre as estruturas',
    corpo: {
      bateria: round(p.bateria), integridade: round(p.integridade), oxidacao: round(p.oxidacao),
      temperaturaC: round(p.temperatura), umidade: round(p.umidade), ...telemetria(s),
      alegria: round(s.joy), afetoRecente: s.care?.kind,
      usandoMala: p.bagWorn, malaDeixada: p.droppedBag && relativo(p, p.droppedBag),
      pesoCarregadoKg: carga.weightKg, pesoLimiteKg: carga.maxKg,
      volumeCarregadoL: carga.volumeL, volumeLimiteL: carga.maxVol, esforcoLocomocao: carga.energyMult,
      capacidadeItens: p.bagWorn ? BAG_LIMIT : HAND_MAX_ITEMS,
      totalItens: p.items.length,
      resumoCarga: resumoCarga(p.items),
      carga: p.items.map((o) => descrever(s, o)),
      receitasDisponiveis: disponiveis(p.items, p.inside).map((k) => label[k] + ': ' + receitas[k].uso),
      receitasAprendidas: s.recipes, ultimoImpulso: s.lastAction,
      sinais: [round(s.learned.affect), round(s.learned.alarm)], fluidez: round(p.skill), ecoMotor: s.feedback,
    },
    objetos, voz: s.messages.map((m) => m.text), intencao: s.goal, lembrancas: s.memory.slice(-6),
    referencias: s.anchors, evocacao: s.spontaneous,
  }
}

export function ecology(s, emit = () => {}) {
  const ceu = sky(s)
  const dt = s.t - s.waterAt
  if (updateGround(s, ceu)) {
    gerarRecursos(s, ceu, dt)
    atualizarCultivo(s, ceu, s.t - s.cultivoEm, emit)
    s.cultivoEm = s.t
    s.lastLook = null
  }
  if (s.t >= s.climateAt) {
    const n = noise(Math.floor(s.t), 56, s.seed)
    s.weather = n < 0.065 ? 'Tempestade de água' : n < 0.23 ? 'Tempestade de areia' :
      n < 0.42 ? 'Vento forte' : n < 0.63 ? 'Poeira em suspensão' : 'Céu aberto'
    s.climateAt = s.t + Math.floor((n < 0.23 ? 60 : 140) + noise(13, s.t, s.seed) * (n < 0.23 ? 90 : 320))
    s.lastLook = null
    emit('clima', { tempo: s.weather, ventoKmH: sky(s).vento })
  }
  if (!s.lastLook && !s.body.desligado) look(s, null, emit)
}
