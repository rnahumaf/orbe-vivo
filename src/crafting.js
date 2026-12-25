import { builds, radius } from '../public/land.js'
import { fruit, rocks } from '../public/nature.js'

// Sistema físico de composição, desconstrução em elementos fundamentais,
// descoberta de estruturas/mobílias construíveis e preparo de refeições.

export const RAW_TYPES = new Set([
  'bloco_pedra',
  'tabua_madeira',
  'graveto',
  'fibra_vegetal',
  'argila',
  'tijolo',
  'ferro',
  'vidro',
  'tecido',
  'quartzo',
])

export const FOOD_INGREDIENTS = new Set(['fruto', 'erva', 'farinha', 'mel', 'grao', 'especiaria'])

export const ELEMENT_INFO = {
  bloco_pedra: { form: 'bloco de pedra lavrada', material: 'pedra', grams: 920, strength: 84, build: 'parede' },
  tabua_madeira: { form: 'tábua de madeira serrada', material: 'madeira', grams: 540, strength: 64, build: 'parede' },
  graveto: { form: 'feixe de gravetos firmes', material: 'madeira', grams: 190, strength: 42, build: 'abrigo' },
  fibra_vegetal: { form: 'corda de fibras vegetais', material: 'fibra', grams: 160, strength: 46, build: 'abrigo' },
  argila: { form: 'bloco de argila moldável', material: 'argila', grams: 620, strength: 58, build: 'mureta' },
  tijolo: { form: 'tijolo cozido de barro', material: 'cerâmica', grams: 780, strength: 76, build: 'parede' },
  ferro: { form: 'barra e pregos de ferro', material: 'ferro', grams: 680, strength: 92, build: 'parede' },
  vidro: { form: 'lâmina de vidro translúcido', material: 'vidro', grams: 360, strength: 52, build: 'parede' },
  tecido: { form: 'manta de tecido macio', material: 'tecido', grams: 240, strength: 38, build: 'abrigo' },
  quartzo: { form: 'cristal de quartzo polido', material: 'quartzo', grams: 310, strength: 88, build: 'mureta' },
  farinha: { form: 'pacote de farinha fresca', material: 'grão', grams: 350, strength: 15, build: null },
  mel: { form: 'pote de mel dourado', material: 'mel', grams: 280, strength: 20, build: null },
  grao: { form: 'punhado de grãos selecionados', material: 'grão', grams: 220, strength: 25, build: null },
  especiaria: { form: 'saquinho de especiarias aromáticas', material: 'erva', grams: 90, strength: 15, build: null },
  livro: { form: 'livro ilustrado de capa dura', material: 'papel', grams: 320, strength: 34, build: null },
  vela: { form: 'vela de cera aromática', material: 'cera', grams: 140, strength: 22, build: null },
}

export function makeElementTraits(type) {
  const info = ELEMENT_INFO[type]
  if (!info) return null
  return {
    form: info.form,
    material: info.material,
    grams: info.grams,
    strength: info.strength,
    portable: true,
    build: info.build,
  }
}

// Categorias físicas de insumos para compor receitas estruturais sem engessar materiais.
export function elementRole(o) {
  if (!o) return null
  if (o.type === 'bloco_pedra' || o.type === 'pedra' || o.type === 'tijolo') return 'pedra'
  if (o.type === 'tabua_madeira' || o.type === 'tronco') return 'madeira'
  if (o.type === 'fibra_vegetal' || o.type === 'tecido' || o.type === 'erva') return 'fibra'
  if (o.type === 'argila') return 'argila'
  if (o.type === 'ferro') return 'ferro'
  if (o.type === 'vidro' || o.type === 'quartzo') return 'cristal'
  if (o.type === 'graveto') return 'graveto'
  if (o.type === 'material') {
    const mat = (o.traits?.material ?? '').toLowerCase()
    if (/pedra|ardósia|rocha|argila|barro|cerâmica/.test(mat)) return 'pedra'
    if (/madeira|tronco/.test(mat)) return 'madeira'
    if (/ferro|metal/.test(mat)) return 'ferro'
    return o.traits?.build === 'mureta' ? 'pedra' : 'fibra'
  }
  return null
}

// Receitas estruturais, arquitetônicas e de mobília que o Orbe aprende conforme junta materiais.
export const RECIPES = {
  mureta: {
    name: 'Mureta baixa',
    category: 'estrutura',
    summary: 'Barreira baixa ou parede de labirinto',
    reach: 15,
    pad: 6,
    energy: 0.65,
    joy: 0.08,
    needs: [{ role: 'any_build', count: 1 }],
  },
  abrigo: {
    name: 'Abrigo coberto',
    category: 'estrutura',
    summary: 'Cobertura com sombra e proteção contra chuva',
    reach: 15,
    pad: 6,
    energy: 0.65,
    joy: 0.09,
    roof: true,
    needs: [{ role: 'any_build', count: 1 }],
  },
  parede: {
    name: 'Parede 3D',
    category: 'arquitetura',
    summary: 'Parede alta de pedra ou madeira para erguer cômodos e labirintos',
    reach: 14,
    pad: 5,
    energy: 0.7,
    joy: 0.1,
    needs: [{ role: 'pedra_ou_madeira', count: 1 }],
  },
  teto: {
    name: 'Teto coberto',
    category: 'arquitetura',
    summary: 'Cobertura elevada transitável por baixo que protege contra sol e chuva',
    reach: 14,
    pad: 2,
    energy: 0.85,
    joy: 0.12,
    roof: true,
    needs: [
      { role: 'madeira', count: 1 },
      { role: 'fibra_ou_madeira', count: 1 },
    ],
  },
  escada_obra: {
    name: 'Escada de madeira e pedra',
    category: 'arquitetura',
    summary: 'Escada física de degraus para subir níveis ou compor construções',
    reach: 15,
    pad: 6,
    energy: 0.9,
    joy: 0.14,
    needs: [
      { role: 'madeira', count: 1 },
      { role: 'pedra_ou_madeira', count: 1 },
    ],
  },
  cabana: {
    name: 'Cabana de madeira',
    category: 'edificacao',
    summary: 'Cabana acolhedora com porta e interior explorável',
    reach: 22,
    pad: 14,
    energy: 1.0,
    joy: 0.2,
    roof: true,
    outdoorOnly: true,
    needs: [
      { role: 'madeira', count: 2 },
      { role: 'fibra_ou_madeira', count: 1 },
    ],
  },
  comodo: {
    name: 'Cômodo fechado',
    category: 'edificacao',
    summary: 'Cômodo completo com paredes, porta, piso e teto onde o Orbe pode entrar',
    reach: 22,
    pad: 14,
    energy: 1.05,
    joy: 0.22,
    roof: true,
    outdoorOnly: true,
    needs: [
      { role: 'pedra', count: 2 },
      { role: 'madeira', count: 2 },
    ],
  },
  casa: {
    name: 'Casa artesanal',
    category: 'edificacao',
    summary: 'Casa artesanal completa com interior habitável e telhado',
    reach: 24,
    pad: 16,
    energy: 1.1,
    joy: 0.24,
    roof: true,
    outdoorOnly: true,
    needs: [{ role: 'any_build', count: 2 }],
  },
  mesa: {
    name: 'Mesa de madeira',
    category: 'mobilia',
    summary: 'Mesa 3D resistente para apoiar refeições ou se esconder embaixo',
    reach: 13,
    pad: 5,
    energy: 0.65,
    joy: 0.12,
    needs: [{ role: 'madeira', count: 2 }],
  },
  cadeira: {
    name: 'Cadeira artesanal',
    category: 'mobilia',
    summary: 'Assento 3D de madeira para compor salas ou jardins',
    reach: 12,
    pad: 4,
    energy: 0.5,
    joy: 0.1,
    needs: [
      { role: 'madeira', count: 1 },
      { role: 'graveto_ou_madeira', count: 1 },
    ],
  },
  bau: {
    name: 'Baú de madeira',
    category: 'mobilia',
    summary: 'Baú 3D onde o Orbe pode entrar para brincar de esconde-esconde',
    reach: 13,
    pad: 5,
    energy: 0.65,
    joy: 0.14,
    needs: [
      { role: 'madeira', count: 1 },
      { role: 'any_build', count: 1 },
    ],
  },
  armario: {
    name: 'Armário de madeira',
    category: 'mobilia',
    summary: 'Armário 3D alto com portas onde o Orbe pode entrar e se abrigar',
    reach: 14,
    pad: 5,
    energy: 0.8,
    joy: 0.16,
    needs: [
      { role: 'madeira', count: 2 },
      { role: 'ferro_ou_pedra', count: 1 },
    ],
  },
  estante: {
    name: 'Estante de madeira',
    category: 'mobilia',
    summary: 'Estante 3D para decorar cômodos e casas',
    reach: 14,
    pad: 5,
    energy: 0.7,
    joy: 0.12,
    needs: [
      { role: 'madeira', count: 2 },
      { role: 'graveto_ou_fibra', count: 1 },
    ],
  },
  cama: {
    name: 'Cama confortável',
    category: 'mobilia',
    summary: 'Cama macia onde descansar recupera energia mais depressa',
    reach: 14,
    pad: 6,
    energy: 0.75,
    joy: 0.18,
    needs: [
      { role: 'madeira', count: 1 },
      { role: 'fibra', count: 1 },
    ],
  },
  fogao: {
    name: 'Fogão de pedra',
    category: 'mobilia',
    summary: 'Fogão acolhedor que potencializa o preparo de refeições',
    reach: 14,
    pad: 6,
    energy: 0.85,
    joy: 0.16,
    needs: [
      { role: 'pedra', count: 2 },
      { role: 'ferro_ou_argila', count: 1 },
    ],
  },
  luminaria: {
    name: 'Luminária artesanal',
    category: 'mobilia',
    summary: 'Lanterna 3D quente que ilumina o ambiente ao anoitecer',
    reach: 12,
    pad: 4,
    energy: 0.55,
    joy: 0.16,
    needs: [
      { role: 'cristal', count: 1 },
      { role: 'ferro_ou_madeira', count: 1 },
    ],
  },
  escultura: {
    name: 'Escultura de pedra',
    category: 'arte',
    summary: 'Obra esculpida para surpreender e encantar a pessoa',
    reach: 13,
    pad: 5,
    energy: 0.75,
    joy: 0.22,
    needs: [
      { role: 'pedra', count: 2 },
      { role: 'cristal_ou_argila', count: 1 },
    ],
  },
}

function matchesRole(o, role) {
  const r = elementRole(o)
  if (role === 'any_build') return Boolean(builds(o) || r)
  if (role === 'pedra_ou_madeira') return r === 'pedra' || r === 'madeira' || r === 'argila'
  if (role === 'fibra_ou_madeira') return r === 'fibra' || r === 'madeira' || r === 'graveto'
  if (role === 'graveto_ou_madeira') return r === 'graveto' || r === 'madeira'
  if (role === 'graveto_ou_fibra') return r === 'graveto' || r === 'fibra'
  if (role === 'ferro_ou_pedra') return r === 'ferro' || r === 'pedra'
  if (role === 'ferro_ou_argila') return r === 'ferro' || r === 'argila' || r === 'pedra'
  if (role === 'ferro_ou_madeira') return r === 'ferro' || r === 'madeira' || r === 'graveto'
  if (role === 'cristal_ou_argila') return r === 'cristal' || r === 'argila' || r === 'pedra'
  return r === role
}

// Seleciona os índices exatos da bolsa que satisfazem a receita (priorizando preferredIdx se válido).
export function pickRecipeIngredients(items, kind, preferredIdx = -1) {
  const recipe = RECIPES[kind]
  if (!recipe) return null
  const used = new Set()
  const chosen = []
  for (const need of recipe.needs) {
    for (let k = 0; k < need.count; k++) {
      let found = -1
      if (preferredIdx >= 0 && !used.has(preferredIdx) && matchesRole(items[preferredIdx], need.role)) {
        found = preferredIdx
      } else {
        for (let i = 0; i < items.length; i++) {
          if (used.has(i)) continue
          if (matchesRole(items[i], need.role)) {
            found = i
            break
          }
        }
      }
      if (found < 0) return null
      used.add(found)
      chosen.push(found)
    }
  }
  return chosen
}

export function craftableRecipes(items, inside = false) {
  const out = []
  for (const [key, recipe] of Object.entries(RECIPES)) {
    if (inside && recipe.outdoorOnly) continue
    if (pickRecipeIngredients(items, key)) out.push(key)
  }
  return out
}

// Atualiza o repertório de receitas descobertas pela consciência quando junta novos materiais.
export function discoverRecipes(s, emit) {
  s.recipes ??= []
  const now = craftableRecipes(s.body.items, Boolean(s.body.inside))
  const learned = []
  for (const key of now) {
    if (!s.recipes.includes(key)) {
      s.recipes.push(key)
      learned.push(key)
    }
  }
  if (learned.length && emit) {
    emit('receita_aprendida', {
      receitas: learned,
      texto:
        'Aprendi a construir ' + learned.map((k) => RECIPES[k].name.toLowerCase()).join(', ') + '.',
    })
  }
  return learned
}

// Objetos desmontáveis do mundo real e os elementos fundamentais obtidos ao desconstruí-los.
export function canDisassemble(o) {
  if (!o) return false
  if (['loja', 'farmacia', 'predio', 'fonte', 'escada_interior', 'porta_saida'].includes(o.type)) return false
  if (o.type === 'casa' && !o.crafted) return false
  return [
    'pedra',
    'tronco',
    'arvore',
    'mureta',
    'parede',
    'abrigo',
    'teto',
    'escada_obra',
    'cabana',
    'comodo',
    'casa',
    'mesa',
    'cadeira',
    'armario',
    'estante',
    'cama',
    'bau',
    'fogao',
    'bancada',
    'banco',
    'placa',
    'poste',
    'luminaria',
    'escultura',
    'material',
  ].includes(o.type)
}

export function disassembleYield(o) {
  if (!canDisassemble(o)) return []
  switch (o.type) {
    case 'pedra':
      return o.composition === 2
        ? ['bloco_pedra', 'quartzo', 'quartzo']
        : o.size >= 7
          ? ['bloco_pedra', 'bloco_pedra', 'argila']
          : ['bloco_pedra', 'bloco_pedra']
    case 'tronco':
      return ['tabua_madeira', 'tabua_madeira', 'graveto']
    case 'arvore':
      return ['tabua_madeira', 'tabua_madeira', 'fibra_vegetal', 'graveto']
    case 'mureta':
      return ['bloco_pedra', 'argila']
    case 'parede':
      return ['bloco_pedra', 'tijolo']
    case 'abrigo':
      return ['tabua_madeira', 'fibra_vegetal']
    case 'teto':
      return ['tabua_madeira', 'tabua_madeira', 'fibra_vegetal']
    case 'escada_obra':
      return ['tabua_madeira', 'bloco_pedra']
    case 'cabana':
      return ['tabua_madeira', 'tabua_madeira', 'fibra_vegetal']
    case 'comodo':
      return ['bloco_pedra', 'bloco_pedra', 'tabua_madeira', 'tabua_madeira']
    case 'casa':
      return ['bloco_pedra', 'tabua_madeira', 'tijolo', 'vidro']
    case 'mesa':
      return ['tabua_madeira', 'tabua_madeira', 'graveto']
    case 'cadeira':
      return ['tabua_madeira', 'graveto']
    case 'armario':
      return ['tabua_madeira', 'tabua_madeira', 'ferro']
    case 'estante':
      return ['tabua_madeira', 'tabua_madeira', 'graveto']
    case 'cama':
      return ['tabua_madeira', 'tecido', 'fibra_vegetal']
    case 'bau':
      return ['tabua_madeira', 'tabua_madeira', 'ferro']
    case 'fogao':
      return ['bloco_pedra', 'bloco_pedra', 'ferro']
    case 'bancada':
      return ['tabua_madeira', 'bloco_pedra']
    case 'banco':
      return ['tabua_madeira', 'ferro']
    case 'placa':
      return ['tabua_madeira', 'graveto']
    case 'poste':
      return ['ferro', 'vidro']
    case 'luminaria':
      return ['quartzo', 'ferro']
    case 'escultura':
      return ['bloco_pedra', 'quartzo']
    case 'material': {
      const role = elementRole(o)
      if (role === 'pedra') return ['bloco_pedra', 'argila']
      if (role === 'madeira') return ['tabua_madeira', 'graveto']
      return ['fibra_vegetal', 'argila']
    }
    default:
      return []
  }
}

// =========================================================================
// CULINÁRIA E PREPARO DE REFEIÇÕES COM FRUTAS E INGREDIENTES ARMAZENADOS
// =========================================================================
export function edibleIngredient(o) {
  if (!o) return false
  if (o.type === 'fruto') return !o.rot
  return ['erva', 'farinha', 'mel', 'grao', 'especiaria'].includes(o.type)
}

export const MEAL_RECIPES = [
  {
    id: 'torta_frutas',
    name: 'Torta artesanal de frutas',
    check: (pool) => pool.some((o) => o.type === 'farinha' || o.type === 'grao') && pool.some((o) => o.type === 'fruto'),
    pick: (pool) => [
      pool.findIndex((o) => o.type === 'farinha' || o.type === 'grao'),
      pool.findIndex((o) => o.type === 'fruto'),
    ],
    food: 76,
    health: 14,
    cures: false,
    joy: 0.26,
    life: 3800,
    look: 'Torta dourada recheada de frutas frescas',
  },
  {
    id: 'doce_pomar',
    name: 'Doce caseiro de pomar',
    check: (pool) => pool.some((o) => o.type === 'mel') && pool.some((o) => o.type === 'fruto'),
    pick: (pool) => [pool.findIndex((o) => o.type === 'mel'), pool.findIndex((o) => o.type === 'fruto')],
    food: 64,
    health: 10,
    cures: false,
    joy: 0.28,
    life: 3200,
    look: 'Compota dourada de frutas com mel',
  },
  {
    id: 'elixir_herbal',
    name: 'Elixir herbal reconfortante',
    check: (pool) =>
      pool.some((o) => o.type === 'erva') && pool.some((o) => o.type === 'mel' || o.type === 'especiaria'),
    pick: (pool) => [
      pool.findIndex((o) => o.type === 'erva'),
      pool.findIndex((o) => o.type === 'mel' || o.type === 'especiaria'),
    ],
    food: 36,
    health: 22,
    cures: true,
    joy: 0.2,
    life: 2800,
    look: 'Infusão aromática quente de ervas e mel',
  },
  {
    id: 'cha_frutas',
    name: 'Chá aromático com frutas',
    check: (pool) => pool.some((o) => o.type === 'erva') && pool.some((o) => o.type === 'fruto'),
    pick: (pool) => [pool.findIndex((o) => o.type === 'erva'), pool.findIndex((o) => o.type === 'fruto')],
    food: 42,
    health: 15,
    cures: true,
    joy: 0.2,
    life: 2400,
    look: 'Bebida perfumada de ervas silvestres e frutas',
  },
  {
    id: 'salada_frutas',
    name: 'Salada de frutas fresca',
    check: (pool) => pool.filter((o) => o.type === 'fruto').length >= 2,
    pick: (pool) => {
      const first = pool.findIndex((o) => o.type === 'fruto')
      const second = pool.findIndex((o, i) => i !== first && o.type === 'fruto')
      return [first, second]
    },
    food: 56,
    health: 10,
    cures: false,
    joy: 0.22,
    life: 2200,
    look: 'Tigela colorida de frutas picadas do pomar',
  },
]

export function availableMeals(items) {
  const fresh = items.filter(edibleIngredient)
  return MEAL_RECIPES.filter((r) => r.check(fresh))
}

export function cookMeal(s, preferredId = null, nearStove = false) {
  const items = s.body.items
  const indexed = items.map((item, idx) => ({ item, idx })).filter(({ item }) => edibleIngredient(item))
  const pool = indexed.map((e) => e.item)
  const recipe =
    (preferredId && MEAL_RECIPES.find((r) => r.id === preferredId && r.check(pool))) ||
    MEAL_RECIPES.find((r) => r.check(pool))
  if (!recipe) return null
  const localPicks = recipe.pick(pool).filter((i) => i >= 0)
  if (localPicks.length < 2) return null
  const bagIndices = localPicks.map((li) => indexed[li].idx).sort((a, b) => b - a)
  const usedNames = bagIndices.map((i) => {
    const it = items[i]
    return it.type === 'fruto' ? fruit[it.species]?.name.toLowerCase() : it.traits?.form || it.type
  })
  for (const idx of bagIndices) items.splice(idx, 1)
  const stoveBonus = nearStove ? 1.2 : 1
  const meal = {
    id: ++s.serial,
    type: 'refeicao',
    born: s.t,
    mealId: recipe.id,
    mealName: recipe.name,
    food: Math.round(recipe.food * stoveBonus),
    health: Math.round(recipe.health * stoveBonus),
    cures: recipe.cures,
    life: recipe.life,
    ingredients: usedNames,
    traits: {
      form: recipe.name.toLowerCase(),
      material: 'alimento',
      grams: 340,
      strength: 18,
      portable: true,
      build: null,
    },
  }
  items.push(meal)
  return { meal, recipe, nearStove }
}

export function bagSummary(items) {
  const counts = {}
  for (const o of items) {
    const key =
      o.type === 'fruto'
        ? 'fruto_' + (fruit[o.species]?.name.toLowerCase() ?? 'pomar')
        : o.type === 'refeicao'
          ? 'refeicao_' + (o.mealId ?? 'prato')
          : o.type === 'pedra'
            ? 'pedra_' + (rocks[o.composition] ?? 'rocha')
            : o.type
    counts[key] = (counts[key] ?? 0) + 1
  }
  return counts
}

export function itemReach(o) {
  return radius(o) + 17
}
