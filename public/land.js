export const TILE = 96,
  UNIT = 16,
  SIGHT = 66,
  EDGE = 14,
  BAG_LIMIT = 100,
  BAG_MAX_KG = 12,
  BAG_MAX_VOLUME = 32,
  HAND_MAX_ITEMS = 2,
  HAND_MAX_KG = 2.5,
  LIMITE_DEPOSITO = 24,
  PESO_DEPOSITO = 40

export const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
export const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
export const cell = (x, y) => Math.floor(x / 8) + ',' + Math.floor(y / 8)
export const tile = (x, y) => Math.floor(x / TILE) + ',' + Math.floor(y / TILE)
export const round = (n) => Math.round(n * 100) / 100
export const position = (p) => ({ x: round(p.x), y: round(p.y) })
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

// Unidades da carga: kg e L. O mesmo catálogo atende ao motor, à percepção e aos dois mapas.
const solto = (nome, descricao, kg, litros, raio = 2.5) => ({ nome, descricao, kg, litros, raio })
const fixo = (nome, descricao, raio, bloqueia = true) => ({ nome, descricao, raio, fixo: true, bloqueia })
export const catalogo = {
  ruina: fixo('Ruína', 'Estrutura industrial em colapso, com vergalhões expostos', 17),
  monte: fixo('Morro de detritos', 'Camadas de lixo prensado e metal solto', 20, false),
  conteiner: fixo('Contêiner', 'Compartimento de carga com porta estanque', 14),
  carcaca: fixo('Carcaça', 'Máquina abandonada com cabos à mostra', 7),
  painel_solar: fixo('Painel solar', 'Células fotovoltaicas com acumulador', 7),
  turbina_eolica: fixo('Turbina eólica', 'Rotor de três pás com acumulador', 5),
  condensador: fixo('Condensador', 'Malha para captar orvalho e água de tempestades', 5),
  estufa: fixo('Estufa', 'Cúpula de proteção para o cultivo ao redor', 5),
  sucata: solto('Sucata', 'Detrito metálico com componentes reaproveitáveis', 1.4, 4.4, 3.5),
  chapa: solto('Chapa', 'Lâmina de metal dobrada', 0.72, 1.5),
  circuito: solto('Circuito', 'Placa com trilhas condutoras', 0.16, 0.24),
  fio: solto('Fio', 'Bobina de cobre isolado', 0.25, 0.46),
  peca: solto('Peça de reposição', 'Conjunto de vedação e engrenagens', 0.64, 0.8),
  pilha: solto('Pilha', 'Célula de energia com terminais expostos', 0.38, 0.34),
  agua: solto('Água', 'Ampola de água recuperada para uma rega', 0.52, 0.55),
  substrato: solto('Substrato', 'Dose de nutrientes para solo estéril', 0.36, 0.5),
  capsula: solto('Cápsula de transporte', 'Invólucro úmido para proteger raízes', 0.19, 0.3),
  residuo: solto('Resíduo vegetal', 'Fibras secas sem sinal de vida', 0.06, 0.15),
  broto: solto('Broto', 'Haste frágil com duas folhas novas', 0.08, 0.18),
  grama: fixo('Grama', 'Tufo de folhas finas entre as fissuras', 3, false),
  planta: fixo('Planta', 'Roseta de folhas espessas', 4, false),
  mala: fixo('Mala do Orbe', 'Módulo de carga removível', 4, false),
}
export const label = Object.fromEntries(Object.entries(catalogo).map(([tipo, o]) => [tipo, o.nome]))
export const description = Object.fromEntries(Object.entries(catalogo).map(([tipo, o]) => [tipo, o.descricao]))
export const ofertas = [
  'sucata', 'monte', 'carcaca', 'pilha', 'peca', 'conteiner', 'agua', 'substrato', 'grama', 'planta', 'broto',
]
export const vivo = (o) => ['broto', 'grama', 'planta'].includes(o?.type)
export const gerador = (o) => ['painel_solar', 'turbina_eolica'].includes(o?.type)
export const solid = (o) => Boolean(catalogo[o.type]?.bloqueia)
export const fixed = (o) => catalogo[o.type]?.fixo || (o.type === 'broto' && !o.extraido)
export const portable = (o) => Boolean(catalogo[o?.type] && !fixed(o))
export const radius = (o) => o.radius ?? catalogo[o.type]?.raio ?? 3
export const aoAlcance = (p, o) => dist(p, o) <= radius(o) + 17
export const itemWeightKg = (o) => (catalogo[o?.type]?.kg ?? 0) + (o?.protegido ? catalogo.capsula.kg : 0)
export const itemVolumeL = (o) => (catalogo[o?.type]?.litros ?? 0) + (o?.protegido ? catalogo.capsula.litros : 0)

export function bagLoad(items = [], comMala = true) {
  const weightKg = round(items.reduce((total, o) => total + itemWeightKg(o), 0))
  const volumeL = round(items.reduce((total, o) => total + itemVolumeL(o), 0))
  const peso = weightKg / BAG_MAX_KG
  const volume = volumeL / BAG_MAX_VOLUME
  return {
    count: items.length,
    weightKg,
    maxKg: comMala ? BAG_MAX_KG : HAND_MAX_KG,
    volumeL,
    maxVol: comMala ? BAG_MAX_VOLUME : 6,
    weightRatio: round(peso),
    volumeRatio: round(volume),
    fillRatio: clamp(Math.max(peso, volume, items.length / BAG_LIMIT), 0, 1),
    energyMult: round(1 + 1.55 * peso),
    speedMult: round(clamp(1 - 0.34 * peso, 0.58, 1)),
  }
}
export function canCarryMore(items, objeto, comMala = true) {
  if (!portable(objeto)) return { ok: false, reason: 'O objeto está fixo.' }
  const carga = bagLoad([...items, objeto], comMala)
  const limite = comMala ? BAG_LIMIT : HAND_MAX_ITEMS
  const reason = carga.count > limite
    ? `Limite de ${limite} objetos ${comMala ? 'na mala' : 'nas pinças'}.`
    : carga.weightKg > carga.maxKg
      ? `Peso acima de ${carga.maxKg.toLocaleString('pt-BR')} kg.`
      : carga.volumeL > carga.maxVol ? `Volume acima de ${carga.maxVol} L.` : ''
  return { ok: !reason, reason }
}

// A malha e o deslocamento usam a mesma altura. Cada escavação rebaixa o topo.
export const alturaMonte = (o, distancia) =>
  (o.camadas ?? 4) * 2.7 * Math.max(0, 1 - (distancia / radius(o)) ** 1.65)
export function relevo(itens, p) {
  let altura = 0
  for (const o of itens)
    if (o.type === 'monte' && Math.abs(o.x - p.x) <= radius(o))
      altura = Math.max(altura, alturaMonte(o, dist(o, p)))
  return altura
}
export function activeItems(s) {
  const abrigo = s.body?.inside
  return abrigo ? s.items.filter((o) => o.id === abrigo.id) : s.items
}
export function blocked(s, p) {
  if (!s.tiles[tile(p.x, p.y)]) return 'limite'
  return s.items.some((o) => solid(o) && dist(o, p) < radius(o) + 5) ? 'contato com superfície firme' : null
}
export const alcanceVisual = (s) => s.weather === 'Tempestade de areia' ? 34 : SIGHT
export function visible(s, p, x, y) {
  if (p.desligado || p.end) return false
  if (p.inside) return p.x === x && p.y === y
  const dx = x - p.x, dy = y - p.y, dd = dx * dx + dy * dy
  if (dd > alcanceVisual(s) ** 2 || !s.tiles[tile(x, y)]) return false
  if (dd < 100) return true
  return !(s.occluders ?? s.items).some((o) => {
    if (!solid(o)) return false
    const k = ((o.x - p.x) * dx + (o.y - p.y) * dy) / dd
    const r2 = radius(o) ** 2
    return k > 0 && k < 1 && (1 - k) ** 2 * dd > r2 &&
      (p.x + dx * k - o.x) ** 2 + (p.y + dy * k - o.y) ** 2 < r2
  })
}
