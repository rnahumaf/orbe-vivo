// Cada socket recebe uma base ao entrar e somente os ramos alterados depois.
export function applyDelta(last, delta) {
  if (delta.snapshot) return delta.snapshot
  if (!last) throw new Error('Falta a base da transmissão.')
  if (!delta.edits.length) return last
  const snapshot = { ...last }
  const cloned = new Set()
  for (const edit of delta.edits) {
    const path = edit[0]
    let current = snapshot
    for (const key of path.slice(0, -1)) {
      if (!cloned.has(current[key])) {
        const value = current[key]
        current[key] = Array.isArray(value) ? value.slice() : { ...value }
        cloned.add(current[key])
      }
      current = current[key]
    }
    if (edit.length === 1) delete current[path.at(-1)]
    else current[path.at(-1)] = edit[1]
  }
  return snapshot
}
