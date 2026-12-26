import { dist, UNIT } from '../public/land.js'
import { measureSignal, takeSample } from './science.js'
import { fabricate, storeSample, useProbe } from './engineering.js'
import { progressCompetition, registerEvidence } from './competition.js'
import { firmwareFault, firmwareSuccess } from './firmware.js'

const tools = {
  measure: ['Medição', 2], collect: ['Coleta', 3], craft: ['Fabricação', 4], probe: ['Análise avançada', 2],
}

// Esta é uma ordem de serviço, nunca um resultado fornecido pelo controlador.
// A presença do recurso, a luz e o estoque podem mudar até o fim da operação.
export function fieldPlan(s, d) {
  const [label, duration] = tools[d.op]
  return { kind: 'pesquisa', op: d.op, signal: d.signal, firmware: d.firmware,
    label, work: duration, start: s.t, until: s.t + duration, weather: s.weather }
}

export function completeFieldwork(s, plan, emit) {
  const { op, signal, firmware } = plan
  try {
    if (op === 'craft') {
      fabricate(s, emit)
      progressCompetition(s, emit)
    } else if (op === 'collect') {
      storeSample(s, () => takeSample(s, signal, emit), emit)
    } else {
      const reading = op === 'probe' ?
        useProbe(s, () => measureSignal(s, signal, true, emit), emit) : measureSignal(s, signal, false, emit)
      registerEvidence(s, reading, emit)
    }
    if (firmware && firmware === s.firmware?.version) firmwareSuccess(s)
    s.root.revision = (s.root.revision ?? 0) + 1
    return plan.label + ' concluída'
  } catch (error) {
    if (firmware && firmware === s.firmware?.version) firmwareFault(s, error.message, emit)
    emit('aviso', { texto: error.message })
    return error.message
  }
}

export function closeEnough(s, signal) {
  return Boolean(signal && dist(s.body, signal) <= 1.1 * UNIT)
}
