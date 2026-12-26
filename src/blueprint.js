import { draw, geology } from './resources.js'
import { round } from '../public/land.js'

// Um eixo generalizado em radianos aciona uma árvore de componentes.
// O passo de uma guia é dado em m/rad. Para uma roda, a razão é adimensional.
const material = { aco: 7850, aluminio: 2700, cobre: 8960 }
const joint = ['giro', 'vertical', 'horizontal']
const partFields = ['parent', 'axis', 'shape', 'material', 'width', 'height', 'thickness', 'ratio', 'spring', 'sail']
const rotorFields = [...partFields, 'damping']
const guideFields = [...rotorFields, 'stroke']
export const maxStroke = Object.freeze({ vertical: 0.65, horizontal: 0.36 })
const invalid = () => { throw new Error('Projeto mecânico inválido.') }
function fields(value, keys) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype ||
      Object.keys(value).length !== keys.length || !keys.every((k) => Object.hasOwn(value, k))) invalid()
}
function number(v, low, high) {
  if (!Number.isFinite(v) || v < low || v > high) invalid()
  return v
}

export function compile(description) {
  fields(description, ['version', 'history', 'nodes'])
  const { nodes, history, version } = description
  if (![1, 2].includes(version) || !Array.isArray(nodes) || nodes.length < 3 || nodes.length > 6 ||
      typeof history !== 'string' || !history.trim() || history.length > 240) invalid()
  let mass = 0
  const result = Array.from(nodes, (part, i) => {
    fields(part, version === 1 ? partFields : part?.axis === 'giro' ? rotorFields : guideFields)
    if (!Number.isInteger(part.parent) || (i ? part.parent < 0 || part.parent >= i : part.parent !== -1)) invalid()
    if (!joint.includes(part.axis) || !['disco', 'placa'].includes(part.shape) ||
        typeof part.material !== 'string' || !Object.hasOwn(material, part.material)) invalid()
    const w = number(part.width, 0.22, 0.65), h = number(part.height, 0.18, 0.65)
    const t = number(part.thickness, 0.001, 0.018)
    if (part.shape === 'disco' && w !== h) invalid()
    const area = part.shape === 'disco' ? Math.PI * w * w / 4 : w * h
    const kg = area * t * material[part.material]
    mass += kg
    number(part.spring, 0, 75)
    number(part.sail, 0, part.axis === 'giro' ? 1 : 0)
    number(part.ratio, 0.01, part.axis === 'giro' ? 3 : 0.1)
    if (version === 2) {
      // Coeficientes viscosos locais em N·m·s/rad nos eixos e N·s/m nas guias.
      number(part.damping, 0, part.axis === 'giro' ? 1 : 60)
      if (part.axis !== 'giro') number(part.stroke, 0.08, maxStroke[part.axis])
    }
    if (kg > 20 || mass > 45) invalid()
    return { ...part, kg, area }
  })
  if (new Set(result.map((n) => n.axis)).size !== 3 || result[0].axis !== 'giro') invalid()
  for (const n of result) {
    n.drive = n.ratio * (n.parent < 0 ? 1 : result[n.parent].drive)
    if (n.parent >= 0 && result[n.parent].axis !== 'giro') invalid()
    number(n.drive, 0.005, n.axis === 'giro' ? 5 : 0.12)
  }
  return { history, mass, nodes: result }
}

const central = (x, y) => Math.max(Math.abs(x), Math.abs(y)) < 6

export function blueprint(s, x, y) {
  const context = geology(s, x, y)
  const n = (i) => draw(s, 'oficina', x, y, i)
  const node = (parent, axis, shape, material, width, height, thickness, ratio, spring, sail = 0) =>
    ({ parent, axis, shape, material, width, height, thickness, ratio, spring, sail })
  const r = round(0.42 + 0.2 * n(0))
  const nodes = [
    node(-1, 'giro', 'disco', 'aluminio', r, r, 0.006, 1, 0, round(0.55 + 0.44 * n(1))),
    node(0, 'vertical', 'placa', 'aluminio', round(0.28 + 0.15 * n(2)), 0.26, 0.004, round(0.04 + 0.03 * n(3)), 0),
    node(0, 'horizontal', 'placa', context.basalt > 0.45 ? 'aco' : 'cobre', 0.32, round(0.33 + 0.16 * n(4)),
      0.003, round(0.05 + 0.03 * n(5)), round(12 + 32 * n(6))),
  ]
  if (n(7) > 0.5) nodes.push(node(0, 'giro', 'disco', 'aco', 0.24, 0.24, 0.008, round(0.36 + n(8)), 0))
  const salt = context.basin > 0.55
  const history = salt ? 'Triagem de sal em uma antiga bacia de evaporação.' :
    'Separação de minério junto a uma frente de extração exposta pela erosão.'
  // A oficina inicial conserva o projeto e o comportamento da primeira versão.
  if (central(x, y)) return { version: 1, nodes, history }

  const [rotor, lift, slide, gear] = nodes
  rotor.damping = round(0.03 + 0.12 * context.industry)
  lift.damping = round(6 + 18 * context.basalt)
  lift.stroke = round((salt ? 0.38 : 0.24) + 0.2 * context.industry)
  slide.damping = round((salt ? 24 : 8) + 12 * context.industry)
  slide.stroke = round((salt ? 0.14 : 0.24) + 0.12 * context.basalt)
  if (gear) {
    // Nas salinas a transmissão aciona a peneira. Em terreno basáltico
    // ela aciona o elevador. Nos demais pátios as duas guias dividem o eixo.
    gear.damping = round(0.02 + 0.08 * context.basalt)
    if (!salt) lift.parent = 1
    if (salt || context.basalt <= 0.45) slide.parent = 1
  }
  return { version: 2, nodes: gear ? [rotor, gear, lift, slide] : nodes, history }
}

export function candidate(s, x, y) {
  return !central(x, y) && y % 3 !== 0 &&
    draw(s, 'usina', x, y) < 0.036 * geology(s, x, y).industry
}

// Esta entrada não recebe a memória do piloto, chaves ou o inventário dos jogadores.
export function designRequest(s, x, y, model) {
  const { basalt, basin, industry } = geology(s, x, y)
  const example = blueprint(s, x, y)
  const damping = example.version === 2 ?
    'Use damping de 0 a 1 nos giros e de 0 a 60 nas guias. Só nas guias inclua stroke em metros, ' +
    'de 0.08 a 0.65 na vertical e de 0.08 a 0.36 na horizontal. ' : ''
  return { endpoint: 'responses', body: {
    model, store: false, max_output_tokens: 900,
    instructions: 'Projete um conjunto industrial abandonado conforme a geologia. Só JSON. Use o esquema do exemplo, ' +
      '3 a 6 peças, três eixos distintos, primeiro giro. Ligue as demais a giros anteriores por parent. ' +
      'Material aco, aluminio ou cobre. Largura e altura de 0.22 a 0.62 m, iguais no disco. Espessura de 0.001 a 0.008 m. ' +
      'Razão de 0.01 a 0.09 m/rad nas guias, 0.2 a 1.36 nos giros. Mola de 0 a 60. Vela de 0 a 1 só em giro. ' + damping +
      'Até 20 kg por peça e 45 kg ao todo. Em history use até 240 caracteres em português com a história geológica e industrial.',
    input: JSON.stringify({ basalt, basin, industry, example }),
  } }
}
