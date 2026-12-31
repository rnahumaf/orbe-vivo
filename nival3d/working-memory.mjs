export const contextLimit = 32 * 1024
export const outputLimit = 900

const utf8 = new TextEncoder()
export const bytes = value => utf8.encode(JSON.stringify(value)).length

// O recibo inclui o visor e a formatação do provedor. A foto tem resolução fixa.
// Estimamos a densidade pelo turno anterior e reservamos folga para variações
// de conteúdo. O rádio novo pode usar até um token por byte.
const margin = 1536
export function memoryWindow(mind, promptBytes, input, context) {
  const rate = mind.tokensPerByte ?? 0.5
  const base = promptBytes + bytes([input, context])
  const radio = bytes(context.radio)
  const available = contextLimit - outputLimit - margin - radio
  const capacity = Math.floor(available / rate) - (base - radio)
  const records = mind.history?.length
    ? mind.history
    : [
        ...(mind.memories ?? []).map(memoria => ({ memoria })),
        ...(mind.voices ?? []).map(fala => ({ fala })),
      ]
  let size = 2,
    start = records.length
  while (start) {
    const next = bytes(records[start - 1]) + (size === 2 ? 0 : 1)
    if (size + next > capacity) break
    size += next
    start--
  }
  return {
    history: records.slice(start),
    tokensPerByte: inputTokens => Math.min(1, Math.max(0.25, inputTokens / (base + size))),
  }
}

// Uma ordem só entra no histórico quando o jogo devolve o resultado.
// O registro contém dados de deslocamento, sem a imagem,
// mensagens recebidas ou a resposta bruta de uma ferramenta.
export function observation(frame, last, decision) {
  const { posicao, rumo } = frame.sensors
  const record = { posicao, rumo }
  if (frame.previous !== null) {
    const { fala, memoria, desejo, ...args } = last.args
    const { ok, metros, destinos, cortes, interrompido } = frame.result
    record.acao = { ferramenta: last.name, ...args, ok }
    if (Number.isFinite(metros)) record.acao.metros = metros
    if (Number.isSafeInteger(destinos)) record.acao.destinos = destinos
    if (Number.isSafeInteger(cortes)) record.acao.cortes = cortes
    if (interrompido === true) record.acao.interrompido = true
    const { erro, etapas } = frame.result
    if (typeof erro === 'string' && /^[a-z_]{1,40}$/.test(erro)) record.acao.erro = erro
    if (last.name === 'percorrer' && Array.isArray(etapas)) {
      record.acao.etapas = []
      for (const [i, p] of args.pontos.entries()) {
        const step = etapas[i]
        if (!Array.isArray(step) || p.x !== step[0] || p.z !== step[1] ||
          !['chegou', 'sem_apoio', 'destino_inviavel', 'passagem_bloqueada'].includes(step[2])) break
        record.acao.etapas.push([p.x, p.z, step[2]])
      }
    }
  }
  if (decision.memory) record.memoria = decision.memory
  if (decision.speech) record.fala = decision.speech
  return record
}
