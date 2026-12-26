import { tile, TILE } from '../public/land.js'

// Só na retomada, depois que connectRegions reuniu as chaves dos dois
// formatos de arquivo. O mapa fica congelado mesmo após novas expansões.
export function migrateGeology(s) {
  if (s.exoplanet !== 1 || s.geologyVersion != null || !/^[a-f0-9]{64}$/.test(s.worldKey)) return
  const rows = {}
  function include(key) {
    const [i, j] = key.split(',').map(Number)
    const row = rows[j] ??= []
    row.push(i)
  }
  for (const key of Object.keys(s.tiles)) include(key)
  for (const key of s.inactiveTiles ?? []) include(key)

  // Pares de extremos inclusivos por linha, sem guardar uma chave por região.
  for (const [j, row] of Object.entries(rows)) {
    const ranges = []
    for (const i of row.sort((a, b) => a - b)) {
      if (ranges.length && i <= ranges.at(-1) + 1) ranges[ranges.length - 1] = i
      else ranges.push(i, i)
    }
    rows[j] = ranges
  }
  s.legacyGeology = rows
  s.geologyVersion = 2
}

export function geologyVersion(s, x, y) {
  const root = s.root ?? s
  if (root.geologyVersion !== 2) return 1
  // As duas amostras do pouso e sua vizinhança conservam a composição original.
  if (x >= 0 && x < 3 * TILE && y >= 0 && y < 3 * TILE) return 1
  if (!root.legacyGeology) return 2
  const [i, j] = tile(x, y).split(',').map(Number)
  const ranges = root.legacyGeology[j]
  if (!ranges) return 2
  let lo = 0, hi = ranges.length / 2
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (i < ranges[2 * mid]) hi = mid
    else if (i > ranges[2 * mid + 1]) lo = mid + 1
    else return 1
  }
  return 2
}
