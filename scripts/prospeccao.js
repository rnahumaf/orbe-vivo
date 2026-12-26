import { realpathSync, writeFileSync } from 'node:fs'
import { resolve, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { instrument } from '../src/transect.js'
import { centro } from '../public/soil.js'
import { cell, noise, TILE, UNIT } from '../public/land.js'
import { mineralV2, outcropV2, reading } from '../src/prospect.js'

const world = (seed) => ({ worldKey: 'amostra/qa' + seed, seed, geologyVersion: 2, exoplanet: 1 })
const fields = ['fracture', 'hydration', 'heat', 'anomaly', 'grade']
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
const rounded = (n) => Number(n.toFixed(4))

function correlation(pairs) {
  const mx = mean(pairs.map(([x]) => x)), my = mean(pairs.map(([, y]) => y))
  let xx = 0, yy = 0, xy = 0
  for (const [x, y] of pairs) {
    xx += (x - mx) ** 2
    yy += (y - my) ** 2
    xy += (x - mx) * (y - my)
  }
  if (!xx || !yy) throw new Error('Amostra constante.')
  return rounded(xy / Math.sqrt(xx * yy))
}

function survey() {
  const rows = [], minerals = new Map(), lags = [1, 4, 16]
  const pairs = lags.map(() => [])
  for (let seed = 1; seed <= 32; seed++) {
    const s = world(seed), grid = []
    for (let j = 0; j < 32; j++) {
      grid.push([])
      for (let i = 0; i < 32; i++) {
        const point = outcropV2(s, i + 50, j + 50)
        if (point) {
          const { composition } = mineralV2(s, point)
          minerals.set(composition, (minerals.get(composition) ?? 0) + 1)
        }
        const row = { ...reading(s, (50.5 + i) * TILE, (50.5 + j) * TILE), occurrence: Number(!!point) }
        rows.push(row)
        grid[j].push(row)
        lags.forEach((lag, k) => {
          if (i >= lag) pairs[k].push([grid[j][i - lag], row])
          if (j >= lag) pairs[k].push([grid[j - lag][i], row])
        })
      }
    }
  }
  const total = rows.reduce((sum, r) => sum + r.occurrence, 0)
  console.log({ tiles: rows.length, total })
  console.table([...minerals].map(([composition, count]) => ({
    composition, count, perDeposit: rounded(count / total), perTile: rounded(count / rows.length),
  })))
  console.table([...fields, 'occurrence'].map((field) => ({
    field, mean: rounded(mean(rows.map((r) => r[field]))),
    ...Object.fromEntries(pairs.map((sample, k) => [
      lags[k] * TILE / UNIT + ' m', correlation(sample.map(([a, b]) => [a[field], b[field]])),
    ])),
  })))
}

// Só o avaliador conhece as posições dos afloramentos. A política recebe
// a posição atual e o instrumento local, sem acesso ao mundo ou ao placar.
function score(s, x, y, hits) {
  const r = 2.5 * UNIT
  for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++)
    for (let j = Math.floor((y - r) / TILE); j <= Math.floor((y + r) / TILE); j++) {
      const p = outcropV2(s, i, j)
      if (p && Math.hypot(p.x - x, p.y - y) <= r) hits.add(i + ',' + j)
    }
}

function explorer(axis) {
  let sum = 0, count = 0
  return ({ grade, gradient, gradientBearing }) => {
    sum += grade
    const above = grade - sum / ++count
    if (!gradient) return axis
    const angle = gradientBearing * Math.PI / 180 - axis
    // Em áreas pobres, subir. Acima da média observada, acompanhar
    // a faixa promissora sem voltar para a área já percorrida.
    const contour = Math.min(1, Math.max(0, above / 15))
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle))
    const tangent = turn - Math.sign(turn) * Math.PI / 2
    const desired = turn * (1 - contour) + tangent * contour
    return axis + Math.max(-1, Math.min(1, desired))
  }
}

function walk(s, policy) {
  const hits = new Set()
  let x = 500 * UNIT, y = 500 * UNIT, sum = 0
  for (let step = 0; step <= 60; step++) {
    const center = centro(cell(x, y))
    const observation = instrument(s, center.x, center.y)
    sum += observation.grade
    score(s, x, y, hits)
    if (step === 60) break
    const direction = policy(observation)
    x += 3 * UNIT * Math.cos(direction)
    y += 3 * UNIT * Math.sin(direction)
  }
  return { hits: hits.size, grade: sum / 61 }
}

function advantage(guided, control, name) {
  const differences = guided.map((r, i) => r.hits - control[i].hits)
  const diff = mean(differences)
  const error = Math.sqrt(mean(differences.map((d) => (d - diff) ** 2)) / (differences.length - 1))
  console.log({ control: name, wins: differences.filter((d) => d > 0).length,
    ties: differences.filter((d) => d === 0).length, difference: rounded(diff),
    ci95: [rounded(diff - 1.96 * error), rounded(diff + 1.96 * error)] })
  return diff - 1.96 * error
}

function compare(first, n) {
  const straight = [], random = [], guided = []
  for (let i = 0; i < n; i++) {
    const s = world(first + i), axis = i * Math.PI / 4 % (2 * Math.PI)
    let step = 0
    straight.push(walk(s, () => axis))
    random.push(walk(s, () => axis + 2 * noise(first + i, step++, 8617) - 1))
    guided.push(walk(s, explorer(axis)))
  }
  console.log({ first, n })
  console.table([straight, random, guided].map((group, k) => ({
    route: ['reta', 'aleatória', 'guiada'][k],
    per100m: rounded(mean(group.map((r) => r.hits)) / 1.8),
    p95: group.map((r) => r.hits).sort((a, b) => a - b)[Math.ceil(0.95 * n) - 1],
    max: Math.max(...group.map((r) => r.hits)),
    total: group.reduce((sum, r) => sum + r.hits, 0), hits: rounded(mean(group.map((r) => r.hits))),
    grade: rounded(mean(group.map((r) => r.grade))),
  })))
  return Math.min(advantage(guided, straight, 'reta'), advantage(guided, random, 'aleatória'))
}

function benchmark() {
  const s = world(42)
  for (const [name, run] of [
    ['instrument', (i) => instrument(s, 500 * UNIT + i * 8, 500 * UNIT)],
    ['outcropV2', (i) => outcropV2(s, i + 50, 50)],
  ]) {
    const times = []
    for (let batch = 0; batch < 11; batch++) {
      const start = performance.now()
      for (let i = 0; i < 1000; i++) run(1000 * batch + i)
      if (batch) times.push(performance.now() - start)
    }
    times.sort((a, b) => a - b)
    console.log(name, 'µs/chamada, mediana dos lotes', rounded((times[4] + times[5]) / 2))
  }
}

function map(directory) {
  const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
  const output = resolve(realpathSync(directory), 'geologia-sintetica.svg')
  const path = relative(root, output)
  if (!isAbsolute(path) && !path.startsWith('..' + sep)) throw new Error('Escolha uma pasta fora do projeto.')
  const s = world(1), origin = 50 * TILE
  const colors = ['#fbf2d5', '#efe3b0', '#cedc9b', '#94ce9d', '#58bea5', '#2fa6a7',
    '#1c8ba2', '#196f94', '#22547f', '#243968', '#202049']
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1216 964" width="1216" height="964" font-family="Arial,sans-serif" fill="#182b41">',
    '<rect width="100%" height="100%" fill="white"/>',
    '<text x="32" y="40" font-size="26" font-weight="bold">Nival  /  Geologia sintética</text>',
    '<text x="32" y="68" font-size="16">Mundo fictício 1 · 144 × 144 m · superfície · 2 m por célula</text>',
    '<text x="696" y="53">0</text><text x="1144" y="53">100</text>',
  ]
  colors.forEach((c, i) => svg.push(`<rect fill="${c}" x="${720 + 37 * i}" y="34" width="37" height="24"/>`))
  const values = Array.from({ length: 72 * 72 }, (_, i) =>
    reading(s, origin + (2 * (i % 72) + 1) * UNIT, origin + (2 * Math.floor(i / 72) + 1) * UNIT))
  const titles = ['Fratura', 'Hidratação', 'Calor', 'Anomalia', 'Potencial', 'Potencial e afloramentos']
  titles.forEach((title, k) => {
    svg.push(`<g transform="translate(${32 + k % 3 * 396} ${122 + 416 * Math.floor(k / 3)})">`,
      `<text y="-12" font-size="19" font-weight="bold">${title}</text>`)
    const paths = colors.map(() => '')
    values.forEach((r, i) => {
      const level = Math.round(r[fields[k] ?? 'grade'] / 10)
      paths[level] += `M${i % 72 * 5} ${Math.floor(i / 72) * 5}h5v5h-5Z`
    })
    paths.forEach((d, i) => svg.push(`<path fill="${colors[i]}" d="${d}"/>`))
    if (k === 5) {
      const scale = (x) => ((x - origin) * 2.5 / UNIT).toFixed(2)
      for (let j = 50; j < 74; j++) for (let i = 50; i < 74; i++) {
        const p = outcropV2(s, i, j)
        if (p) svg.push(`<circle cx="${scale(p.x)}" cy="${scale(p.y)}" r="3.6" stroke="white" stroke-width="1.5" fill="#bc173a"/>`)
      }
    }
    svg.push('</g>')
  })
  svg.push('<text x="32" y="936" font-size="16">Índices de 0 a 100, em intervalos de 10. Cada ponto vermelho marca um afloramento simulado.</text></svg>')
  writeFileSync(output, svg.join('\n'), { flag: 'wx' })
}

if (process.argv[2] === '--mapa') map(process.argv[3])
else {
  survey()
  compare(101, 96)
  const lower = compare(1001, 384)
  benchmark()
  if (lower <= 0) throw new Error('A validação não confirmou vantagem científica.')
}
