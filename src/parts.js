import { catalogo } from '../public/land.js'
import { draw } from './resources.js'

// Famílias de reaproveitamento compartilhadas, peças distintas na oficina.
const parts = {
  sucata: ['Rotor', 'Mancal', 'Biela', 'Eixo estriado', 'Cubo de roda', 'Suporte angular', 'Tampa de motor', 'Anel de freio'],
  chapa: ['Grade perfurada', 'Alumínio corrugado', 'Tampa de caixa', 'Dissipador', 'Perfil em U', 'Flange', 'Trilho', 'Grelha'],
  fio: ['Chicote', 'Cabo coaxial', 'Par trançado', 'Bobina', 'Cabo chato', 'Ponte flexível', 'Cabo blindado', 'Fio esmaltado'],
  circuito: ['Placa de rádio', 'Módulo de câmera', 'Sensor de pressão', 'Placa de memória', 'Ponte H', 'Oscilador', 'Inversor', 'Receptor'],
  peca: ['Redutor', 'Engrenagem', 'Válvula', 'Retentor', 'Rolamento', 'Correia', 'Pinhão', 'Junta cardã'],
  substrato: ['Argila expandida', 'Fibras minerais', 'Húmus seco', 'Turfa', 'Vermiculita', 'Perlita', 'Carvão', 'Composto'],
  pilha: ['Célula AA', 'Bloco PP3', 'Célula 18650', 'Bateria de rádio', 'Célula botão', 'Pacote de drone', 'Acumulador selado', 'Célula C'],
}
const batteries = [
  [1.5, 2.4, 0.024], [9, 4.5, 0.046], [3.7, 9.6, 0.048], [7.2, 11, 0.22],
  [3, 0.6, 0.003], [11.1, 15, 0.18], [12, 22, 0.84], [1.2, 4, 0.064],
]
export const families = Object.keys(parts)

// Uma permutação de 56 posições por distrito de 3 × 3 regiões. Até seis
// itens por região, sem reposição dentro do distrito.
export function partAt(s, tx, ty, i) {
  const x = Math.floor(tx / 3), y = Math.floor(ty / 3)
  const start = Math.floor(draw(s, 'lote', x, y) * 56)
  const offset = 6 * (3 * (ty - y * 3) + tx - x * 3) + i
  const k = (start + offset * 17) % 56
  return { type: families[k % 7], variant: Math.floor(k / 7) }
}
export function identify(s, o, variant) {
  const names = parts[o.type]
  if (!names) return o
  const x = o.x ?? o.id, y = o.y ?? -1
  const i = variant ?? Math.floor(draw(s, 'peca', x, y, o.id) * names.length)
  o.variant = i
  o.name = names[i]
  o.finish = Math.floor(draw(s, 'acabamento', x, y) * 10)
  o.scale = 0.72 + draw(s, 'escala', x, y) * 0.37
  o.kg = Math.round(catalogo[o.type].kg * o.scale ** 2 * 1000) / 1000
  if (o.type === 'pilha') {
    const [volts, wh, kg] = batteries[i]
    Object.assign(o, { volts, wh, kg })
    o.carga = 12 + Math.floor(draw(s, 'carga', x, y) * 77)
    o.name += ' · ' + volts.toLocaleString('pt-BR') + ' V'
  }
  return o
}
