// Um cursor por fluxo e jogador. Se a aba perdeu uma atualização ou se a
// missão mudou, enviamos uma base completa. Só o servidor cria os caminhos.
function diff(a, b, path, edits) {
  if (a === b) return
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    if (Array.isArray(a)) {
      // Ao sair o primeiro ponto da trilha, cada índice passa a apontar
      // para outro instante. Uma única substituição evita milhares de
      // caminhos e continua legível pelos clientes de versões anteriores.
      const shifted = path.length === 1 && (path[0] === 'route' || path[0] === 'notes') &&
        a.length >= 40 && a[0]?.at !== b[0]?.at
      if (shifted || b.length < a.length || b.length > a.length + 40) {
        edits.push([path, b])
        return
      }
      // Uma mudança de tempo pode atualizar todas as amostras de um
      // quadrado. Evite repetir o endereço inteiro para cada número.
      if (path[0] === 'moisture' && path.length === 2) {
        const start = edits.length
        for (let i = 0; i < b.length; i++) {
          if (a[i] === b[i]) continue
          if (edits.length - start >= b.length / 6) {
            edits.length = start
            edits.push([path, b])
            return
          }
          edits.push([[...path, i], b[i]])
        }
        return
      }
    } else {
      if (path[0] === 'items' && path.length === 2 && a.id !== b.id) {
        edits.push([path, b])
        return
      }
      for (const k of Object.keys(a)) if (!Object.hasOwn(b, k)) edits.push([[...path, k]])
    }
    for (const k of Object.keys(b)) if (a[k] !== b[k]) diff(a[k], b[k], [...path, k], edits)
  } else edits.push([path, b])
}

export function streams({ immutableScenes = false } = {}) {
  const cursors = new Map()
  let version = 0
  return (channel, player, since, value) => {
    if (since == null) return value
    const id = channel + '/' + player
    const last = cursors.get(id)
    // O rádio do Worker já desserializou a cena recebida. Os demais
    // fluxos podem conter objetos vivos ou campos ausentes no JSON.
    const snapshot = immutableScenes && channel === 'scene' ? value : JSON.parse(JSON.stringify(value))
    cursors.set(id, { version: ++version, snapshot })
    if (!last || Number(since) !== last.version || snapshot.id !== last.snapshot.id) return { version, snapshot }
    const edits = []
    diff(last.snapshot, snapshot, [], edits)
    return { version, edits }
  }
}
