export const entrance = { x: 9, z: -6 }
export const chamber = { x: 21.2, z: -6 }
export const shelf = 0.54
export const caveFloor = -1.7

export function boreStep(index) {
  const x = entrance.x + index * 0.4
  const grade = -0.38
  // Prolongar o plano inclinado até depois da interseção evita que um
  // golpe horizontal corte antecipadamente a parte alta da rampa.
  return { x, z: entrance.z, y: shelf + (x - entrance.x) * grade, grade, limit: caveFloor }
}
