import { label } from '../public/land.js'
import { receitas } from '../public/receitas.js'

export { receitas }
const componentes = {
  sucata: ['chapa', 'fio'],
  carcaca: ['chapa', 'circuito', 'peca', 'fio'],
  residuo: ['substrato'],
  painel_solar: ['chapa', 'circuito'],
  turbina_eolica: ['chapa', 'fio', 'peca'],
  condensador: ['chapa', 'fio', 'platina'],
  estufa: ['circuito', 'chapa'],
  conteiner: ['chapa', 'chapa', 'peca'],
}
export const desmontavel = (o) => Object.hasOwn(componentes, o.type) && !o.estoque?.length
export function rendimento(o) {
  return desmontavel(o) ? componentes[o.type] : []
}
export function selecionarInsumos(itens, obra) {
  const receita = receitas[obra]
  if (!receita?.insumos) return null
  const indices = []
  for (const tipo of receita.insumos) {
    const i = itens.findIndex((o, i) => o.type === tipo && !indices.includes(i))
    if (i < 0) return null
    indices.push(i)
  }
  return indices
}
export function disponiveis(itens, dentro = false) {
  return Object.keys(receitas).filter((tipo) =>
    (!dentro || receitas[tipo].portatil) && selecionarInsumos(itens, tipo))
}
export function aprender(s, emit) {
  const novas = disponiveis(s.body.items).filter((tipo) => !s.recipes.includes(tipo))
  if (!novas.length) return
  s.recipes.push(...novas)
  emit('receita_aprendida', {
    receitas: novas,
    texto: 'Aprendi a montar: ' + novas.map((tipo) => label[tipo].toLowerCase()).join(', ') + '.',
  })
}
export function resumoCarga(itens) {
  const resumo = {}
  for (const o of itens) resumo[o.type] = (resumo[o.type] ?? 0) + 1
  return resumo
}
