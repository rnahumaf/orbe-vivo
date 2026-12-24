import { fixed, noise } from '../public/land.js'
import { fruit, rocks, trees } from '../public/nature.js'
import { look } from './world.js'

function group(o) {
  if (o.type === 'arvore') return 'arvore ' + trees[o.species]
  if (o.type === 'fruto') return 'fruto ' + fruit[o.species].name
  if (o.type === 'pedra') return 'pedra ' + rocks[o.composition]
  return o.type
}

// A geração recebe apenas o inventário físico da nova área, nunca a memória do organismo.
export function generationRequest(s, job, model) {
  const ids = new Set(job.ids)
  const types = {}
  for (const item of [...s.items, ...s.body.items]) {
    if (ids.has(item.id)) types[group(item)] = (types[group(item)] ?? 0) + 1
  }
  if (!Object.keys(types).length) return null
  return {
    endpoint: 'responses',
    body: {
      model,
      store: false,
      reasoning: { effort: 'low' },
      max_output_tokens: 1600,
      provider: { max_price: { prompt: 0.16, completion: 0.6, request: 0 } },
      instructions: [
        'Crie uma pequena região natural de um mundo sem personagens. Responda apenas com um objeto JSON válido, sem comentários.',
        'Para CADA chave de tipos, mantenha exatamente a chave incluindo espaços e acentos. Valor [forma, material, gramas, firmeza, portátil, construção].',
        'Forma é uma descrição visual curta em português, até 48 caracteres. Material até 24 caracteres. Use apenas nomes e adjetivos.',
        'Gramas é um inteiro de 1 a 100000, firmeza de 1 a 100. Portátil é booleano. Construção é "abrigo", "mureta" ou "nenhuma".',
        'Varie as propriedades locais de forma coerente com o clima. Árvores são fixas. Frutos e ervas são portáteis.',
        'O tipo material é uma peça solta inventada por você, portátil e adequada para construção. Exemplo {"material":["placa de argila porosa","argila",740,68,true,"mureta"]}.',
      ].join(' '),
      input: JSON.stringify({ clima: job.weather, regioes: job.regions, tipos: types }),
    },
  }
}

function phrase(value, max) {
  if (typeof value !== 'string' || value.length > max || !/^\p{L}[\p{L}\p{M} -]+$/u.test(value))
    throw new Error('Descrição inválida')
  return value.trim()
}
function profile(row, type) {
  if (!Array.isArray(row) || row.length !== 6) throw new Error('Perfil incompleto')
  const [form, material, grams, strength, portable, use] = row
  if (
    !Number.isInteger(grams) ||
    grams < 1 ||
    grams > 100000 ||
    !Number.isInteger(strength) ||
    strength < 1 ||
    strength > 100 ||
    typeof portable !== 'boolean' ||
    !['abrigo', 'mureta', 'nenhuma'].includes(use) ||
    (type === 'material' && (!portable || use === 'nenhuma'))
  )
    throw new Error('Perfil inválido')
  return {
    form: phrase(form, 48),
    material: phrase(material, 24),
    grams,
    strength,
    portable: !fixed({ type }) && portable,
    build: portable && use !== 'nenhuma' ? use : null,
  }
}

export function applyProfiles(s, job, data, emit) {
  const text = data?.output
    ?.filter((o) => o.type === 'message')
    .flatMap((o) => o.content ?? [])
    .filter((p) => p.type === 'output_text')
    .map((p) => p.text)
    .join('')
    .trim()
  if (!text || data.status === 'incomplete' || text.length > 8000) throw new Error('Área incompleta')
  const proposed = JSON.parse(text.replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ''))
  const ids = new Set(job.ids)
  const selected = [...s.items, ...s.body.items].filter((o) => ids.has(o.id))
  const profiles = {}
  for (const o of selected) profiles[group(o)] ??= profile(proposed[group(o)], o.type)
  // O modelo define as propriedades típicas. A variação individual fica estável ao recarregar.
  const assigned = selected.map((o) => {
    const base = profiles[group(o)]
    const grams = Math.max(1, Math.round(base.grams * (0.78 + 0.44 * noise(o.id, 1, s.seed))))
    const strength = Math.max(1, Math.min(100, base.strength + Math.round(10 * noise(o.id, 2, s.seed) - 5)))
    o.traits = { ...base, grams, strength }
    if (o.type === 'pedra') o.traits.material = rocks[o.composition]
    return { id: o.id, ...o.traits }
  })
  s.lastLook = null
  look(s)
  emit('propriedades', { regioes: job.regions, objetos: assigned })
}
