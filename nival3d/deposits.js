import { sampler } from './mineralogy.js'

// A ordem de descoberta não muda os identificadores do caderno. Este
// catálogo também permite validar as coletas sem carregar Three.js no Worker.
export const cutCount = 21
// Primeira ligação transitável à gruta e primeira exposição de cada
// inclusão, conferidas contra o volume real em nival-agent.test.js.
export const chamberOpens = 15
const exposures = { b1: 1, b2: 6, b3: 9, b4: 10, b5: 13, b6: 16 }
export function requiredCuts(site) {
  return site.bank ? 0 : site.index == null ? chamberOpens : exposures[site.id]
}
export const deposits = [
  { id: 'a1', kind: 'quartz', diameter: 0.31, x: 5.25, z: -6.85, bank: true, attached: true },
  { id: 'a2', kind: 'calcite', diameter: 0.04, x: 4.38, z: -6.49, bank: true, attached: false },
  { id: 'a3', kind: 'magnetite', diameter: 0.035, x: 4.41, z: -6.14, bank: true, attached: false },
  // Posições em metros, enterradas no estado inicial. Um corte parcial
  // não revela automaticamente a galeria ou as peças do próximo trecho.
  { id: 'b1', kind: 'magnetite', diameter: 0.032, index: 2, side: -0.64 },
  { id: 'b2', kind: 'quartz', diameter: 0.055, index: 6, side: 0.64 },
  { id: 'b3', kind: 'calcite', diameter: 0.21, index: 9, side: 1.08, rise: 0.54, attached: true },
  { id: 'b4', kind: 'magnetite', diameter: 0.092, index: 11, side: 0.66 },
  { id: 'b5', kind: 'calcite', diameter: 0.048, index: 14, side: -0.61 },
  { id: 'b6', kind: 'quartz', diameter: 0.178, index: 15, side: -1.1, rise: 0.62, attached: true },
  // Os cristais ficam na paisagem. Os grãos próximos pertencem ao solo.
  { id: 'c1', kind: 'quartz', diameter: 0.27, x: 16.85, z: -3.78, level: -1.7, attached: true },
  { id: 'c2', kind: 'calcite', diameter: 0.19, x: 18.86, z: -8.85, level: -1.7, attached: true },
  { id: 'c3', kind: 'calcite', diameter: 0.142, x: 22.04, z: -5.91, level: -1.55, attached: true },
  { id: 'c4', kind: 'quartz', diameter: 0.34, x: 22.43, z: -5.48, level: -1.55, attached: true },
  { id: 'c5', kind: 'magnetite', diameter: 0.15, x: 21.93, z: -7.8, level: -1.55, attached: true },
  { id: 'c6', kind: 'calcite', diameter: 0.22, x: 17.15, z: -8.08, level: -1.7, attached: true },
  { id: 'c7', kind: 'quartz', diameter: 0.068, x: 21.86, z: -5.7, level: -1.55 },
  { id: 'c8', kind: 'calcite', diameter: 0.17, x: 21.72, z: -6.39, level: -1.55 },
]

export function liftStatus(object, load = 0) {
  const { shape, attached } = object
  if (attached) return 'fixed'
  if (shape.diameter > sampler.aperture) return 'oversize'
  if (shape.mass + load > sampler.capacity) return 'heavy'
  return 'loose'
}
