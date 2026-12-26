import { compileFirmware, LIMITS, newMemory, runFirmware } from '../public/firmware.js'

// O cache pertence a uma instalação e nunca participa dos checkpoints.
// O código, os registradores e o histórico pertencem ao orbe, não à sala.
const programs = new WeakMap()
const initial = () => ({
  version: 0, activatedAt: 0, versions: [], history: [], decisions: 0, errors: 0, consecutive: 0, lastError: '',
})

export function validateFirmware(args) {
  if (args && typeof args === 'object' && !Array.isArray(args) && Object.keys(args).length === 1) {
    if (Object.hasOwn(args, 'factory') && args.factory === true) return { factory: true }
    if (Object.hasOwn(args, 'version') && Number.isSafeInteger(args.version) && args.version > 0)
      return { version: args.version }
    if (Object.hasOwn(args, 'source')) {
      compileFirmware(args.source)
      return { source: args.source }
    }
  }
  throw new Error('Envie o programa, uma versão instalada ou a restauração de fábrica.')
}

function record(state, at, op, line = 0) {
  state.history.push({ at, version: state.version, op, line })
  if (state.history.length > LIMITS.history) state.history.shift()
}

function activate(state, version, at, emit) {
  state.version = version
  state.activatedAt = at
  state.consecutive = 0
  record(state, at, 'install')
  emit('piloto', { texto: version ? 'Firmware v' + version + ' ativo.' : 'Firmware de fábrica restaurado.' })
}

export function installFirmware(s, args, emit) {
  const request = validateFirmware(args)
  const state = s.firmware ??= initial()
  if (request.factory) return activate(state, 0, s.t, emit)
  let entry
  if (request.version) {
    entry = state.versions.find((item) => item.version === request.version)
    if (!entry) throw new Error('Versão indisponível neste orbe.')
  } else {
    entry = { version: (state.versions.at(-1)?.version ?? 0) + 1, at: s.t, source: request.source }
    state.versions.push(entry)
    if (state.versions.length > LIMITS.versions) state.versions.shift()
  }
  const program = compileFirmware(entry.source)
  programs.set(entry, program)
  if (state.bank !== program.bank) state.memory = newMemory()
  state.bank = program.bank
  state.startDistance = s.distance
  delete state.memory.last
  activate(state, entry.version, s.t, emit)
}

export function firmwareSuccess(s) {
  if (s.firmware) s.firmware.consecutive = 0
}

export function firmwareFault(s, reason, emit) {
  const state = s.firmware
  if (!state?.version) return
  state.errors++
  state.lastError = String(reason).slice(0, 128)
  record(state, s.t, 'error', state.history.at(-1)?.line)
  if (++state.consecutive === LIMITS.faults) {
    emit('aviso', { texto: 'Firmware suspenso após três falhas consecutivas.' })
    activate(state, 0, s.t, emit)
  }
}

export function decideFirmware(s, input, emit) {
  const state = s.firmware
  if (!state?.version) return null
  const entry = state.versions.find((item) => item.version === state.version)
  state.decisions++
  let decision
  try {
    if (!programs.has(entry)) programs.set(entry, compileFirmware(entry.source))
    decision = runFirmware(programs.get(entry), state.memory, input)
  } catch {
    firmwareFault(s, 'Não foi possível executar a regra com esta leitura.', emit)
    return null
  }
  const { action, line, report } = decision
  record(state, s.t, action.op, line)
  if (report && s.t >= (state.nextReport ?? 0)) {
    state.nextReport = s.t + LIMITS.reportInterval
    emit('piloto', { texto: 'Firmware v' + state.version + ' · ' + report.name + ' = ' + report.value })
  }
  if (action.op === 'factory') {
    firmwareSuccess(s)
    return null
  }
  return action
}

export function firmwareView(s) {
  const state = s.firmware ?? initial()
  const { version, activatedAt, decisions, errors, lastError } = state
  return {
    version, activatedAt, decisions, errors, lastError, factory: version === 0,
    ...(version && Number.isFinite(state.startDistance) ? {
      distance: Math.floor(Math.max(0, s.distance - state.startDistance) * 100) / 100,
    } : {}),
    source: state.versions.find((v) => v.version === version)?.source ?? '',
    versions: state.versions.map(({ version, at }) => ({ version, at, factory: false })),
    history: state.history.slice(-6).map((row) => ({ ...row })),
  }
}
