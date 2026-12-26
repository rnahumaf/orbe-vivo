import { evidence } from './memory-context.js'
import { commands, tune } from './pilot.js'
import { remember } from './body.js'
import { message } from './mind.js'

// O motor reconhece se há evidência nova e incompleta. A interpretação
// e a escolha entre hipóteses ficam a cargo do JEV.
export function ambiguity(s) {
  return evidence(s).key
}
export function choices(s) {
  return commands(s).filter((c) => !['lancar', 'desmontar', 'desunir', 'desafixar'].includes(c.action.ato))
    .slice(0, 40).map(({ code, title }) => ({ code, title }))
}

// O modelo só pode fundamentar uma interpretação em episódios presentes
// no pedido original. A missão pode avançar enquanto a resposta viaja.
function character(s, request, value) {
  const { texto, evidencias } = value ?? {}
  if (request?.orbe !== s.player || typeof texto !== 'string' || !texto.trim() || texto.length > 180 ||
      !Array.isArray(evidencias) || !evidencias.length || evidencias.length > 3 ||
      !evidencias.every((id) => Number.isSafeInteger(id) && request.episodes?.includes(id) &&
        s.episodes?.some((e) => e.orbe === s.player && e.id === id))) return
  return { orbe: s.player, at: s.t, texto: message(texto), evidencias: [...new Set(evidencias)] }
}
export function reply(s, ref, output, emit) {
  if (ref.request?.orbe != null && ref.request.orbe !== s.player) throw new Error('Resposta destinada a outro orbe.')
  const texto = message(output?.texto)
  const chat = ref.mode === 'chat'
  const inference = character(s, ref.request, output.personalidade)
  if (chat) emit('falar', { texto, consulta: ref.id })
  else {
    const steps = output.passos ?? []
    if (!Array.isArray(steps) || steps.length > 5 ||
        !steps.every((code) => ref.options.actions.some((p) => p.code === code)))
      throw new Error('A sequência contém uma operação não observada.')
    const goal = output.objetivo ? message(output.objetivo) : s.goal || texto
    const result = tune(s, { ...output, texto })
    s.goal = goal
    s.strategy = output.acao === 'restaurar' ? [] : steps
    emit('planejar', { ...result, objetivo: goal, passos: s.strategy, consulta: ref.id })
  }
  if (inference) s.character = inference
  const dialogue = s.dialogue ??= []
  dialogue.push({ at: s.t, orbe: s.player, pergunta: s.messages[0]?.text, resposta: texto, modo: ref.mode,
    objetivo: chat ? undefined : s.goal })
  if (dialogue.length > 16) dialogue.shift()
  remember(s, texto)
  s.memory.at(-1).origem = 'modelo'
}
export function bounds(range, t) {
  if (Number.isFinite(range?.start) && Number.isFinite(range.end) && range.start >= 0 &&
      range.end >= range.start && range.end <= t) return { start: range.start, end: range.end }
}
