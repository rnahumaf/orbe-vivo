// Metros no referencial da região. O mesmo contrato serve ao Worker, à
// ferramenta do orbe e à reconstituição do mundo, sem carregar o Three.js.
export const workLimit = 256
export const cutFields = ['x1', 'z1', 'x2', 'z2', 'fundo1', 'fundo2', 'largura']
export const cm = value => Math.round(value * 100) / 100

export function offset(cut, x, z) {
  const dx = cut.x2 - cut.x1, dz = cut.z2 - cut.z1
  const t = Math.min(1, Math.max(0, ((x - cut.x1) * dx + (z - cut.z1) * dz) / (dx * dx + dz * dz)))
  return { t, distance: Math.hypot(x - cut.x1 - t * dx, z - cut.z1 - t * dz) }
}

export function earthwork(input) {
  if (!input || !['canal', 'tunel'].includes(input.modo) ||
      !cutFields.every(field => Number.isFinite(input[field]))) return null
  const cut = { modo: input.modo }
  for (const field of cutFields) cut[field] = cm(input[field])
  const { x1, z1, x2, z2, fundo1, fundo2, largura } = cut
  const length = Math.hypot(x2 - x1, z2 - z1)
  const margin = largura / 2 + 0.45
  if (length < 0.35 || length > 6.5 || largura < 0.8 || largura > 2.4 ||
      (cut.modo === 'tunel' && largura < 1.6) ||
      Math.abs(fundo1 - fundo2) > 0.4 * length + 1e-6 ||
      Math.min(fundo1, fundo2) < -3.8 || Math.max(fundo1, fundo2) > 6.5 ||
      Math.min(x1, x2) < -4 + margin || Math.max(x1, x2) > 26 - margin ||
      Math.min(z1, z2) < -14 + margin || Math.max(z1, z2) > 4 - margin ||
      offset(cut, 0, 0).distance < margin + 1.2) return null
  return cut
}

export function packCut(cut) {
  return [cut.modo === 'tunel' ? 1 : 0, ...cutFields.map(k => Math.round(cut[k] * 100))]
}

export function unpackCut(values) {
  if (!Array.isArray(values) || ![0, 1].includes(values[0])) return null
  const cut = { modo: values[0] ? 'tunel' : 'canal' }
  cutFields.forEach((field, i) => { cut[field] = values[i + 1] / 100 })
  return earthwork(cut)
}
