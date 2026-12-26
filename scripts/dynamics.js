// node scripts/dynamics.js — somente mundos fictícios. Tempo local, sem I/O.
import { dynamics } from '../src/dynamics.js'
import { UNIT } from '../public/land.js'

const modes = ['baseline', 'chaos', 'gravity']
const fields = ['fault', 'basin', 'basalt', 'heat', 'anomaly']
const worlds = Array.from({ length: 12 }, (_, i) => ({ worldKey: 'amostra/dinamica/' + i }))
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const quantile = (xs, p) => xs.sort((a, b) => a - b)[Math.floor(xs.length * p)]
const rounded = (x) => Number(x.toFixed(4))

function sample(mode) {
  const rows = []
  for (const s of worlds) {
    for (let j = 0; j < 16; j++) {
      const line = []
      for (let i = 0; i < 256; i++) {
        const x = (j * 7919 + i) * UNIT, y = (j - 8) * 3571 * UNIT
        line.push(dynamics(s, x, y, 0, mode))
      }
      rows.push(line)
    }
  }
  return rows
}

function report(mode) {
  const rows = sample(mode)
  const points = rows.flat()
  const stats = fields.map((field) => {
    const values = points.map((p) => p[field])
    const delta = (m) => rounded(mean(rows.map((row) => {
      let total = 0
      for (let i = m; i < row.length; i++) total += Math.abs(row[i][field] - row[i - m][field])
      return total / (row.length - m)
    })))
    return {
      field, mean: rounded(mean(values)), p90: rounded(quantile(values, 0.9)),
      delta1m: delta(1), delta10m: delta(10), delta50m: delta(50),
    }
  })
  let crossings = 0
  for (const row of rows) for (let i = 1; i < row.length; i++)
    if (row[i - 1].fault < 0.9 && row[i].fault >= 0.9) crossings++
  console.log(mode, points.length, 'pontos, entradas em fault ≥ 0,9 por 100 m', rounded(100 * crossings / (255 * rows.length)))
  console.table(stats)
}

// Intercalar os modos reduz o viés de aquecimento do processo.
const timings = new Map(modes.map((mode) => [mode, { cold: [], warm: [] }]))
for (let run = 0; run < 12; run++) {
  for (let i = 0; i < modes.length; i++) {
    const mode = modes[(run + i) % modes.length], { cold, warm } = timings.get(mode)
    const s = { worldKey: 'amostra/custo/' + run }
    const start = performance.now()
    dynamics(s, 0, 0, 0, mode)
    const ready = performance.now()
    for (let j = 1; j <= 20000; j++) dynamics(s, j * 16, j, 0, mode)
    if (run >= 3) {
      cold.push(1000 * (ready - start))
      warm.push(1000 * (performance.now() - ready) / 20000)
    }
  }
}
console.table([...timings].map(([mode, { cold, warm }]) => ({
  mode, firstPointUs: rounded(quantile(cold, 0.5)), perPointUs: rounded(quantile(warm, 0.5)),
})))
for (const mode of modes) report(mode)
