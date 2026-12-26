import { fold, local, SIDE } from './planet.js'

export const TILE = 96,
  UNIT = 16,
  SIGHT = 66,
  BAG_LIMIT = 100,
  BAG_MAX_KG = 12,
  BAG_MAX_VOLUME = 32,
  HAND_MAX_ITEMS = 2,
  HAND_MAX_KG = 2.5,
  LIMITE_DEPOSITO = 24,
  PESO_DEPOSITO = 40

export const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
export function dist(p, q) {
  if (Math.abs(p.x - q.x) > SIDE) q = local(p, q)
  return Math.hypot(p.x - q.x, p.y - q.y)
}
function grid(x, y, size) {
  const i = Math.floor(x / size), j = Math.floor(y / size)
  if (Math.abs(x) < SIDE / 2 && Math.abs(y) < SIDE / 2) return i + ',' + j
  const q = fold((i + 0.5) * size, (j + 0.5) * size)
  return Math.floor(q.x / size) + ',' + Math.floor(q.y / size)
}
export const cell = (x, y) => grid(x, y, 8)
export const tile = (x, y) => grid(x, y, TILE)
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
  maquina: fixo('Junta exposta', 'Componente industrial sem identificação', 5),
  ruina: fixo('Ruína', 'Estrutura industrial em colapso, com vergalhões expostos', 17),
  monte: fixo('Pilha de detritos', 'Camadas de lixo prensado e metal solto', 20, false),
  conteiner: fixo('Contêiner', 'Contêiner de 20 pés com porta estanque', 52.3),
  carcaca: fixo('Carcaça', 'Máquina abandonada com cabos à mostra', 7),
  painel_solar: fixo('Painel solar', 'Células fotovoltaicas com acumulador', 7),
  turbina_eolica: fixo('Turbina eólica', 'Rotor de três pás com acumulador', 5),
  condensador: fixo('Condensador', 'Malha para captar orvalho e água de tempestades', 5),
  estufa: fixo('Estufa', 'Cúpula de proteção para o cultivo ao redor', 5),
  sucata: solto('Sucata', 'Detrito metálico com componentes reaproveitáveis', 1.4, 4.4, 3.5),
  chapa: solto('Chapa', 'Lâmina de metal dobrada', 0.72, 1.5),
  controlador: solto('Controlador', 'Circuito lógico com conversor de tensão e rádio', 0.18, 0.22),
  explorador: solto('Minirrobô', 'Explorador programável com câmera, rádio e sensor de solo', 0.93, 1.84, 2.1),
  platina: solto('Platina', 'Grânulos de platina para eletrodos resistentes à corrosão', 0.12, 0.01, 1.6),
  amostra: solto('Amostra mineral', 'Testemunho mineral para a bancada da base', 0.48, 0.3, 1.8),
  microssonda: solto('Microssonda', 'Ponta mineral para ensaios de contato', 0.48, 0.3, 1.8),
  circuito: solto('Circuito', 'Placa com trilhas condutoras', 0.16, 0.24),
  fio: solto('Fio', 'Bobina de cobre isolado', 0.25, 0.46),
  peca: solto('Peça de reposição', 'Conjunto de vedação e engrenagens', 0.64, 0.8),
  pilha: solto('Bateria', 'Fonte para circuitos auxiliares', 0.38, 0.34),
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
export const vivo = (o) => ['broto', 'grama', 'planta'].includes(o?.type)
export const gerador = (o) => ['painel_solar', 'turbina_eolica'].includes(o?.type)
export const solid = (o) => Boolean(catalogo[o.type]?.bloqueia)
export const fixed = (o) => catalogo[o.type]?.fixo || (o.type === 'broto' && !o.extraido)
export const portable = (o) => Boolean(catalogo[o?.type] && !fixed(o))
export const radius = (o) => o.radius ?? catalogo[o.type]?.raio ?? 3
export const medidasConteiner = { giro: -0.18, piso: 1.6, lateral: 19.52, frente: 48.48, altura: 41.44 }
export function door(o, extra = 0) {
  const { giro, frente } = medidasConteiner
  return { x: o.x + Math.cos(giro) * (frente + extra), y: o.y + Math.sin(giro) * (frente + extra) }
}
export function boxPoint(p, o) {
  const a = medidasConteiner.giro
  return { x: Math.cos(a) * (p.x - o.x) + Math.sin(a) * (p.y - o.y),
    y: Math.cos(a) * (p.y - o.y) - Math.sin(a) * (p.x - o.x) }
}
export function clearance(p, o) {
  if (o.type !== 'conteiner') return dist(p, o) - radius(o)
  const { x, y } = boxPoint(p, o)
  return Math.hypot(Math.max(0, Math.abs(x) - medidasConteiner.frente),
    Math.max(0, Math.abs(y) - medidasConteiner.lateral))
}
export const aoAlcance = (p, o) => o.type === 'conteiner'
  ? p.inside?.id === o.id || dist(p, door(o)) <= 17 : dist(p, o) <= radius(o) + 17
export const buried = (o) => (o.sand ?? 0) >= 1
export const hands = (p) => p.bagWorn ? p.items.filter((o) => o.pinca) : p.items
export const itemWeightKg = (o) => (o?.kg ?? catalogo[o?.type]?.kg ?? 0) + (o?.protegido ? catalogo.capsula.kg : 0)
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

// O volume de uma pilha é o das peças e dos vazios entre elas.
export const alturaMonte = (o, distancia) => (o.height ?? Math.sqrt(o.camadas ?? 4)) *
  Math.max(0, 1 - (distancia / radius(o)) ** 1.65)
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
  if (s.others?.some((o) => !o.inside && dist(o, p) < 10)) return 'contato com outro orbe'
  return s.items.some((o) => solid(o) && clearance(p, o) < 5) ? 'contato com superfície firme' : null
}
export const alcanceVisual = (s, p = s.body) =>
  (s.weather === 'Tempestade de areia' ? 34 : SIGHT) * (1 - 0.74 * (p?.dust ?? 0))
export function visible(s, p, x, y) {
  if (p.desligado || p.end) return false
  if (p.inside) return p.x === x && p.y === y
  if (Math.abs(p.x - x) > SIDE) ({ x, y } = local(p, { x, y }))
  const dx = x - p.x, dy = y - p.y, dd = dx * dx + dy * dy
  if (dd > alcanceVisual(s, p) ** 2 || !s.tiles[tile(x, y)]) return false
  if (dd < 100) return true
  return !(s.occluders ?? s.items).some((o) => {
    if (!solid(o)) return false
    if (o.type === 'conteiner') {
      const a = boxPoint(p, o), b = boxPoint({ x, y }, o)
      if (clearance(p, o) === 0 || clearance({ x, y }, o) === 0) return false
      let start = 0, end = 1
      for (const [axis, r] of [['x', medidasConteiner.frente], ['y', medidasConteiner.lateral]]) {
        const dv = b[axis] - a[axis]
        if (!dv) {
          if (Math.abs(a[axis]) > r) return false
          continue
        }
        const d0 = (-r - a[axis]) / dv, d1 = (r - a[axis]) / dv
        start = Math.max(start, Math.min(d0, d1))
        end = Math.min(end, Math.max(d0, d1))
      }
      return end > start
    }
    const r2 = radius(o) ** 2
    if (Math.abs(p.x - o.x) > SIDE) o = local(p, o)
    const k = ((o.x - p.x) * dx + (o.y - p.y) * dy) / dd
    return k > 0 && k < 1 && (1 - k) ** 2 * dd > r2 &&
      (p.x + dx * k - o.x) ** 2 + (p.y + dy * k - o.y) ** 2 < r2
  })
}
