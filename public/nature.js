import { description, gerador, noise, vivo } from './land.js'

export const especies = { grama: 'capim-de-sal', planta: 'suculenta de roseta' }
export const ruinas = ['Silo rompido', 'Pórtico industrial', 'Antena caída', 'Estação de bombeamento']
export const PROTECAO_SEGUNDOS = 180
export const UMIDADE_PLANTIO = 0.24
export const UMIDADE_PROPAGACAO = 0.3
export const VIGOR_MATRIZ = 70
export const RAIO_ESTUFA = 22
export const RAIO_PROPAGACAO = 18
export const hidratada = (agua) => agua >= 0.21 && agua <= 0.9
export const metaCrescimento = (o) => o.type === 'broto' ? 90 : 150
export const protecaoRestante = (o, t) => o.protegido ? Math.max(0, o.extraidoEm + PROTECAO_SEGUNDOS - t) : 0

export function faseVegetal(o, agua) {
  if (!hidratada(agua)) {
    if (o.silvestre) return 'Em dormência'
    return agua > 0.9 ? 'Solo encharcado' : 'Falta água'
  }
  const progresso = Math.min(100, Math.floor(100 * o.crescimento / metaCrescimento(o)))
  return (o.type === 'broto' ? 'Maturação' : 'Proliferação') + `: ${progresso}%`
}

// As variações dependem da posição. A ordem de exploração não altera os achados.
export function caracterizar(s, o, silvestre = false) {
  const n = noise(o.x, o.y, s.seed + 827)
  if (o.type === 'ruina') o.variante = Math.floor(n * ruinas.length)
  if (o.type === 'monte') {
    o.camadas = 3 + Math.floor(n * 5)
    o.radius = 13 + o.camadas * 1.6
  }
  if (o.type === 'conteiner') o.estoque = []
  if (o.type === 'pilha') o.carga = 24 + Math.floor(n * 22)
  if (gerador(o)) o.carga = 0
  if (o.type === 'condensador') o.agua = 0
  if (vivo(o)) {
    o.especie = o.type === 'broto' ? (n < 0.5 ? 'grama' : 'planta') : o.type
    o.vigor = 100
    o.crescimento = 0
    o.silvestre = silvestre
  }
  return o
}
export function appearance(o) {
  if (o.type === 'ruina') return ruinas[o.variante] ?? description.ruina
  if (o.type === 'monte') return `Morro de detritos · ${o.camadas} camadas`
  if (vivo(o)) return `${description[o.type]} · ${especies[o.especie]}`
  return o.perfil?.forma ?? description[o.type]
}
