import { bounds, depth, spacing, width, xAt, zAt } from './subsoil.js'

const area = spacing ** 2
export const stepSeconds = 1 / 30
// Área efetiva da parte profunda fora do recorte, aproximada em m².
// Transferir um litro reduz a reserva em um litro. Não há chuva ou recarga.
const lakeArea = 1600
const index = (x, z) => Math.round((x - bounds.left) / spacing) + width * Math.round((z - bounds.back) / spacing)
const adjacent = (n, visit) => {
  if (n % width) visit(n - 1)
  if (n % width < width - 1) visit(n + 1)
  if (n >= width) visit(n - width)
  if (n < width * (depth - 1)) visit(n + width)
}

function shoreline(spans) {
  // Somente a massa de água ligada à borda oeste é o lago original.
  const pool = new Set()
  const add = n => {
    if (spans[n].at(-2) < 0 && xAt(n % width) < 3.8) pool.add(n)
  }
  for (let k = 0; k < depth; k++) add(k * width)
  for (const n of pool) adjacent(n, add)
  return pool
}

// Rede de volumes finitos, um por intervalo de ar, inclusive sob um teto.
// Apenas as células alcançáveis a partir da margem participam do passo físico.
export class Basin {
  constructor(ground) {
    this.shore = shoreline(ground.spans)
    this.canyon = new Set()
    for (let n = 0; n < ground.spans.length; n++) {
      const x = xAt(n % width), z = zAt(Math.floor(n / width))
      if (x >= 5.7 && x <= 8.6 && z < -4.5 && ground.spans[n].at(-2) < -0.65) this.canyon.add(n)
    }
    this.initial = Object.fromEntries([...this.shore].map(n => [n, ground.spans[n].at(-2)]))
    this.source = { lake: true, floor: -Infinity, roof: Infinity, head: 0 }
    this.version = 0
    this.debt = 0
    this.transferred = 0
    this.rebuild(ground)
  }

  preview(draft) {
    const water = Object.assign(Object.create(Basin.prototype), this, { source: { ...this.source } })
    water.rebuild(draft)
    return water
  }

  rebuild(ground) {
    const previous = this.columns
    const columns = this.columns = new Array(width * depth)
    const nodes = [], edges = []
    const { source, shore } = this
    const spans = ground.spans
    let extra = 0
    for (let n = 0; n < spans.length; n++) {
      const runs = spans[n]
      for (let i = 0; i < runs.length && runs[i] < 0; i += 2) {
        const floor = runs[i], roof = runs[i + 1]
        if (shore.has(n) && !Number.isFinite(roof)) {
          extra += Math.max(0, (this.initial[n] ?? floor) - floor) * area
          continue
        }
        const x = xAt(n % width), z = zAt(Math.floor(n / width))
        const cell = { n, x, z, floor, roof, h: 0, delta: 0, vx: 0, vz: 0,
          canyon: this.canyon.has(n) && !Number.isFinite(roof) }
        for (const old of previous?.[n] ?? []) {
          if (old.floor >= floor - 1e-5 && old.floor < roof) cell.h += old.h
        }
        ;(columns[n] ??= []).push(cell)
        nodes.push(cell)
      }
    }
    const connected = new Set()
    if (nodes.length) {
      for (const cell of nodes) {
        adjacent(cell.n, m => {
          const links = shore.has(m) ? [...(columns[m] ?? []), source] : columns[m]
          if (!links) return
          for (const other of links) {
            if (!other.lake && m < cell.n) continue
            const sill = Math.max(cell.floor, other.lake ? spans[m].at(-2) : other.floor)
            const roof = Math.min(cell.roof, other.roof)
            if (roof <= sill + 0.005) continue
            const dx = (m - cell.n) % width, dz = (m - cell.n - dx) / width
            const edge = { a: cell, b: other, sill, roof, dx, dz }
            edges.push(edge)
            if (other.lake) connected.add(cell)
            else {
              ;(cell.links ??= []).push(other)
              ;(other.links ??= []).push(cell)
            }
          }
        })
      }
    }
    for (const cell of connected) {
      cell.connected = true
      for (const other of cell.links ?? []) connected.add(other)
    }
    this.cells = [...connected]
    this.edges = edges.filter(edge => edge.a.connected)
    this.extra = extra
    this.capacity = lakeArea + shore.size * area
    this.source.head = -(this.transferred + extra) / this.capacity
    this.flow = 0
    this.reached = false
    this.hasPath = this.cells.some(c => c.canyon)
    this.sleeping = !this.cells.length
    this.debt = 0
    this.version++
    this.refresh()
  }

  refresh() {
    let fill = 0, reached = false
    for (const c of this.cells) {
      if (c.canyon) {
        fill += c.h * area
        if (c.h > 0.002) reached = true
      }
    }
    this.canyonVolume = fill
    this.reached = reached && fill >= 0.005
  }

  step() {
    const dt = stepSeconds
    let input = 0, change = 0
    for (const c of this.cells) {
      c.delta = c.vx = c.vz = 0
      c.head = Math.min(c.roof, c.floor + c.h)
    }
    // Descarga de uma passagem retangular. Limitar cada face a menos de
    // 1/4 da coluna doadora e da diferença de níveis evita oscilação.
    for (const { a, b, dx, dz, sill, roof } of this.edges) {
      const outward = a.head > b.head
      const high = outward ? a : b, low = outward ? b : a
      const depth = Math.min(high.head, roof) - sill
      const fall = high.head - Math.max(low.head, sill)
      if (depth <= 0 || fall <= 1e-8) continue
      const dh = Math.min(depth * 0.22, fall * 0.22, (low.roof - low.head) * 0.22,
        0.56 * dt / spacing * depth * Math.sqrt(19.62 * fall))
      const transfer = outward ? dh : -dh
      a.delta -= transfer
      a.vx += dx * transfer
      a.vz += dz * transfer
      if (b.lake) input -= transfer
      else {
        b.delta += transfer
        b.vx += dx * transfer
        b.vz += dz * transfer
      }
    }
    this.transferred += input * area
    this.source.head = -(this.transferred + this.extra) / this.capacity
    for (const c of this.cells) {
      c.h += c.delta
      change = Math.max(change, Math.abs(c.delta))
    }
    this.flow = input * area / dt
    this.sleeping = change < 1e-8 && Math.abs(input) < 1e-7
    if (this.sleeping) this.flow = 0
    this.version++
  }

  advance(dt, maxSteps = 6) {
    if (this.sleeping || dt < 0) return
    this.debt += dt
    const count = Math.min(maxSteps, Math.floor((this.debt + 1e-9) / stepSeconds))
    if (!count) return
    this.debt -= count * stepSeconds
    for (let i = 0; i < count && !this.sleeping; i++) this.step()
    this.refresh()
  }

  // Para ausências longas, aproximar o repouso hidrostático. A primeira
  // solução (com todas as células) dá a menor cota possível. Descartar
  // bolsões separados por uma soleira acima dessa cota e preservar neles
  // a água anterior, sem transportar volume por cima de uma barreira seca.
  settle() {
    const solve = (pool, trapped) => {
      let lo = -5, hi = 0
      for (let i = 0; i < 40; i++) {
        const level = (lo + hi) / 2
        let balance = level * this.capacity + this.extra + trapped
        for (const c of pool) balance += Math.max(0, Math.min(c.roof, level) - c.floor) * area
        if (balance > 0) hi = level
        else lo = level
      }
      return lo
    }
    const lower = solve(this.cells, 0)
    const pool = new Set()
    for (const { a, b, sill } of this.edges) if (b.lake && sill < lower) pool.add(a)
    for (const c of pool) {
      for (const other of c.links ?? []) if (other.floor < lower) pool.add(other)
    }
    let trapped = 0
    for (const c of this.cells) if (!pool.has(c)) trapped += c.h * area
    const level = solve(pool, trapped)
    this.transferred = trapped
    for (const c of pool) {
      c.h = Math.max(0, Math.min(c.roof, level) - c.floor)
      this.transferred += c.h * area
    }
    for (const c of this.cells) c.vx = c.vz = c.delta = 0
    this.source.head = -(this.transferred + this.extra) / this.capacity
    this.debt = this.flow = 0
    this.sleeping = true
    this.version++
    this.refresh()
  }

  unsafe(x, y, z) {
    if (y > 0.04) return false
    const n = index(x, z)
    if (this.shore.has(n) && !this.columns[n]?.some(c => Number.isFinite(c.roof) && Math.abs(c.floor - y) < 0.44)) return true
    // Reservar também a trajetória iminente da água. Um corte altera a
    // revisão da malha, as pequenas ondas não reiniciam o A* a cada quadro.
    return !!this.columns[n]?.some(c => c.connected && Math.abs(c.floor - y) < 0.44)
  }

  report() {
    const destination = this.hasPath ? 'cânion' : 'canal'
    return {
      passagemAberta: this.hasPath,
      chegouAoCanion: this.reached,
      direcao: this.flow > 0 ? 'do lago para o ' + destination : this.flow < 0 ? 'do ' + destination + ' para o lago' : null,
    }
  }
}
