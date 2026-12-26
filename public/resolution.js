// Só conte quadros pedidos em sequência. O rádio pode passar segundos sem
// atualizar uma cena imóvel, e esse intervalo não mede o custo do desenho.
export function touchResolution(high = 1.15, mid = 0.95, low = 0.75) {
  let factor = high, hold = 0, previous
  const intervals = []
  return (now, wait) => {
    const elapsed = now - previous
    previous = now
    if (elapsed > 250) intervals.length = 0
    if (now >= hold && elapsed >= 5 && elapsed <= 250 && wait >= 0 && wait <= 18) {
      intervals.push(elapsed)
      if (intervals.length === 18) {
        intervals.sort((a, b) => a - b)
        const median = (intervals[8] + intervals[9]) / 2
        const before = factor
        if (median > 36 || (factor === mid && median > 26)) factor = low
        else if (median > 22 && factor > mid) factor = mid
        else if (intervals[16] < 19 && factor < high) factor = factor === low ? mid : high
        // Mantenha a resolução por uma janela completa de medição e
        // evite realocar o buffer a cada oscilação de carga.
        if (before !== factor) hold = now + 12000
        intervals.length = 0
      }
    }
    return factor
  }
}
