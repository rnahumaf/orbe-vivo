import { recipes } from './workshop.js'
import { earthwork } from './earthworks.js'

import { friendship, letterLimit } from '../public/vida/companion.js'

export const interval = 4200
export const radioLimit = letterLimit
export const inboxSize = 4
const string = (maxLength, description) => ({ type: 'string', maxLength, description })
const number = (minimum, maximum) => ({ type: 'number', minimum, maximum })
const integer = (minimum, maximum) => ({ ...number(minimum, maximum), type: 'integer' })
const option = (...values) => ({ type: 'string', enum: values })
const point = { x: number(-4, 26), z: number(-14, 4) }
const route = {
  type: 'array',
  minItems: 2,
  maxItems: 4,
  items: { type: 'object', properties: point, required: ['x', 'z'], additionalProperties: false },
}

// O servidor e o motor usam o mesmo vocabulário. Nenhum texto de rádio
// é executável. Os dados de personagem ficam no servidor.
const instruments = {
  visao: [
    'Aponte a cabeça e fotografe. Graus relativos ao chassi. Pan positivo à esquerda, inclinação negativa para o chão.',
    { pan: integer(-100, 100), inclinacao: integer(-75, 35) },
  ],
  temperatura: [
    'Leia a temperatura superficial ao redor, em °C. Grade do chão visível à frente, espaçamento em metros.',
    { passo: number(0.25, 0.7) },
  ],
  inventario: [
    'Abra a mochila para ver matérias-primas, objetos prontos, receitas e o que já pode fabricar.',
    {},
  ],
  movimento: [
    'Consulte o relevo ou manobre em linha reta. Valor em metros (até 3), ou grau de giro positivo à esquerda e negativo à direita. Use 0 para consultar.',
    { modo: option('ler', 'avancar', 'recuar', 'girar'), valor: number(-180, 180) },
  ],
  navegar: [
    'Escolha coordenadas x,z em metros. Procure uma rota sobre o relevo com desvio de obstáculos. Use os marcos ou escolha outro ponto.',
    point,
  ],
  percorrer: [
    'Explore em movimento. Escolha de 2 a 4 destinos sucessivos {x,z} em metros. O chassi contorna obstáculos e tenta o próximo ponto se um estiver bloqueado.',
    { pontos: route },
  ],
  pinca: [
    'Construa depois de consultar o inventário. Fabricar guarda uma peça pronta. Instalar usa uma peça pronta no chão à frente.',
    { modo: option('fabricar', 'instalar'), objeto: option(...Object.keys(recipes)) },
  ],
  conectar: [
    'Abra uma passagem para a água correr do lago para o cânion. A broca escolhe o traçado e se aproxima sozinha.',
    {},
  ],
  escavar: [
    'Abra de 1 a 5 trechos contíguos da rampa, a partir da frente de corte.',
    { trechos: integer(1, 5) },
  ],
  cavar: [
    'Faça um corte livre de 0,35 a 6,5 m entre (x1,z1) e (x2,z2). Fundos são altitudes absolutas em m, inclinação até 40%. Canal a céu aberto ou túnel com largura mínima de 1,6 m. O chassi procura um posto seguro e se aproxima sozinho.',
    {
      modo: option('canal', 'tunel'), x1: point.x, z1: point.z, x2: point.x, z2: point.z,
      fundo1: number(-3.8, 6.5), fundo2: number(-3.8, 6.5), largura: number(0.8, 2.4),
    },
  ],
  esperar: [
    'Faça uma pausa breve quando precisar. Pode falar durante qualquer ação.',
    { segundos: integer(2, 5) },
  ],
}
const journal = {
  fala: string(180, 'Única transmissão pública. Use "" para ficar em silêncio.'),
  memoria: string(
    200,
    'Fato já observado que vale lembrar. Não inclua raciocínio nem transcreva o rádio. Vazio se não houver.',
  ),
  desejo: string(120, 'Plano público em primeira pessoa ou "" para manter.'),
}

export const tools = Object.entries(instruments).map(([name, [description, params]]) => {
  const properties = { ...params, ...journal }
  return {
    type: 'function',
    name,
    description,
    strict: true,
    parameters: {
      type: 'object',
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    },
  }
})

// Uma resposta por posição no lote. Os identificadores ficam fora do
// modelo. A fala espontânea nunca serve como recibo de uma mensagem.
const reply = {
  tipo: option('pergunta', 'ordem', 'sugestao', 'comentario'),
  estado: option('respondido', 'aceito', 'recusado', 'esclarecer', 'anotado'),
  texto: string(240, 'Resposta pessoal. Pode recusar também por preferência ou por ter outros planos.'),
  objetivo: option('nenhum', 'chegar', 'escavar', 'fabricar', 'instalar', 'inventario',
    'visao', 'temperatura', 'movimento', 'esperar', 'percorrer', 'cavar', 'conectar'),
  ...point,
  alvo: string(12, 'Nome da receita para fabricar ou instalar, ou quantidade de cortes para escavar. Vazio nos demais casos.'),
}

const answers = count => ({
  type: 'array', minItems: count, maxItems: count,
  items: { type: 'object', properties: reply, required: Object.keys(reply), additionalProperties: false },
})

export function turnTools(count, report = false, companion = false) {
  if (!count && !report && !companion) return tools
  const personal = companion ? {
    pensamento: string(130, 'Impressão pública no diário, em primeira pessoa. Vazio se nada mudou.'),
    ...(count && friendship),
  } : {}
  return tools.map(tool => {
    const schema = tool.parameters
    return { ...tool, parameters: {
      ...schema, required: [...schema.required, ...Object.keys(personal), ...(count ? ['respostas'] : [])],
      properties: {
        ...schema.properties,
        ...personal,
        ...(report && { fala: { type: 'string', minLength: 1, maxLength: 180,
          description: 'Informe o desfecho ao observador. Conte o que descobriu ou o que ainda impede a ação.' } }),
        ...(count && { respostas: answers(count) }),
      },
    } }
  })
}

function consistent({ tipo, estado, texto, objetivo, alvo }) {
  if (estado === 'anotado' && !['comentario', 'sugestao'].includes(tipo)) return false
  if (!texto.trim() && estado !== 'anotado') return false
  if (tipo === 'ordem' && estado === 'respondido') return false
  if (estado !== 'aceito') return objetivo === 'nenhum'
  if (objetivo === 'nenhum') return false
  if (objetivo === 'fabricar' || objetivo === 'instalar') return Object.hasOwn(recipes, alvo)
  if (objetivo === 'escavar') return !alvo || /^[1-9]\d?$/.test(alvo)
  return true
}

function matches(rule, value) {
  if (rule.type === 'array')
    return (
      Array.isArray(value) &&
      value.length >= rule.minItems &&
      value.length <= rule.maxItems &&
      value.every(p => valid(rule.items.properties, p))
    )
  if (rule.enum) return rule.enum.includes(value)
  if (rule.type === 'string') return typeof value === 'string' && value.length <= rule.maxLength
  return (
    Number.isFinite(value) &&
    (rule.type !== 'integer' || Number.isInteger(value)) &&
    value >= rule.minimum &&
    value <= rule.maximum
  )
}

function valid(schema, data) {
  return (
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    Object.keys(data).length === Object.keys(schema).length &&
    Object.entries(schema).every(([k, rule]) => Object.hasOwn(data, k) && matches(rule, data[k]))
  )
}

export function validCall(call) {
  if (
    !call ||
    typeof call.name !== 'string' ||
    !Object.hasOwn(instruments, call.name) ||
    !valid(instruments[call.name][1], call.args)
  )
    return false
  const { modo, valor } = call.args
  if (call.name === 'cavar') return !!earthwork(call.args)
  if (call.name === 'movimento') {
    if (modo === 'ler') return valor === 0
    if (modo === 'girar') return valor !== 0
    return valor >= 0.05 && valor <= 3
  }
  return true
}

export function parseDecision(output, count = 0, available = tools) {
  const calls = Array.isArray(output) && output.filter(item => item?.type === 'function_call')
  if (calls.length !== 1 || typeof calls[0].arguments !== 'string') return
  let data
  try {
    data = JSON.parse(calls[0].arguments)
  } catch {
    return
  }
  if (!data || typeof data !== 'object') return
  const tool = available.find(t => t.name === calls[0].name)
  if (!tool || !valid(tool.parameters.properties, data)) return
  const { fala, memoria, desejo, respostas, pensamento, afeto, lembranca, ...args } = data
  const personal = pensamento === undefined ? {} : { personal: {
    thought: pensamento.trim(), ...(count && { delta: afeto, memory: lembranca.trim() }),
  } }
  if (count ? !matches(answers(count), respostas) || !respostas.every(consistent) : respostas !== undefined) return
  if (tool.parameters.properties.fala.minLength && (typeof fala !== 'string' || !fala.trim())) return
  const call = { name: tool.name, args }
  if (!valid(journal, { fala, memoria, desejo }) || !validCall(call)) return
  return { call, speech: fala.trim(), memory: memoria.trim(), wish: desejo.trim(), replies: respostas, ...personal }
}
