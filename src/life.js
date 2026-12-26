import { Generator } from './generator.js'
import { expeditionStep, expeditionView } from './expedition.js'
import { installFirmware } from './firmware.js'
import { message } from './station.js'
import { setObjective } from './advisor.js'
import { outer } from './machines.js'
import { witness } from './telemetry.js'
import { encosta } from './demonstracao.js'
import { around, localSurface } from './spatial.js'
import { exterior } from './piles.js'
import { connectRegions } from './regions.js'
import { migrateGeology } from './geoversion.js'
import { create, expand, landmark, nearObjects, look, restoreEnvironment, sense } from './world.js'
import { exposure, sky } from '../public/environment.js'
import { coordinates, distanceOnSphere, RADIUS } from '../public/planet.js'
import { advance, interrupt, resumeContact, trace, worldStep } from './body.js'
import { foco, telemetria } from './robo.js'
import { aoAlcance, buried, hands, solid, label, position, round, stamp, tile, UNIT } from '../public/land.js'
import { autopilot, commands, control } from './pilot.js'
import { addOrb } from './crew.js'
import { embark } from './launch.js'
import { instruments, solar } from './weather.js'
import { suspension } from './motion.js'
import { advanceScouts } from './scouts.js'

const EMPTY = 'Prévia da expedição'
// Para desenhar os colegas basta sua pose e o que está fisicamente exposto.
// O inventário, a carga dos exploradores e os relatórios ficam com o dono.
function visibleBody(p) {
  const { x, y, z, angle, spinL, spinR, pitch, roll, bagWorn, desligado, oxidacao, integridade, dust } = p
  const items = hands(p).map(({ id, type, variant, scale, pinca, especie }) =>
    ({ id, type, variant, scale, pinca, especie }))
  return { x, y, z, angle, spinL, spinR, pitch, roll, bagWorn, desligado, oxidacao, integridade, dust,
    items, inside: Boolean(p.inside), tow: p.tow && { id: p.tow.id },
    grasp: p.grasp && { x: p.grasp.x, y: p.grasp.y, z: p.grasp.z, start: p.grasp.start } }
}

function visibleScout({ id, type, x, y, z, angle }) {
  return { id, type, x, y, z, angle }
}

const atividades = {
  deslocamento: 'Em movimento',
  passagem: 'Atravessando a porta',
  pulso: 'Pulso nas rodas',
  varredura: 'Examinando',
  pesquisa: 'Pesquisa em curso',
  limpeza: 'Limpando painel',
  escavação: 'Escavando',
  desmontagem: 'Desmontando',
  observação: 'Observando',
  espera: 'Em espera',
}
const captions = {
  explorar: 'Explorar',
  plantar: 'Plantar',
  andar: 'Deslocar-se',
  cavar: 'Cavar',
  vasculhar: 'Vasculhar pilha',
  construir: 'Montar',
  desmontar: 'Desmontar',
  extrair: 'Retirar broto',
  regar: 'Regar',
  preparar: 'Preparar canteiro',
  coletar: 'Coletar água',
  entrar: 'Entrar no contêiner',
  sair: 'Sair do contêiner',
  depositar: 'Depositar',
  retirar: 'Retirar do depósito',
  segurar: 'Segurar',
  limpar: 'Limpar sensores e painel',
  aproximar: 'Aproximar-se',
  guardar: 'Guardar',
  mover: 'Mover',
  soltar: 'Soltar',
  deixar_mala: 'Deixar mala',
  pegar_mala: 'Pegar mala',
  reparar: 'Reparar',
  esperar: 'Aguardar',
  examinar: 'Examinar de novo',
  tunel: 'Escavar túnel',
  consultar: 'Consultar',
  falar: 'Falar',
  refletir: 'Refletir',
  planejar: 'Planejar',
}
function describe(d) {
  if (d.ato === 'expedicao') return ({ measure: 'Medir', collect: 'Coletar amostra', craft: 'Fabricar microssonda', probe: 'Analisar com microssonda' })[d.op]
  if (d.ato === 'pulso') return 'Pulso · Esquerda ' + d.left + '% · Direita ' + d.right + '%'
  const distance =
    d.ato === 'explorar'
      ? { curta: '4 m', media: '8 m', longa: '12 m' }[d.trecho]
      : { curta: '1 m', media: '3 m', longa: '6 m' }[d.metros]
  const pause = { breve: '15 s', media: '1 min', longa: '3 min' }[d.pausa]
  const curve = {
    reta: 'em linha reta',
    volta: 'em círculo',
    arcoE: 'em arco à esquerda',
    arcoD: 'em arco à direita',
  }[d.forma]
  const way = {
    N: 'norte',
    NE: 'nordeste',
    L: 'leste',
    SE: 'sudeste',
    S: 'sul',
    SO: 'sudoeste',
    O: 'oeste',
    NO: 'noroeste',
  }[d.rumo ?? d.direcao]
  return [
    captions[d.ato] ?? d.ato,
    label[d.obra],
    Number.isFinite(d.rumo) ? Math.round((450 + d.rumo * 180 / Math.PI) % 360) + '°' : null,
    distance,
    pause,
    way,
    curve,
    d.alvo === 'nenhum' ? null : d.alvo,
    d.memoria,
    d.peca,
    d.tema,
    d.sentido && 'visão ' + { terreno: 'do terreno', objetos: 'de objetos', termica: 'térmica' }[d.sentido],
  ]
    .filter(Boolean)
    .join(' · ')
}

export class Life {
  constructor(archive, { demonstration = false, docked = true } = {}) {
    this.archive = archive
    this.docked = docked
    this.demonstration = Boolean(demonstration)
    this.create = demonstration ? encosta : (seed) => create(seed, 0, 0, true, docked)
    this.generator = new Generator(this)
    this.pendingEvents = []
    this.s = archive.current()
    this.preview = this.s || this.create(52)
    this.lastSaved = 0
    if (this.s) {
      const s = this.s
      if (s.versaoMundo == null) this.emit('transicao_mundo', { estadoAnterior: s })
      const migrada = restoreEnvironment(s)
      // Nas missões anteriores o freio manual podia persistir por tempo indeterminado.
      if (!this.demonstration) for (const orb of [s, ...s.team]) {
        if (orb.end) continue
        if (orb.plan?.kind === 'pulso') interrupt(orb, this.emitter(orb), 'Fim da pilotagem manual')
        orb.pilot.auto = true
      }
      if (archive.db) connectRegions(s, archive)
      migrateGeology(s)
      s.pause = true
      s.reason = migrada
        ? 'Histórico preservado. A missão recomeça na superfície com um novo robô.'
        : 'Missão recuperada. Retome quando quiser.'
      this.emit('retomada', { instante: s.t })
      this.flush()
    }
  }
  emit = (type, data) => {
    if (data?.orbe == null) witness(this.s, type, data ?? {})
    else if (type === 'ensaio') witness([this.s, ...this.s.team][data.orbe - 1], type, data)
    this.pendingEvents.push({ type, at: this.s.t, data: structuredClone(data) })
  }
  flush(reason = null) {
    this.archive.save(this.s, this.pendingEvents, reason)
    this.pendingEvents = []
    this.lastSaved = this.s.t
  }
  emitter(orb) {
    return orb.player === 1 ? this.emit : (type, data) => {
      if (type !== 'ensaio') witness(orb, type, data)
      this.emit(type, { ...data, orbe: orb.player })
    }
  }
  start() {
    if (this.s) throw new Error('Já existe uma missão em andamento.')
    const s = this.create()
    this.archive.start(s)
    if (this.archive.db) connectRegions(s, this.archive)
    this.s = s
    this.emit('regioes_iniciais', {
      oxigenioPercentual: s.oxigenio,
      regioes: Object.keys(s.tiles),
      objetos: s.items.map(exterior),
      escala: '16 pixels por metro',
    })
    trace(s, this.emit, true)
    this.emit('vida', { texto: s.wake })
    this.emit('piloto', { texto: s.pilot.auto ? 'Piloto automático ativo. Perfil de fábrica.' : 'Encosta de demonstração. Freio acionado.' })
    s.pause = false
    this.station?.start(s)
    this.flush()
    return s.id
  }
  end(reason) {
    const s = this.s
    if (s.plan) interrupt(s, this.emit, reason)
    s.end = reason
    s.pause = true
    s.body.end = true
    this.emit('fim', {
      motivo: reason, corpo: s.body, posicao: position(s.body), missao: s.missao,
    })
    try {
      this.flush(reason)
    } finally {
      if (!this.archive.current()) {
        // As últimas observações de uma missão continuam em trânsito.
        this.preview = this.station ? this.create(52) : s
        this.s = null
      }
    }
  }
  require(id) {
    if (!this.s || this.s.id !== id) throw new Error('Esta missão já terminou. Atualize a tela.')
    return this.s
  }
  join(identity, limit) {
    if (!this.s) throw new Error('Não há missão ativa.')
    if (this.s.exoplanet) expand(this.s, false, this.emit, { x: 160, y: 171 })
    const orb = addOrb(this.s, identity, limit)
    if (this.docked) embark(orb)
    orb.landedAt = this.s.t
    const emit = this.emitter(orb)
    expand(orb, false, emit)
    suspension(orb)
    orb.body.solar = solar(orb)
    orb.body.desligado = orb.body.solar < 0.25
    look(orb, null, emit)
    trace(orb, emit, true)
    emit('sinal', { texto: 'Orbe ' + orb.player + ' entrou na equipe.' })
    this.station?.add(orb)
    this.flush()
    return orb
  }
  action(id, op, args = {}, member) {
    const root = this.require(id), s = member ?? root
    if (s !== root && !root.team.includes(s)) throw new Error('Orbe inválido.')
    const emit = this.emitter(s)
    if (s !== root && ['pause', 'resume', 'reset'].includes(op)) throw new Error('Apenas o anfitrião controla o mundo.')
    if (op === 'pause') {
      s.pause = true
      this.emit('pausa', { motivo: 'usuário' })
    } else if (op === 'resume') {
      s.pause = false
      s.reason = ''
      this.emit('continuacao', {})
      resumeContact(s, emit)
    } else if (op === 'voice') {
      emit('voz', { texto: message(args.text) })
    } else if (op === 'objective') {
      if (s.end || s.root.exoplanet !== 1) throw new Error('Orbe indisponível.')
      setObjective(s, args, emit)
      if (!s.firmware?.version && !s.pilot.evacuating && !s.body.desligado &&
          s.body.integridade > 45 && s.body.oxidacao < 25) {
        const returning = s.pilot.recovery || args.activateFrom
        if (s.plan?.kind === 'espera' || s.plan?.retry || returning && s.plan?.kind === 'deslocamento')
          interrupt(s, emit, 'Novo objetivo')
        delete s.pilot.recovery
      }
      emit('piloto', { texto: !s.brief.goal ? 'Objetivo de fábrica restaurado.' :
        s.firmware?.version ? 'Objetivo guardado. O programa continua ativo.' : 'Objetivo registrado a bordo.' })
    } else if (op === 'firmware') {
      if (s.end) throw new Error('Orbe inoperante.')
      installFirmware(s, args, emit)
      s.pilot.auto = true
      if (!s.pilot.evacuating && s.plan && ['deslocamento', 'espera'].includes(s.plan.kind))
        interrupt(s, emit, 'Novo firmware ativo')
      s.strategy = []
    } else if (op === 'reset') {
      this.end('reinício solicitado')
      return this.start()
    } else {
      control(s, op, args, emit)
      if (op !== 'auto') s.strategy = []
    }
    this.flush()
  }
  halt(reason) {
    this.s.pause = true
    this.s.reason = reason
    this.emit('pausa', { motivo: reason })
    this.flush()
  }
  tick(dt) {
    const root = this.s
    if (!root) return
    const crew = [root, ...root.team].filter((orb) => !orb.standby)
    if (!this.archive.continuous && crew.every((o) => o.end)) {
      this.end(root.end)
      return
    }
    if (root.pause) return
    if (!root.exoplanet) this.generator.anticipate(root)
    for (let left = dt; left > 0.001; left -= 0.05) {
      const h = left >= 0.05 - 1e-9 ? 0.05 : left
      const before = root.weather
      worldStep(root, h, this.emit)
      const first = root.exoplanet ? Math.round(root.t * 20) % crew.length : 0
      for (let i = 0; i < crew.length; i++) {
        const orb = crew[(first + i) % crew.length]
        const emit = this.emitter(orb)
        this.station?.receive(orb)
        advanceScouts(orb, h, emit)
        if (orb.end) continue
        expeditionStep(orb, h, emit)
        autopilot(orb, emit)
        advance(orb, h, emit, before)
        if (orb.end) orb.body.end = true
      }
      if (this.station) for (const orb of crew) this.station.capture(orb)
    }
    if (!this.archive.continuous && crew.every((o) => o.end)) this.end(root.end)
    else if (root.t - this.lastSaved >= 2) this.flush()
  }
  journal(id, before, channel = true, after = 0, player = 1) {
    const entries = this.archive.history(id, before, 91, channel, after, player)
    const older = !after && entries.length > 90
    const newer = !!after && entries.length > 90
    if (older) entries.shift()
    if (newer) entries.pop()
    return {
      before: older ? entries[0].n : 0,
      after: newer ? entries.at(-1).n : 0,
      rows: entries.flatMap((e) => {
        const d = e.dados
        if (e.tipo === 'decisao')
          return [{ n: e.n, tempo: stamp(8 * 3600 + e.segundos), tipo: e.tipo, texto: describe(d.escolha) }]
        const texto = d.texto || d.label || d.resultado || d.motivo || d.fragmento
        return texto && !['contexto', 'fim_percurso', 'fim_reflexo', 'interacao'].includes(e.tipo)
          ? [{ n: e.n, tempo: stamp(8 * 3600 + e.segundos), tipo: e.tipo, texto, foto: d.foto }]
          : []
      }),
    }
  }
  view(comPercepcoes = false, member) {
    const s = member ?? this.s ?? this.preview
    const meteo = instruments(s)
    const crew = [s.root, ...s.root.team].filter((orb) => !orb.standby)
    const status = s.end ? 'Missão encerrada' : !this.s ? EMPTY : s.pause ? 'Pausado' :
      s.body.desligado ? 'Sem luz suficiente' : s.pilot.evacuating ? (s.body.inside && !s.body.crossing ? 'Abrigado' : 'Buscando abrigo') :
      s.plan?.kind === 'deslocamento' && s.pilot.auto ? 'Piloto automático' :
      atividades[s.plan?.kind] ?? (s.pilot.auto ? 'Piloto automático' : 'Freado')
    return {
      id: this.s?.id ?? null, ended: s.end, sequence: this.archive.sequence,
      expedition: expeditionView(s),
      paused: s.pause, reason: s.reason, status, player: s.player, pilot: s.pilot, meteo,
      // Abas antigas ainda leem a lista. No jogo as opções ficam a bordo.
      options: this.s && this.demonstration ? commands(s).map(({ code, title }) => ({ code, title })) : [],
      planet: { radiusM: RADIUS / UNIT, ...coordinates(s.body) },
      team: crew.map((o) => ({ player: o.player, ...position(o.body), distance: round(distanceOnSphere(s.body, o.body) / UNIT),
        body: visibleBody(o.body), ended: Boolean(o.end) })),
      scouts: crew.flatMap((o) => o.scouts.filter((a) => a.active).map((a) => o === s ? a : visibleScout(a))),
      beacons: s.beacons.slice(-12),
      texture: s.seed, body: s.body, inside: s.body.inside, recipes: s.recipes, telemetria: telemetria(s),
      percepcoes: comPercepcoes ? sense(s) : undefined,
      attention: foco(s), missao: s.missao, oxigenio: s.oxigenio, vento: sky(s).vento,
      clock: s.clock, t: s.t, weather: s.weather, exposure: exposure(sky(s), s.body), turn: s.turn,
      probe: s.probe, plan: s.plan, sceneId: s.id ?? 0, posicaoEm: s.route.at(-1)?.at,
      ambienteEm: s.waterAt, notes: s.notes, changed: [s.serial, s.items.length, s.items.some((o) => o.vz != null) ? s.t : 0, s.root.revision ?? 0, s.root.surfaceRevision ?? 0].join('.'), day: 1 + Math.floor(s.clock / 86400),
    }
  }
  scene(member, mode) {
    const s = member ?? this.s ?? this.preview
    const { id, known, seen, route } = s
    const surface = localSurface(s)
    const items = []
    const targets = nearObjects(s).map((o) => o.id)
    for (const o of around(s)) {
      if (buried(o) || !surface.tiles[tile(o.x, o.y)]) continue
      const seen = s.seen[o.id]
      if (o.mechanical) {
        if (seen) items.push(targets.includes(o.id) ? outer(o) : seen)
      } else if (o.type === 'monte') {
        items.push(seen?.camadas === o.camadas ? { ...seen, sand: o.sand } : exterior(o))
      } else if (o.type === 'conteiner' && !(seen && aoAlcance(s.body, o))) {
        items.push({ type: o.type, id: o.id, x: o.x, y: o.y })
      } else if (o.type === 'mala') {
        items.push({ type: o.type, id: o.id, x: o.x, y: o.y })
      } else if (solid(o) || o.tow === s.player) items.push(o)
      else if (seen && seen.x === o.x && seen.y === o.y) items.push(targets.includes(o.id) ? o : seen)
    }
    // Contornos já observados além do recorte local, sem atualizar o estoque.
    const ids = new Set(items.map((o) => o.id))
    const landmarks = []
    for (const o of [...(s.shelters ?? []), ...Object.values(seen)]) {
      if (ids.has(o.id) || !landmark(o)) continue
      ids.add(o.id)
      landmarks.push({ id: o.id, type: o.type, x: o.x, y: o.y })
      if (landmarks.length >= 64) break
    }
    const memory = mode && ['global', 'visor'].includes(mode) ? {} : { known, seen, route }
    return { id: id ?? 0, targets, items, landmarks, ...surface, ...memory }
  }
}
