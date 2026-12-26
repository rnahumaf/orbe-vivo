import { UNIT } from './land.js'

// A mesma máquina de regras roda na estação de treino e a bordo. Só o texto
// cruza o rádio. O servidor sempre o compila de novo, inclusive após reinício.
export const LIMITS = Object.freeze({
  bytes: 4096, lines: 96, rules: 48, instructions: 192, registers: 8, options: 128,
  versions: 8, history: 64, faults: 3, reportInterval: 30,
})
const geology = ['fracture', 'hydration', 'heat', 'anomaly', 'grade', 'gradient', 'gradientBearing']
const numbers = [
  ...'time solar integrity dust distance baseBearing baseDistance signalBearing signalDistance samples charge durability temperature pressure moisture cable density hardness conductivity thermal strength'.split(' '),
  'x', 'y', 'depth', 'surveyAt', ...geology, 'discoveries', 'composition', 'lastX', 'lastY', 'lastDensity',
  'previousComposition', 'previousX', 'previousY', 'previousDensity',
]
const flags = 'danger atBase signal tool advanced underground survey measured confirmed previousConfirmed'.split(' ')
const stages = ['suspeita', 'hipótese', 'confirmada']
const events = ['start', 'danger', 'signal', 'stage', 'base', 'tick']
const actions = 'approach measure collect return craft probe clean wait factory'.split(' ')

export const SDK = `Orbe 1 • Texto UTF-8, até 4096 bytes. A primeira linha é orbe 1, opcionalmente seguida de memory N (0 a 255).
Uma regra por linha. A primeira condição verdadeira vence. Termine com else -> ação. # inicia um comentário.
when condição and condição -> ação
Condições lógicas com not opcional: ${flags.join(', ')}. Teste available CÓDIGO antes de usar tool CÓDIGO.
Compare números com == != < <= > >= . Sensores: ${numbers.join(', ')}. Use ponto decimal.
time em s, solar em W, charge em J, durability em leituras, integrity em %, dust de 0 a 1, distâncias em m e rumos em graus (0 leste, 90 sul).
stage == suspeita, hipótese ou confirmada. event == start, danger, signal, stage, base ou tick. Use signal antes de testar a distância de um sinal.
temperature em °C, pressure em hPa, moisture em %. Com underground, a sonda mede temperatura e pressão locais e cable indica metros de cabo. Use tool tunel/baixo, tunel/L ou tunel/cima quando disponíveis.
Com survey, x, y e depth em m no atlas e surveyAt em s da simulação. fracture, hydration, heat, anomaly e grade são índices locais de 0 a 100. gradient mede o aumento máximo de grade em pontos/m. Use explore gradientBearing para seguir esse rumo.
Para a última rocha medida, measured indica density em g/cm³. hardness (Mohs) e conductivity (S/m) exigem confirmação. advanced libera thermal (W/(m·K)) e strength (MPa).
discoveries conta afloramentos confirmados na memória local. Com confirmed, use composition (1 magnetita, 2 calcopirita, 3 pirita), lastX, lastY (m) e lastDensity (g/cm³). Com previousConfirmed, use previousComposition, previousX, previousY e previousDensity para a penúltima confirmação.
Ações: explore GRAUS, ${actions.join(', ')}, tool CÓDIGO. factory delega uma decisão. Use available expedition/measure para confirmar alcance e instrumentos.
Para o primeiro minirrobô a bordo, use when available lancar -> launch 0 24 6 linha. Informe rumo inteiro (0–359, 0 leste), percurso (3–60 m), intervalo entre fotos (3–20 m) e linha ou zigue.
Antes da ação, separe instruções por ; para gravar ou somar valores em r0 a r7, ou enviar uma leitura à estação. Exemplo:
when signal -> set r0 signalBearing ; report r0 ; approach
else -> add r1 30 ; explore r1
Até 48 regras e 192 instruções. Não há laços. Apenas uma ação por decisão. O piloto de emergência tem prioridade.`

export const EXAMPLES = [
  { name: 'Prospector', source: `orbe 1
# Procure a leste e entregue a amostra na base.
when danger -> factory
when dust >= 0.2 -> clean
when solar < 2 -> wait
when samples > 0 and atBase and charge < 18 -> wait
when samples > 0 and atBase and available expedition/craft -> craft
when samples > 0 -> return
when tool -> factory
when available expedition/collect -> report signalDistance ; collect
when available expedition/measure -> measure
when signal and available expedition/approach -> approach
when signal -> factory
else -> explore 0` },
  { name: 'Varredura', source: `orbe 1 memory 2
# Alterne o rumo após cada trecho sem contato.
when danger -> factory
when signal -> factory
when samples > 0 -> factory
when tool -> factory
when r0 == 0 -> set r0 1 ; explore 15
else -> set r0 0 ; explore 345` },
  { name: 'Reserva solar', source: `orbe 1
when danger -> factory
when dust >= 0.1 -> clean
when solar < 4 -> report solar ; wait
else -> factory` },
]

const register = (word) => /^r[0-7]$/.test(word)
const sensor = (word) => numbers.includes(word) || register(word)
const numeric = (word) => sensor(word) || /^-?\d{1,9}(?:\.\d{1,3})?$/.test(word)
const comparisons = {
  '==': (a, b) => a === b, '!=': (a, b) => a !== b,
  '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b,
}
const code = (word) => typeof word === 'string' && /^[a-z][a-z0-9_/-]{0,95}$/i.test(word)
const tokens = (s) => s.trim().split(/\s+/)
function condition(words) {
  const [name, op, value] = words
  if (words.length === 1) return flags.includes(name)
  if (words.length === 2) return name === 'available' && code(op)
  if (words.length !== 3 || !Object.hasOwn(comparisons, op)) return false
  if (sensor(name)) return numeric(value)
  if (op !== '==' && op !== '!=') return false
  return name === 'stage' && stages.includes(value) || name === 'event' && events.includes(value)
}

function effect(words) {
  const [op, name, value] = words
  if (op === 'report') return words.length === 2 && sensor(name)
  return words.length === 3 && (op === 'set' || op === 'add') && register(name) && numeric(value)
}

const whole = (value, low, high) => /^\d{1,3}$/.test(value) && Number(value) >= low && Number(value) <= high

function validAction(words) {
  const [op, arg] = words
  if (op === 'launch') return words.length === 5 && whole(arg, 0, 359) && whole(words[2], 3, 60) &&
    whole(words[3], 3, 20) && ['linha', 'zigue'].includes(words[4])
  if (words.length === 1) return actions.includes(op)
  return words.length === 2 && (op === 'explore' && numeric(arg) || op === 'tool' && code(arg))
}

export function compileFirmware(source) {
  if (typeof source !== 'string' || source.length > LIMITS.bytes || new TextEncoder().encode(source).length > LIMITS.bytes)
    throw new Error('Envie um programa de até 4096 bytes em UTF-8.')
  const lines = source.split(/\r\n?|\n/)
  if (lines.length > LIMITS.lines) throw new Error('Reduza o programa a 96 linhas.')
  const rules = []
  let bank, closed = false, instructions = 0
  for (const [index, raw] of lines.entries()) {
    const line = index + 1
    const fail = (reason) => { throw new Error('Linha ' + line + ' · ' + reason) }
    const text = raw.split('#', 1)[0].trim()
    if (!text) continue
    if (bank == null) {
      const header = text.match(/^orbe\s+1(?:\s+memory\s+(\d{1,3}))?$/)
      if (!header || Number(header[1]) > 255) fail('Use orbe 1 e, se desejar, memory de 0 a 255.')
      bank = Number(header[1] ?? 0)
      continue
    }
    if (closed) fail('Nenhuma regra pode vir depois de else.')
    if (rules.length >= LIMITS.rules) fail('Limite de 48 regras.')
    const parts = text.split('->').map((s) => s.trim())
    if (parts.length !== 2) fail('Separe condição e ação com ->.')
    closed = parts[0] === 'else'
    if (!closed && !/^when\s+/.test(parts[0])) fail('Comece com when ou else.')
    const tests = closed ? [] : tokens(parts[0].slice(4)).join(' ').split(' and ').map((test) => {
      const words = tokens(test), invert = words[0] === 'not'
      if (invert) words.shift()
      if (!condition(words)) fail('Confira o sensor, a comparação e o valor da condição.')
      return { invert, words }
    })
    const effects = parts[1].split(';').map(tokens)
    const action = effects.pop()
    if (!effects.every(effect)) fail('Use set, add ou report antes da ação.')
    if (!validAction(action)) fail('Confira a ação final e seus argumentos.')
    // Todas as rotas estão contidas neste limite, mesmo sem curto-circuito.
    instructions += tests.length + effects.length + 1
    if (instructions > LIMITS.instructions) fail('O programa excede 192 instruções.')
    rules.push({ line, tests, effects, action })
  }
  if (!closed) throw new Error('Termine o programa com else -> e uma ação.')
  return { bank, rules, instructions }
}

export function newMemory() {
  return { registers: Array(LIMITS.registers).fill(0) }
}

function eventOf(last, input) {
  if (!last) return 'start'
  if (input.danger && !last.danger) return 'danger'
  if (input.signal && !last.signal) return 'signal'
  if (input.signal && input.stage !== last.stage) return 'stage'
  if (input.atBase && !last.atBase) return 'base'
  return 'tick'
}

// Não aceite uma árvore enviada pelo jogador. Os nomes admissíveis já foram
// verificados pelo compilador e não existem operações de acesso indireto.
export function runFirmware(program, memory, input) {
  const fields = {}
  for (const name of numbers) fields[name] = Number.isFinite(input[name]) ? input[name] : 0
  for (const name of flags) fields[name] = input[name] === true
  fields.stage = fields.signal && stages.includes(input.stage) ? input.stage : ''
  fields.event = eventOf(memory.last, fields)
  const { danger, signal, stage, atBase } = fields
  memory.last = { danger, signal, stage, atBase }
  const registers = memory.registers
  const read = (word) => register(word) ? registers[Number(word[1])] : Object.hasOwn(fields, word) ? fields[word] : Number(word)
  let options
  const available = (key) => {
    options ??= new Set(input.options?.slice(0, LIMITS.options))
    return options.has(key)
  }
  function matches({ words: [name, op, rhs], invert }) {
    const result = name === 'available' ? available(op) : !op ? fields[name] :
      comparisons[op](read(name), name === 'event' || name === 'stage' ? rhs : read(rhs))
    return result !== invert
  }
  const rule = program.rules.find((r) => r.tests.every(matches))
  const [op, arg] = rule.action
  if (op === 'launch' && !available('lancar')) throw new Error('Minirrobô indisponível nesta leitura.')
  if (op === 'tool' && !available(arg)) throw new Error('Ferramenta indisponível nesta leitura.')
  let report
  for (const [op, name, value] of rule.effects) {
    if (op === 'report') {
      report = { name, value: read(name) }
    } else {
      const result = (op === 'add' ? read(name) : 0) + read(value)
      registers[Number(name[1])] = Math.round(Math.max(-1e9, Math.min(1e9, result)) * 1000) / 1000
    }
  }
  const action = { op }
  if (op === 'explore') action.degrees = ((read(arg) % 360) + 360) % 360
  if (op === 'tool') action.code = arg
  if (op === 'launch') {
    const [, , meters, interval, pattern] = rule.action
    action.program = { degrees: (Number(arg) + 90) % 360, meters: Number(meters), interval: Number(interval), pattern }
  }
  return { action, line: rule.line, report }
}

const minerals = ['Magnetita · Fe₃O₄', 'Calcopirita · CuFeS₂', 'Pirita · FeS₂']
const millimeterPrecision = (m) => Math.round(m * 1000) / 1000

export function signalPosition(item) {
  if (!Number.isFinite(item.x) || !Number.isFinite(item.y)) return {}
  return { x: millimeterPrecision(item.x / UNIT), y: millimeterPrecision(item.y / UNIT) }
}

export function compositionCode(item) {
  return item.stage === 'confirmada' ? minerals.indexOf(item.composition) + 1 : 0
}

export function surveyReading(item) {
  if (!item || !['x', 'y', 'depth', 'at', ...geology].every((key) => Number.isFinite(item[key]))) return
  const reading = { x: millimeterPrecision(item.x), y: millimeterPrecision(item.y),
    depth: millimeterPrecision(item.depth), at: item.at }
  for (const key of geology) reading[key] = item[key]
  return reading
}

// Exporte apenas medições já recebidas e as coordenadas correspondentes.
export function firmwareContext(view) {
  const { firmware, metrics, objective, engineering, science } = view.expedition
  const pick = (o, names) => Object.fromEntries(names.filter((n) => Number.isFinite(o?.[n])).map((n) => [n, o[n]]))
  const source = firmware.source.split(/\r\n?|\n/).map((s) => s.split('#', 1)[0].trim()).filter(Boolean).join('\n')
  const signals = (science?.signals ?? []).slice(0, 32).map((item) => ({
    stage: stages.includes(item.stage) ? item.stage : '',
    ...(stages.includes(item.stage) && signalPosition(item)),
    ...(stages.includes(item.stage) && pick(item, ['observedAt'])),
    ...(stages.indexOf(item.stage) >= 1 && pick(item, ['density'])),
    ...(compositionCode(item) && { composition: compositionCode(item) }),
    ...(item.stage === 'confirmada' && item.survey && { survey: surveyReading(item.survey) }),
    ...(item.stage === 'confirmada' && pick(item, ['hardness', 'conductivity'])),
    ...(item.advanced === true && item.stage === 'confirmada' && pick(item, ['thermal', 'strength'])),
  }))
  return {
    sdk: SDK, objective,
    firmware: { version: firmware.version, factory: firmware.factory, source },
    capabilities: {
      ...pick(view.body, ['solar', 'integridade', 'dust', 'demanda']),
      ...pick(view.percepcoes?.corpo, ['pesoCarregadoKg', 'pesoLimiteKg', 'volumeLimiteL']),
      ...pick(engineering, ['samples', 'chargeJ', 'capacityJ', 'collectJ', 'craftJ']),
      probe: engineering?.tool ? pick(engineering.tool, ['energyJ', 'durability', 'kg']) : null,
    },
    report: {
      ...pick(metrics, ['energy', 'distance', 'idle', 'discoveries', 'efficiency', 'survival', 'elapsed']),
      ...pick(firmware, ['decisions', 'errors']), signals,
      survey: surveyReading(science?.survey),
      transect: (science?.transect ?? []).slice(-32).map(surveyReading).filter(Boolean).sort((a, b) => a.at - b.at),
      units: { x: 'm', y: 'm', depth: 'm', at: 's', observedAt: 's', gradient: 'pontos/m', gradientBearing: '°',
        fracture: '0–100', hydration: '0–100', heat: '0–100', anomaly: '0–100', grade: '0–100',
        density: 'g/cm³', hardness: 'Mohs', conductivity: 'S/m', thermal: 'W/(m·K)', strength: 'MPa' },
      climate: pick(science?.climate, ['pressure', 'temperature', 'oxygenKPa', 'moisture', 'solar']),
      probe: pick(science?.pore, ['pressure', 'temperature']),
    },
  }
}

// Pistas fictícias de 90 passos de 1 s. A posição do afloramento é privada
// para o programa. Só a leitura de proximidade pode criar o alvo de navegação.
const tracks = [
  { x: 6, y: 0, haze: 0 },
  { x: 7, y: 1.9, haze: 0.12 },
  { x: 9, y: -2.1, haze: 0.23, storm: 19 },
]
function reference(s) {
  if (s.dust >= 0.2) return { op: 'clean' }
  if (s.samples) return { op: s.atBase ? 'craft' : 'return' }
  if (!s.signal) return { op: 'explore', degrees: 0 }
  if (s.signalDistance > 1) return { op: 'approach' }
  if (s.stage !== 'confirmada') return { op: 'measure' }
  return { op: s.tool ? 'probe' : 'collect' }
}
function exercise(program, track) {
  const memory = newMemory()
  let x = 0, y = 0, dust = track.haze, signal = false, progress = 0, samples = 0, tool = false
  let integrity = 100, distance = 0, energy = 0, idle = 0, errors = 0, consecutive = 0, charge = 24, busy = 0
  const bearing = (u, v) => (Math.atan2(v, u) * 180 / Math.PI + 360) % 360
  for (let time = 0; time < 90 && integrity > 0 && progress < 3; time++) {
    const danger = track.storm != null && time >= track.storm && time < track.storm + 11
    const storm = danger && time >= track.storm + 6
    const baseDistance = Math.hypot(x, y), atBase = baseDistance <= 1.35
    const dx = track.x - x, dy = track.y - y, range = Math.hypot(dx, dy)
    if (!storm && range <= 2.5) signal = true
    const solar = (storm ? 3 : 16) * (1 - 0.88 * dust)
    // Faixa sintética orientada a leste, independente da posição privada do sinal.
    const grade = Math.max(0, Math.min(100, 30 + 5 * x))
    const options = dust ? ['limpar'] : []
    if (!atBase) options.push('expedition/return')
    if (atBase && samples && !tool && charge >= 18) options.push('expedition/craft')
    if (signal && range > 1.1) options.push('expedition/approach')
    if (signal && range <= 1.1 && !storm) {
      if (progress < 2) options.push('expedition/measure')
      else if (tool && charge >= 5) options.push('expedition/probe')
      else if (!tool && !samples && charge >= 6) options.push('expedition/collect')
    }
    const input = { time, solar, integrity, dust, distance, danger, atBase, baseDistance, baseBearing: bearing(-x, -y),
      survey: true, surveyAt: time, x: millimeterPrecision(x), y: millimeterPrecision(y), depth: 0,
      fracture: 40, hydration: 15, heat: 20, anomaly: grade / 2, grade,
      gradient: grade > 0 && grade < 100 ? 5 : 0, gradientBearing: 0,
      discoveries: Number(progress >= 2), measured: progress >= 1, confirmed: progress >= 2,
      ...(progress >= 1 && { density: 5.1 }),
      ...(progress >= 2 && { composition: 1, lastX: track.x, lastY: track.y, lastDensity: 5.1,
        hardness: 5.8, conductivity: 21000 }),
      signal, stage: signal ? stages[progress] : '', signalDistance: signal ? range : 0, charge, durability: tool ? 3 : 0,
      signalBearing: signal ? bearing(dx, dy) : 0, samples, tool, options }
    if (storm && !atBase) {
      integrity -= 24
      dust = Math.min(1, dust + 0.1)
    }
    let action
    // Em perigo imediato o ensaio assume o mesmo princípio de prioridade
    // da fábrica. O laboratório usa passos retos sem relevo nem colisões.
    if (busy > 0) action = { op: 'working' }
    else if (storm) action = { op: atBase ? 'wait' : 'return' }
    else if (program) {
      try { action = runFirmware(program, memory, input).action }
      catch { action = { op: 'invalid' } }
    }
    if (!action || action.op === 'factory') action = danger ? { op: atBase ? 'wait' : 'return' } : reference(input)
    const op = action.code?.startsWith('expedition/') ? action.code.slice(11) : action.op
    let spent = 0, discharge = 0, failed = false
    if (op === 'explore' || op === 'return' || op === 'approach' && signal) {
      const course = op === 'return' ? input.baseBearing : op === 'approach' ? input.signalBearing : action.degrees
      const length = Math.min(1, solar / 6, op === 'return' ? baseDistance : op === 'approach' ? range : 1)
      x += Math.cos(course * Math.PI / 180) * length
      y += Math.sin(course * Math.PI / 180) * length
      distance += length
      spent = 6 * length
    } else if (op === 'working') busy--
    else if (op === 'wait') idle++
    else if (op === 'clean' || op === 'tool' && action.code === 'limpar') {
      dust = 0
      spent = 3
    } else if (solar < 8) failed = true
    else if (op === 'craft' && atBase && samples && !tool && charge >= 18) {
      samples--
      tool = true
      discharge = 18
      busy = 3
    } else if (signal && range <= 1.1 && op === 'measure' && progress < 2) {
      progress++
      spent = 4
      busy = 1
    } else if (signal && range <= 1.1 && op === 'collect' && progress === 2 && !samples && !tool && charge >= 6) {
      samples++
      discharge = 6
      busy = 2
    } else if (signal && range <= 1.1 && op === 'probe' && tool && charge >= 5) {
      progress++
      discharge = 5
      busy = 1
    } else failed = true
    if (failed) {
      errors++
      idle++
      if (++consecutive >= LIMITS.faults) program = null
    } else consecutive = 0
    const direct = Math.min(solar, spent || 0.12)
    charge = Math.min(40, charge - discharge + Math.min(5, solar - direct))
    energy += direct + discharge
  }
  return { energy, distance, idle, errors, discoveries: Math.max(0, progress - 1), crafted: Number(tool),
    survival: integrity > 0 ? 100 : 0 }
}

export function trainFirmware(source) {
  const program = source === null ? null : compileFirmware(source)
  const results = tracks.map((track) => exercise(program, track))
  const total = (key) => results.reduce((sum, run) => sum + run[key], 0)
  const round = (n) => Math.round(n * 100) / 100
  const average = (key) => round(total(key) / results.length)
  return {
    runs: results.length, survival: average('survival'), energy: average('energy'), distance: average('distance'),
    efficiency: round(1000 * total('discoveries') / total('energy')), idle: average('idle'),
    discoveries: total('discoveries'), errors: total('errors'), crafted: total('crafted'),
  }
}
