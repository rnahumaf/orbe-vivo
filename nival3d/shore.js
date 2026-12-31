export const clamp = (x, low, high) => Math.max(low, Math.min(high, x))
export const mix = (a, b, t) => (1 - t) * a + t * b
export const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1)
  return u * u * (3 - 2 * u)
}

export function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const rng = random(357)
const grid = Float32Array.from({ length: 256 * 256 }, () => rng() * 2 - 1)
export function grainPixels() {
  const pixels = new Uint8Array(grid.length * 4)
  for (let i = 0; i < pixels.length; i++) pixels[i] = rng() * 256
  return pixels
}

export function noise(x, z) {
  const i = Math.floor(x),
    j = Math.floor(z)
  const a = x - i,
    b = z - j
  const s = a * a * (3 - 2 * a),
    t = b * b * (3 - 2 * b)
  const left = i & 255,
    right = (i + 1) & 255,
    row = (j & 255) << 8,
    next = ((j + 1) & 255) << 8
  return mix(mix(grid[row + left], grid[row + right], s), mix(grid[next + left], grid[next + right], s), t)
}

export function detail(x, z, count = 5, persistence = 0.5) {
  let sum = 0,
    weight = 1
  for (let i = 0; i < count; i++) {
    sum += weight * noise(x, z)
    const u = 1.64 * x - 1.19 * z
    z = 1.19 * x + 1.64 * z + 42
    x = u
    weight *= persistence
  }
  return sum
}

export function shore(x, z) {
  const bend = z < 0 ? 4.4 * smooth(0, -12, z) - 6 * smooth(-12, -34, z) : -4.8 * smooth(0, 8, z)
  return Math.max(x + 1.94 - bend, -z - 36, -x - 48, z - 22) + 0.54 * detail(0.4 * x, 0.47 * z, 4)
}
