// Valores de referência e simplificações em docs/nival-geologia.md.
// Massa específica em kg/m³, bandas Raman aproximadas em cm⁻¹.
export const species = {
  quartz: {
    name: 'quartzo',
    formula: 'SiO₂',
    density: 2650,
    hardness: 7,
    habit: 'prisma de seis faces com ponta',
    tint: 0xe1deda,
    raman: [206, 464],
    magnetic: false,
  },
  calcite: {
    name: 'calcita',
    formula: 'CaCO₃',
    density: 2710,
    hardness: 3,
    habit: 'romboedro de clivagem',
    tint: 0xe3d7bc,
    raman: [282, 1085],
    magnetic: false,
  },
  magnetite: {
    name: 'magnetita',
    formula: 'Fe₃O₄',
    density: 5175,
    hardness: [5.5, 6.5],
    habit: 'octaedro',
    tint: 0x3d3c40,
    raman: [306, 538, 668],
    magnetic: true,
  },
}

// Abertura, carga útil e alcance são especificações do orbe, em m e kg.
export const sampler = { aperture: 0.075, capacity: 0.48, reach: 1.05 }

function prism() {
  const vertices = [],
    faces = []
  for (const y of [-1, 0.54]) {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      vertices.push([0.37 * Math.cos(a), y, 0.37 * Math.sin(a)])
    }
  }
  vertices.push([0, 1, 0])
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6
    faces.push([i, j, j + 6, i + 6], [6 + i, 6 + j, 12])
  }
  faces.push([0, 1, 2, 3, 4, 5])
  return { vertices, faces }
}

function rhomb() {
  // Normais às três famílias de planos de clivagem a 75°.
  // O cosseno entre as arestas da célula recíproca é -c/(1+c).
  const c = Math.cos((75 * Math.PI) / 180),
    u = -c / (1 + c)
  const v = Math.sqrt(1 - u * u),
    w = (u - u * u) / v,
    t = Math.sqrt(1 - u * u - w * w)
  const vertices = []
  for (let i = 0; i < 8; i++) {
    const a = (i & 1) - 0.5,
      b = ((i >> 1) & 1) - 0.5,
      d = (i >> 2) - 0.5
    vertices.push([a + u * (b + d), v * b + w * d, t * d])
  }
  return {
    vertices,
    faces: [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 3, 7, 5],
    ],
  }
}

function octahedron() {
  const vertices = [
    [1, 0, 0],
    [0, 0, 1],
    [-1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
    [0, -1, 0],
  ]
  const faces = []
  for (let i = 0; i < 4; i++) {
    faces.push([4, i, (i + 1) % 4], [5, i, (i + 1) % 4])
  }
  return { vertices, faces }
}

const forms = { quartz: prism(), calcite: rhomb(), magnetite: octahedron() }

// A mesma superfície que delimita a amostra determina sua massa.
// Cada face fecha uma pirâmide até a origem interior do sólido convexo.
export function specimen(kind, diameter) {
  if (!Object.hasOwn(forms, kind) || !Number.isFinite(diameter) || diameter <= 0)
    throw new RangeError('Amostra inválida.')
  const { vertices, faces } = forms[kind]
  let span = 0
  for (const [x, y, z] of vertices)
    for (const [a, b, c] of vertices) span = Math.max(span, Math.hypot(x - a, y - b, z - c))
  const points = vertices.map(p => p.map(v => (v * diameter) / span))
  const indices = []
  let volume = 0
  for (const face of faces) {
    const a = points[face[0]]
    for (let k = 1; k < face.length - 1; k++) {
      const b = points[face[k]],
        c = points[face[k + 1]]
      const det =
        a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])
      volume += Math.abs(det) / 6
      indices.push(face[0], face[det > 0 ? k : k + 1], face[det > 0 ? k + 1 : k])
    }
  }
  const heights = points.map(p => p[1])
  return {
    kind,
    diameter,
    points,
    indices,
    volume,
    mass: volume * species[kind].density,
    bottom: Math.min(...heights),
    top: Math.max(...heights),
  }
}

// A cor da câmera não entra na identificação. O instrumento compara mais de
// uma banda, dentro da biblioteca limitada que o orbe leva consigo.
export function matchSpectrum(peaks) {
  const matches = Object.entries(species).filter(([, mineral]) =>
    mineral.raman.every(line => peaks.some(peak => Math.abs(line - peak) <= 3)),
  )
  return matches.length === 1 ? matches[0][0] : null
}

// CaCO₃(s) ⇌ Ca²⁺ + CO₃²⁻. Referência do PHREEQC a 25 °C e 1 atm.
// As entradas são atividades dos íons livres, não concentrações totais.
// O sinal indica tendência termodinâmica, sem supor velocidade de reação.
export function calciteSaturation(water) {
  if (water?.temperatureC !== 25 || water.pressureAtm !== 1) return null
  const { calciumActivity, carbonateActivity } = water
  if (![calciumActivity, carbonateActivity].every(a => Number.isFinite(a) && a > 0)) return null
  const index = Math.log10(calciumActivity) + Math.log10(carbonateActivity) + 8.48
  return { index, state: Math.abs(index) < 1e-8 ? 'equilibrium' : index > 0 ? 'supersaturated' : 'undersaturated' }
}
