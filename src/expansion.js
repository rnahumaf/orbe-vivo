import { look } from './world.js'

// A IA descreve somente sucata e vestígios industriais. Massa, raridade, vida,
// energia e componentes aproveitáveis continuam sob controle da simulação.
function selecionar(s, job) {
  const ids = new Set(job.ids)
  return [...s.items, ...s.body.items].filter((o) =>
    ids.has(o.id) && ['sucata', 'carcaca', 'chapa', 'fio', 'circuito'].includes(o.type))
}
export function generationRequest(s, job, model) {
  const tipos = {}
  for (const o of selecionar(s, job)) tipos[o.type] = (tipos[o.type] ?? 0) + 1
  if (!Object.keys(tipos).length) return null
  return {
    endpoint: 'responses',
    body: {
      model, store: false, reasoning: { effort: 'low' }, max_output_tokens: 800,
      provider: { max_price: { prompt: 0.16, completion: 0.6, request: 0 } },
      instructions: [
        'Descreva vestígios industriais de uma sociedade extinta em solo árido, com pouco oxigênio.',
        'Responda apenas com JSON válido. Para cada chave de tipos, use a mesma chave e [forma, material].',
        'Em português brasileiro, só nomes e adjetivos, até 48 e 24 caracteres respectivamente.',
        'Exemplo: {"sucata":["caixa de transmissão corroída","liga metálica"]}.',
      ].join(' '),
      input: JSON.stringify({ clima: job.weather, regioes: job.regions, tipos }),
    },
  }
}
function frase(valor, limite) {
  if (typeof valor !== 'string' || valor.length > limite || !/^\p{L}[\p{L}\p{M} -]+$/u.test(valor))
    throw new Error('Descrição inválida.')
  return valor.trim()
}
export function applyProfiles(s, job, data, emit) {
  const texto = data?.output?.filter((o) => o.type === 'message').flatMap((o) => o.content ?? [])
    .filter((p) => p.type === 'output_text').map((p) => p.text).join('').trim()
  if (!texto || data.status === 'incomplete' || texto.length > 8000) throw new Error('Área incompleta.')
  const resposta = JSON.parse(texto.replace(/^```(?:json)?\s*|\s*```$/gi, ''))
  const perfis = selecionar(s, job).map((o) => {
    const linha = resposta[o.type]
    if (!Array.isArray(linha) || linha.length !== 2) throw new Error('Perfil incompleto.')
    return { o, perfil: { forma: frase(linha[0], 48), material: frase(linha[1], 24) } }
  })
  for (const { o, perfil } of perfis) o.perfil = perfil
  s.lastLook = null
  look(s, null, emit)
  emit('propriedades', { regioes: job.regions, objetos: perfis.map(({ o, perfil }) => ({ id: o.id, ...perfil })) })
}
