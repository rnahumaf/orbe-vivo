import { resources } from './laboratory.js'
import { validLocation } from './checkpoints.js'

export const recipes = {
  tijolo: { nome: 'Tijolo de barro', uso: 'Para erguer paredes', custo: { barro: 1, cascalho: 1 } },
  mosaico: { nome: 'Mosaico', uso: 'Para decorar o caminho', custo: { barro: 1, quartzo: 1 } },
  marco: { nome: 'Marco de trilha', uso: 'Para sinalizar uma trilha', custo: { basalto: 1 } },
  estrela: { nome: 'Estrela de calcita', uso: 'Para marcar um lugar especial', custo: { calcita: 1, magnetita: 1 } },
  mureta: { nome: 'Mureta', uso: 'Tijolos unidos com barro', custo: { tijolo: 2, barro: 1 } },
}

function subtract(materiais, objetos, id, count) {
  for (const [part, quantity] of Object.entries(recipes[id].custo)) {
    const source = Object.hasOwn(recipes, part) ? objetos : materiais
    source[part] -= quantity * count
  }
}

function contents(materiais, objetos) {
  for (const group of [materiais, objetos]) {
    for (const key of Object.keys(group)) if (!group[key]) delete group[key]
  }
  const receitas = Object.fromEntries(Object.entries(recipes).map(([id, recipe]) => [id, recipe.custo]))
  const podeFabricar = Object.keys(receitas).filter(id =>
    Object.entries(receitas[id]).every(([part, n]) => (materiais[part] ?? objetos[part] ?? 0) >= n))
  return { materiais, objetos, receitas, podeFabricar }
}

export function inventory(lab, cuts, legacy) {
  const materiais = resources(lab, cuts, legacy)
  const objetos = { ...lab.made }
  for (const [id, count] of Object.entries(objetos)) subtract(materiais, objetos, id, count)
  for (const [id] of lab.placed ?? []) objetos[id]--
  return contents(materiais, objetos)
}

// O Orbe conhece o que acabou de usar e de fazer. Nenhum material
// encontrado desde a última consulta entra nesta memória.
export function afterBuilding({ materiais, objetos }, { modo, objeto }) {
  if (modo === 'instalar') objetos[objeto]--
  else {
    subtract(materiais, objetos, objeto, 1)
    objetos[objeto] = (objetos[objeto] ?? 0) + 1
  }
  return contents(materiais, objetos)
}

// A pinça alcança o chão à frente do chassi. A origem e o rumo vêm da
// mesma posição salva com a obra. O cliente não escolhe preço nem saldo.
export function workSite(landing, floor) {
  const [x, , z, heading] = landing
  return [x + 0.72 * Math.sin(heading), floor, z + 0.72 * Math.cos(heading), heading]
}

export function recordCraft(lab, order, { cuts, legacy, landing }) {
  if (!validLocation(landing) || !order || typeof order.objeto !== 'string' || !Object.hasOwn(recipes, order.objeto)) return
  const { modo, objeto, floor } = order
  const fields = modo === 'instalar' ? 'floor,modo,objeto' : 'modo,objeto'
  if (Object.keys(order).sort().join(',') !== fields) return
  const stock = inventory(lab, cuts, legacy)
  const version = lab.version + 1
  if (modo === 'fabricar' && stock.podeFabricar.includes(objeto)) {
    const made = { ...lab.made }
    made[objeto] = (made[objeto] ?? 0) + 1
    return { ...lab, version, made }
  }
  if (modo !== 'instalar' || !stock.objetos[objeto] || !Number.isFinite(floor) ||
      Math.abs(floor - landing[1]) > 0.35) return
  const [x, y, z, heading] = workSite(landing, floor)
  const placed = lab.placed ?? []
  if (x < -4 || x > 26 || z < -14 || z > 4 || Math.hypot(x, z) < 1.15 ||
      placed.some(([, u, v, w]) => Math.hypot(x - u, y - v, z - w) < 0.46)) return
  const point = [x, y, z, heading].map(value => Math.round(value * 1000) / 1000)
  return { ...lab, version, placed: [...placed, [objeto, ...point]] }
}
