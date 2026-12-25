export const TILE = 96,
  UNIT = 16,
  SIGHT = 66,
  EDGE = 14,
  BAG_LIMIT = 100
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
export const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
export const cell = (x, y) => Math.floor(x / 8) + ',' + Math.floor(y / 8)
export const tile = (x, y) => Math.floor(x / TILE) + ',' + Math.floor(y / TILE)
export const round = (n) => Math.round(n * 100) / 100
export const keyTime = (t) => Math.floor(t / 3600) % 24
export function stamp(seconds) {
  const two = (x) => String(Math.floor(x) % 60).padStart(2, '0')
  return String(keyTime(seconds)).padStart(2, '0') + ':' + two(seconds / 60) + ':' + two(seconds)
}
export function noise(x, y, seed = 0) {
  let n = Math.imul(x + seed, 374761393) + Math.imul(y - seed, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
export const stream = (x, seed) => 117 + 9 * Math.sin(x / 34 + (seed % 5)) + 4 * Math.cos(x / 13)
export const bridge = (x) => Math.abs(x - 226) < 11
export function ground(x, y, seed, level) {
  if (Math.abs(y - stream(x, seed)) < level + 3) {
    if (bridge(x)) return 'ponte'
    return Math.abs(y - stream(x, seed)) < level ? 'rio' : 'areia'
  }
  return 'grama'
}
export const label = {
  fruto: 'Fruto',
  arvore: 'Árvore',
  pedra: 'Pedra',
  broto: 'Broto',
  erva: 'Erva',
  arbusto: 'Arbusto florido',
  tronco: 'Tronco',
  farmacia: 'Farmácia',
  loja: 'Loja',
  casa: 'Casa',
  predio: 'Sobrado',
  banco: 'Banco',
  poste: 'Poste',
  fonte: 'Chafariz',
  remedio: 'Remédio',
  placa: 'Placa',
  muda: 'Muda',
  material: 'Material',
  abrigo: 'Abrigo',
  mureta: 'Mureta',
  parede: 'Parede',
  teto: 'Teto',
  cabana: 'Cabana',
  comodo: 'Cômodo',
  escada_obra: 'Escada',
  escada_interior: 'Escada',
  porta_saida: 'Porta de saída',
  mesa: 'Mesa',
  cadeira: 'Cadeira',
  armario: 'Armário',
  estante: 'Estante',
  cama: 'Cama',
  bau: 'Baú',
  fogao: 'Fogão',
  lareira: 'Lareira',
  sofa: 'Sofá',
  escrivaninha: 'Escrivaninha',
  vaso_planta: 'Planta em vaso',
  bancada: 'Bancada',
  luminaria: 'Luminária',
  escultura: 'Escultura',
  bloco_pedra: 'Bloco de pedra',
  tabua_madeira: 'Tábua de madeira',
  graveto: 'Graveto',
  fibra_vegetal: 'Fibra vegetal',
  argila: 'Argila',
  tijolo: 'Tijolo',
  ferro: 'Ferro',
  vidro: 'Vidro',
  tecido: 'Tecido',
  quartzo: 'Quartzo',
  farinha: 'Farinha',
  mel: 'Mel',
  grao: 'Grão',
  especiaria: 'Especiaria',
  refeicao: 'Refeição',
  livro: 'Livro',
  vela: 'Vela',
}
export const description = {
  fruto: 'Forma arredondada vermelha',
  arvore: 'Copa verde sobre um tronco',
  pedra: 'Volume cinzento',
  broto: 'Haste fina com duas folhas',
  erva: 'Folhas de aroma intenso com pequenas flores silvestres',
  arbusto: 'Arbusto ornamental com folhas densas e flores coloridas',
  tronco: 'Cilindro de madeira',
  farmacia: 'Construção com cruz e dispensador automático',
  loja: 'Comércio de esquina com cobertura listrada',
  casa: 'Construção residencial com telhado de barro',
  predio: 'Edifício urbano de vários pavimentos',
  banco: 'Assento de madeira e ferro na calçada',
  poste: 'Coluna metálica de iluminação urbana',
  fonte: 'Tanque circular de pedra com água',
  remedio: 'Frasco com bula',
  placa: 'Tábua com seta',
  muda: 'Folhas pequenas',
  material: 'Peça solta',
  abrigo: 'Cobertura baixa',
  mureta: 'Barreira baixa',
  parede: 'Parede vertical de alvenaria ou madeira',
  teto: 'Cobertura elevada sustentada por pilares',
  cabana: 'Cabana acolhedora de madeira com entrada',
  comodo: 'Cômodo fechado com paredes, teto e porta',
  escada_obra: 'Degraus firmes de madeira e pedra',
  escada_interior: 'Escada ligando pavimentos do edifício',
  porta_saida: 'Porta voltada para o exterior',
  mesa: 'Mesa de madeira apoiada em quatro pés',
  cadeira: 'Cadeira artesanal de madeira',
  armario: 'Armário alto de madeira com portas',
  estante: 'Estante vertical com prateleiras',
  cama: 'Cama macia com estrutura de madeira',
  bau: 'Baú de madeira com tampa articulada',
  fogao: 'Fogão de pedra e ferro aquecido',
  lareira: 'Lareira de pedra com brasa acesa e chaminé',
  sofa: 'Sofá estofado acolhedor de dois lugares',
  escrivaninha: 'Escrivaninha de escritório com luminária e livros',
  vaso_planta: 'Vaso cerâmico com folhagem tropical interna',
  bancada: 'Bancada de madeira e pedra',
  luminaria: 'Lanterna artesanal de luz quente',
  escultura: 'Escultura talhada em pedra e cristal',
  bloco_pedra: 'Bloco fundamental de pedra lavrada',
  tabua_madeira: 'Tábua plana de madeira',
  graveto: 'Feixe leve de gravetos',
  fibra_vegetal: 'Fibras vegetais trançadas',
  argila: 'Porção moldável de argila',
  tijolo: 'Tijolo sólido de barro cozido',
  ferro: 'Peça metálica resistente de ferro',
  vidro: 'Placa lisa de vidro translúcido',
  tecido: 'Manta dobrada de tecido',
  quartzo: 'Cristal claro de quartzo',
  farinha: 'Farinha fina para preparo de alimentos',
  mel: 'Pote aromático de mel dourado',
  grao: 'Grãos nutritivos selecionados',
  especiaria: 'Condimento aromático seco',
  refeicao: 'Refeição preparada e saborosa',
  livro: 'Livro encadernado',
  vela: 'Vela de cera',
}
export const fixed = (o) =>
  [
    'arvore',
    'loja',
    'farmacia',
    'casa',
    'predio',
    'cabana',
    'comodo',
    'banco',
    'poste',
    'fonte',
    'placa',
    'abrigo',
    'mureta',
    'parede',
    'teto',
    'escada_obra',
    'escada_interior',
    'porta_saida',
    'mesa',
    'cadeira',
    'armario',
    'estante',
    'cama',
    'bau',
    'fogao',
    'lareira',
    'sofa',
    'escrivaninha',
    'vaso_planta',
    'bancada',
    'luminaria',
    'escultura',
    'arbusto',
  ].includes(o.type)
export const solid = (o) =>
  (fixed(o) && !['teto', 'escada_interior', 'porta_saida', 'escada_obra', 'arbusto'].includes(o.type)) ||
  o.type === 'pedra' ||
  o.type === 'tronco'
export const enterableBuilding = (o) => {
  const t = typeof o === 'string' ? o : o?.type
  return ['casa', 'cabana', 'comodo', 'predio', 'loja', 'farmacia'].includes(t)
}
export const enterableFurniture = (o) => {
  const t = typeof o === 'string' ? o : o?.type
  return ['armario', 'bau', 'mesa', 'cama'].includes(t)
}
export const portable = (o) =>
  !fixed(o) && !(o.type === 'pedra' && o.size >= 8) && (o.traits?.portable ?? true)
export const builds = (o) =>
  portable(o)
    ? o.traits
      ? o.traits.build
      : {
          pedra: 'mureta',
          tronco: 'abrigo',
          bloco_pedra: 'parede',
          tabua_madeira: 'parede',
          tijolo: 'parede',
          argila: 'mureta',
          fibra_vegetal: 'abrigo',
          graveto: 'abrigo',
          ferro: 'parede',
          vidro: 'parede',
          tecido: 'abrigo',
          quartzo: 'mureta',
        }[o.type]
    : undefined
export const radius = (o) =>
  o.radius ??
  (['farmacia', 'loja', 'casa', 'predio'].includes(o.type)
    ? 17
    : o.type === 'cabana' || o.type === 'comodo'
      ? 14
      : o.type === 'fonte'
        ? 11
        : ['poste', 'luminaria', 'cadeira', 'vaso_planta'].includes(o.type)
          ? 3
          : o.type === 'arbusto'
            ? 4
            : ['banco', 'mesa', 'cama', 'bancada', 'estante', 'sofa', 'escrivaninha'].includes(o.type)
            ? 6
            : ['armario', 'bau', 'fogao', 'lareira', 'escultura', 'parede', 'teto', 'escada_obra'].includes(o.type)
              ? 5
              : o.type === 'pedra'
                ? (o.size ?? 6)
                : o.type === 'arvore'
                  ? ([4, 5, 6][o.stage] ?? 6)
                  : solid(o)
                    ? 6
                    : 3)
export function activeItems(world) {
  const inside = world.body?.inside
  if (inside && world.interiors?.[inside.buildingId]) {
    return world.interiors[inside.buildingId].floors[inside.floor]?.items ?? []
  }
  return world.items
}
export function blocked(world, p) {
  const inside = world.body?.inside
  if (inside && world.interiors?.[inside.buildingId]) {
    const floor = world.interiors[inside.buildingId].floors[inside.floor]
    if (!floor) return 'limite'
    const b = floor.bounds
    if (p.x < b.x0 + 3 || p.x > b.x1 - 3 || p.y < b.y0 + 3 || p.y > b.y1 - 3) return 'parede interna'
    const obstacle = floor.items.find(
      (o) => solid(o) && o.id !== inside.furnitureId && dist(o, p) < radius(o) + 3.5,
    )
    return obstacle ? 'contato com mobília ou parede' : null
  }
  if (!world.tiles[tile(p.x, p.y)]) return 'limite'
  if (ground(p.x, p.y, world.seed, world.level) === 'rio') return 'água profunda'
  const obstacle = world.items.find((o) => solid(o) && dist(o, p) < radius(o) + 5)
  return obstacle ? 'contato com superfície firme' : null
}
export function visible(w, p, x, y) {
  const inside = w.body?.inside
  if (inside && w.interiors?.[inside.buildingId]) {
    const floor = w.interiors[inside.buildingId].floors[inside.floor]
    if (!floor) return false
    const b = floor.bounds
    return x >= b.x0 - 2 && x <= b.x1 + 2 && y >= b.y0 - 2 && y <= b.y1 + 2 && Math.hypot(x - p.x, y - p.y) <= SIGHT
  }
  if (Math.hypot(x - p.x, y - p.y) > SIGHT || !w.tiles[tile(x, y)]) return false
  const dx = x - p.x,
    dy = y - p.y,
    dd = dx * dx + dy * dy
  if (dd < 100) return true
  return !(w.occluders ?? w.items).some((o) => {
    if (!solid(o)) return false
    const k = ((o.x - p.x) * dx + (o.y - p.y) * dy) / dd
    return (
      k > 0 &&
      k < 1 &&
      (1 - k) * (1 - k) * dd > radius(o) ** 2 &&
      (p.x + dx * k - o.x) ** 2 + (p.y + dy * k - o.y) ** 2 < radius(o) ** 2
    )
  })
}
export const position = (p) => ({ x: round(p.x), y: round(p.y) })
