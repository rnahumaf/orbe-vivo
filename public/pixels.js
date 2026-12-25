import {
  ground,
  stream,
  bridge,
  tile,
  cell,
  solid,
  noise,
  SIGHT,
  dist,
  visible,
  radius,
  clamp,
} from './land.js'
import { shade, sky, surfaceHeat, terrain } from './environment.js'
import { moisture } from './soil.js'
import { grassAt } from './nature.js'

const palette = [
  '183b30',
  '32634a',
  '518855',
  '86b656',
  'acd66f',
  'd8e995',
  'ffefa7',
  'dba86a',
  '995e3a',
  '694032',
  '347b77',
  '63b99e',
  'b4e0bf',
  'f7ffd1',
  'a33b26',
  'ed7838',
  'e9e7d8',
  'd5d6c7',
  '203e36',
  'c1cebf',
  '778882',
  '426058',
  '047493',
  'b4411d',
  '743d93',
  'fee49c',
  'fdfbee',
  'b47b4b',
  '77533d',
  'cf9c62',
  '275ea6',
  '54a6d6',
  '75d6be',
  'ffdc73',
  'f58643',
  'bd3029',
  '94479d',
  'e76b89',
  'fdb1ba',
  'bdc644',
  '668632',
  '48875c',
  '23867b',
  'be8754',
  '69717d',
  'd0d8d0',
  'a09599',
  '97cf6b',
  'bdd66f',
  'fbbc56',
  '3e7141',
].map((h) => [...h.match(/../g).map((c) => parseInt(c, 16)), 255])
const glyphs = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71111', '75757', '75717']

function brush(width, height, indexed = false) {
  const data = indexed ? new Uint8Array(width * height).fill(255) : new Uint8ClampedArray(width * height * 4)
  function dot(x, y, k) {
    x = Math.round(x)
    y = Math.round(y)
    if (x < 0 || y < 0 || x >= width || y >= height) return
    if (indexed) data[y * width + x] = k
    else data.set(palette[k], (y * width + x) * 4)
  }
  function rect(x, y, w, h, k) {
    for (let a = 0; a < w; a++) for (let b = 0; b < h; b++) dot(x + a, y + b, k)
  }
  function blob(x, y, w, h, k) {
    for (let j = -h; j <= h; j++) {
      const stretch = Math.round(w * Math.sqrt(1 - (j * j) / (h * h)))
      rect(x - stretch, y + j, stretch * 2 + 1, 1, k)
    }
  }
  function line(a, b, k) {
    const count = Math.max(1, Math.ceil(dist(a, b)))
    for (let i = 0; i <= count; i++) dot(a.x + ((b.x - a.x) * i) / count, a.y + ((b.y - a.y) * i) / count, k)
  }
  function number(x, y, n) {
    const s = String(n)
    rect(x - 2 * s.length - 1, y - 4, 4 * s.length + 1, 9, 0)
    Array.from(s).forEach((d, i) => {
      for (let j = 0; j < 5; j++)
        for (let b = 0; b < 3; b++)
          if (Number(glyphs[d][j]) & (4 >> b)) dot(x - 2 * s.length + i * 4 + b, y - 2 + j, 13)
    })
  }
  return { dot, rect, blob, line, number, width, height, data }
}

const treeShapes = new Map()
function plant(b, o, x, y) {
  if (o.type === 'arvore') {
    const size = [0.6, 0.8, 1][o.stage] ?? 1
    const swap = [
      [1, 2, 3, 4],
      [1, 50, 41, 47],
      [50, 40, 39, 5],
      [1, 2, 39, 49],
      [1, 41, 3, 47],
      [0, 1, 42, 11],
      [9, 36, 37, 38],
    ][o.species] ?? [1, 2, 3, 4]
    const key = o.species === 5
    if (!treeShapes.has(key)) {
      const t = brush(26, 30, true)
      drawObject(t, o, 13, 25)
      treeShapes.set(key, t.data)
    }
    const shape = treeShapes.get(key)
    for (let j = -Math.round(25 * size); j <= Math.round(3 * size); j++)
      for (let i = -Math.round(11 * size); i <= Math.round(11 * size); i++) {
        const k = shape[(25 + Math.round(j / size)) * 26 + 13 + Math.round(i / size)]
        if (k !== 255) b.dot(x + i, y + j, k >= 1 && k <= 4 ? swap[k - 1] : k)
      }
    if (o.stage === 2 && o.species < 5)
      for (const [dx, dy] of [
        [-5, -9],
        [3, -14],
        [6, -7],
      ]) {
        b.dot(x + dx, y + dy, [15, 36, 49, 6, 4][o.species])
        b.dot(x + dx + 1, y + dy, [14, 24, 15, 49, 3][o.species])
      }
    return
  }
  drawObject(b, o, x, y)
}
function drawObject(b, o, x, y) {
  const { dot, rect, blob } = b
  if (o.type === 'material') {
    blob(x, y + 1, 6, 2, 2)
    for (let i = 0; i < 3; i++) {
      const u = x - 5 + i * 3
      rect(u, y - i - 3, 5, 5, 9)
      rect(u + 1, y - i - 3, 3, 4, 7)
      rect(u + 1, y - i - 3, 3, 1, 6)
    }
  } else if (o.type === 'abrigo') {
    rect(x - 8, y - 9, 2, 11, 9)
    rect(x + 6, y - 9, 2, 11, 9)
    for (let i = 0; i < 9; i++)
      rect(
        x - 6 - Math.floor(i / 2),
        y - 15 + i,
        13 + 2 * Math.floor(i / 2),
        1,
        [9, 8, 7, 6, 7, 8, 7, 8, 9][i],
      )
  } else if (o.type === 'mureta') {
    for (let i = 0; i < 3; i++) {
      rect(x - 8, y - 8 + i * 3, 17, 4, 21)
      for (let j = 0; j < 3; j++) rect(x - 7 + j * 5 + (i % 2), y - 8 + i * 3, 4, 2, i === 0 ? 19 : 20)
    }
  } else if (o.type === 'arvore') {
    blob(x, y, 8, 2, 2)
    rect(x - 3, y - 7, 7, 9, 0)
    rect(x - 2, y - 6, 4, 7, 9)
    rect(x - 2, y - 4, 2, 5, 8)
    if (o.species === 5) {
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 10; j++) {
          const w = Math.floor(j * 0.68) + 2 - i,
            top = y - 14 - i * 5 + j
          rect(x - w, top, w * 2 + 1, 1, 0)
          if (j > 0 && j < 9) {
            rect(x - w + 1, top, 2 * w - 1, 1, 1)
            rect(x - w + 1, top, w, 1, j === 8 ? 1 : 2)
            if (j < 6) dot(x - w + 1, top, 3)
          }
        }
    } else {
      const bunch = [
        [-5, -8, 5],
        [5, -8, 5],
        [0, -6, 6],
        [-4, -13, 5],
        [4, -13, 5],
        [0, -16, 5],
        [1, -11, 6],
      ]
      for (const [u, v, r] of bunch) blob(x + u, y + v, r, r, 0)
      for (const [u, v, r] of bunch) blob(x + u, y + v - 1, r - 1, r - 1, 1)
      for (const [u, v, r] of bunch) {
        blob(x + u - 1, y + v - 1, r - 2, r - 3, 2)
        blob(x + u - 1, y + v - 2, r - 3, 1, 3)
        rect(x + u - 2, y + v - 3, 3, 1, 4)
        dot(x + u + 2, y + v, 1)
        dot(x + u - 2, y + v + 2, 0)
      }
    }
  } else if (o.type === 'loja' || o.type === 'farmacia') {
    const pharmacy = o.type === 'farmacia'
    rect(x - 19, y - 5, 40, 9, 2)
    rect(x - 17, y - 20, 35, 23, 0)
    rect(x - 16, y - 19, 33, 20, 6)
    rect(x - 16, y - 18, 33, 5, 7)
    rect(x - 16, y - 2, 33, 3, 8)
    for (const a of [-12, 7]) {
      rect(x + a, y - 11, 6, 7, 9)
      rect(x + a + 1, y - 10, 4, 4, 10)
      rect(x + a + 1, y - 10, 1, 2, 12)
    }
    rect(x - 4, y - 11, 9, 14, 0)
    rect(x - 3, y - 10, 7, 11, 8)
    dot(x + 2, y - 5, 6)
    rect(x + 8, y - 34, 6, 8, 9)
    rect(x + 9, y - 33, 4, 8, 8)
    for (let j = 0; j < 15; j++) {
      const w = 14 + Math.floor(j * 0.42)
      rect(x - w, y - 30 + j, 2 * w + 1, 1, 0)
      if (j > 0 && j < 14) {
        rect(x - w + 1, y - 30 + j, 2 * w - 1, 1, j % 4 === 1 ? 9 : pharmacy ? 14 : 1)
        if (j % 4 !== 1)
          for (let k = 0; k < 2 * w - 3; k += 4) rect(x - w + 2 + k, y - 30 + j, 2, 1, pharmacy ? 15 : 10)
      }
    }
    if (pharmacy) {
      rect(x - 6, y - 25, 13, 13, 9)
      rect(x - 5, y - 24, 11, 11, 13)
      rect(x - 1, y - 23, 3, 9, 14)
      rect(x - 4, y - 20, 9, 3, 14)
    } else for (let i = -3; i <= 3; i++) rect(x + 4 * i - 2, y - 17, 4, 5, i % 2 ? 11 : 13)
  } else if (o.type === 'casa' || o.type === 'predio') {
    const tall = o.type === 'predio'
    rect(x - 16, y - 4, 33, 7, 2)
    rect(x - 15, y - (tall ? 26 : 19), 31, tall ? 28 : 21, 0)
    rect(x - 14, y - (tall ? 25 : 18), 29, tall ? 26 : 19, tall ? 19 : 6)
    rect(x - 14, y - 2, 29, 3, 8)
    for (const a of [-10, 5]) {
      rect(x + a, y - 10, 5, 6, 9)
      rect(x + a + 1, y - 9, 3, 4, 10)
      if (tall) {
        rect(x + a, y - 19, 5, 5, 9)
        rect(x + a + 1, y - 18, 3, 3, 10)
      }
    }
    rect(x - 3, y - 9, 6, 10, 9)
    rect(x - 2, y - 8, 4, 8, 8)
    for (let j = 0; j < (tall ? 6 : 11); j++) {
      const w = tall ? 15 : 12 + Math.floor(j * 0.4)
      rect(x - w, y - (tall ? 29 : 27) + j, 2 * w + 1, 1, j === 0 ? 0 : tall ? 20 : j % 3 === 0 ? 9 : 14)
    }
  } else if (o.type === 'fonte') {
    blob(x, y, 10, 6, 21)
    blob(x, y - 1, 9, 5, 19)
    blob(x, y - 1, 7, 4, 10)
    blob(x, y - 2, 4, 2, 12)
    rect(x - 1, y - 6, 3, 5, 20)
  } else if (o.type === 'banco') {
    rect(x - 7, y - 3, 15, 5, 9)
    rect(x - 6, y - 2, 13, 3, 7)
  } else if (o.type === 'poste') {
    rect(x - 1, y - 12, 3, 13, 18)
    rect(x - 2, y - 14, 5, 3, 6)
  } else if (o.type === 'placa') {
    rect(x - 1, y - 7, 3, 10, 9)
    rect(x - 6, y - 9, 13, 7, 9)
    rect(x - 5, y - 8, 11, 5, 6)
    rect(x - 2, y - 6, 6, 1, 9)
    rect(x + 2, y - 7, 1, 3, 9)
  } else if (o.type === 'pedra') {
    const r = o.size ?? 6
    blob(x, y, r, r - 2, 21)
    blob(x, y - 1, r - 1, r - 3, [44, 43, 45, 46][o.composition] ?? 20)
    blob(x - 1, y - r + 4, r - 3, 1, [20, 7, 13, 19][o.composition] ?? 19)
    if (o.composition === 3) for (let i = -r + 2; i < r - 1; i += 2) dot(x + i, y + (i % 3), 44)
    dot(x - 2, y - 3, 13)
  } else if (o.type === 'tronco') {
    rect(x - 7, y - 3, 14, 7, 9)
    rect(x - 6, y - 2, 12, 3, 8)
    blob(x + 6, y, 2, 3, 9)
    blob(x + 6, y, 1, 2, 7)
  } else if (o.type === 'fruto') {
    blob(x, y + 1, 4, 2, 2)
    const f = o.species ?? 0
    const r = [2, 3, 3, 4, 3][f]
    blob(x, y - 1, r, r, 0)
    blob(x, y - 1, r - 1, r - 1, o.rot ? 9 : [14, 36, 15, 49, 3][f])
    if (f === 1) for (const dx of [-1, 1]) dot(x + dx, y, 24)
    if (f === 3) blob(x + 1, y - 2, 2, 2, o.rot ? 8 : 6)
    dot(x - 1, y - 2, o.rot ? 8 : 13)
    rect(x, y - 5, 1, 2, 0)
    rect(x + 1, y - 5, 2, 1, 1)
  } else {
    blob(x, y + 1, 4, 2, 2)
    rect(x, y - 4, 1, 5, 1)
    blob(x - 2, y - 3, 2, 1, 1)
    blob(x + 2, y - 4, 2, 1, 1)
    rect(x + 1, y - 5, 2, 1, 3)
    if (o.type === 'erva') {
      rect(x - 1, y - 7, 3, 2, 13)
      dot(x, y - 6, 7)
    }
  }
}
function sprite(b, x, y, p, phase, animated = false) {
  const moving = phase > 0,
    hold = p.held
  const h = hold ? 5 : p.sleepUntil ? 3 : moving && !animated ? 4 + Math.round(Math.sin(phase) * 0.4) : 4
  const r = hold ? 3 : 8 - h
  const up = hold ? 6 : p.height || 0
  b.blob(x, y + 3, 5, 1, 2)
  y -= up
  b.blob(x, y, r + 1, h + 1, 0)
  b.blob(x, y, r, h, 2)
  b.blob(x, y - 1, r, h - 1, 4)
  b.blob(x, y - 2, Math.max(1, r - 1), Math.max(1, h - 2), p.ill ? 25 : 13)
  for (const k of [-2, 1]) b.rect(x + k, y - 1, 1, p.sleepUntil || p.end ? 1 : 2, 0)
  b.rect(x - 1, y + 1, 2, 1, 0)
  if (moving) b.dot(x + Math.cos(phase) * 3, y + Math.sin(phase) * 2.5, 3)
}
export function renderBody(p, phase) {
  const b = brush(32, 40)
  sprite(b, 16, 26, p, phase, true)
  return b
}
const silhouettes = {
  inseto: ['.2.2.', '21312', '.222.', '..2..'],
  ave: ['...22..', '..2452.', '2224421', '.24422.', '..22...', '..1.1..'],
  roedor: ['.2.2....', '25222...', '256622..', '122622.2', '.222222.'],
  anfibio: ['.2...2.', '2522252', '2677762', '.27772.', '22...22'],
  reptil: ['.2...2....', '25222222..', '2788777222', '22222222..', '..2..2....'],
}
const fur = [0, 49, 18, 6, 30, 13, 43, 3, 4]
function animal(b, a, x, y) {
  const rows = silhouettes[a.family]
  rows.forEach((line, j) => {
    for (let i = 0; i < line.length; i++)
      if (line[i] !== '.')
        b.dot(x + (a.vx < 0 ? -1 : 1) * (i - Math.floor(line.length / 2)), y + j - 2, fur[line[i]])
  })
}
export function renderAnimal(a) {
  const b = brush(14, 10)
  animal(b, a, 7, 5)
  return b
}
export function foreground(items, p, angle = 0) {
  const x = Math.round(p.x),
    y = Math.round(p.y)
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const project = (ox, oy) => {
    const dx = ox - x,
      dy = oy - y
    return { x: dx * c + dy * s, y: -dx * s + dy * c }
  }
  const front = items
    .filter((o) => {
      if (!solid(o)) return false
      const depth = -(o.x - p.x) * s + (o.y - p.y) * c
      const view = project(o.x, o.y)
      return depth > 0 && view.y < 46 && Math.abs(view.x) < 34
    })
    .map((o) => ({ o, view: project(o.x, o.y), depth: -(o.x - p.x) * s + (o.y - p.y) * c }))
    .sort((a, b) => a.depth - b.depth)
  if (!front.length) return null
  const b = brush(32, 40)
  for (const { o, view } of front) plant(b, o, view.x + 16, view.y + 26)
  return b
}

export const sensory = (mode) => ['sensor', 'terreno', 'objetos', 'termica'].includes(mode)
const floorColors = {
  grama: 3,
  terra: 27,
  barro: 28,
  rio: 30,
  canal: 31,
  areia: 6,
  trilha: 7,
  caminho: 29,
  ponte: 8,
}
const thermalColor = (value) => 30 + clamp(Math.floor((value - 16) / 4), 0, 5)
export function shadowMap(scene, width, height, left, top, step) {
  const air = sky(scene)
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const offset = 4 * (y * width + x)
      const shadow = shade(air, left + (x + 0.5) * step, top + (y + 0.5) * step)
      data[offset] = 20
      data[offset + 1] = 45
      data[offset + 2] = 77
      data[offset + 3] = !air.sun ? 104 : air.rain ? 48 + shadow * 43 : shadow * 77
    }
  return { width, height, data }
}
export function render(scene, mode, w, h, center = scene.body, phase = 0, withBody = true) {
  const b = brush(w, h),
    { body: p, seed } = scene
  const left = Math.round(center.x) - Math.floor(w / 2),
    top = Math.round(center.y) - Math.floor(h / 2)
  const partial = sensory(mode),
    fog = mode === 'known' || mode === 'path'
  const layer = mode === 'sensor' || mode === 'path' ? (scene.vision ?? 'terreno') : mode
  const simple = partial || mode === 'path'
  const air = sky(scene)
  const items = fog ? Object.values(scene.seen) : scene.items
  const local = { tiles: scene.tiles, occluders: items.filter((o) => solid(o) && dist(o, p) < SIGHT + 18) }
  const levels = new Map()
  const grassCells = new Map()
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = i + left,
        y = j + top
      const index = Math.floor(y / 8) * 10000 + Math.floor(x / 8)
      let record = levels.get(index)
      if (record === undefined) {
        record = fog ? (scene.known[cell(x, y)] ?? -2) : !scene.tiles[tile(x, y)] ? -1 : scene.level
        levels.set(index, record)
      }
      const level = record.level ?? record
      if (level < 0) {
        b.dot(i, j, level === -1 ? (Math.abs(x + y) % 7 ? 16 : 17) : 18)
        continue
      }
      let t
      if (fog) {
        t = ground(x, y, seed, level)
        if (t !== 'rio' && t !== 'ponte') t = record.soil ?? t
        if (record.wet && ['terra', 'caminho', 'trilha'].includes(t)) t = 'barro'
      } else t = terrain(scene, x, y)
      if (simple) {
        const k =
          layer === 'termica'
            ? fog && record.heat == null
              ? 21
              : thermalColor(fog ? record.heat : surfaceHeat(air, x, y, t, moisture(scene, x, y)))
            : layer === 'objetos'
              ? t === 'rio'
                ? 21
                : dist({ x, y }, p) <= 17
                  ? 1
                  : 0
              : floorColors[t]
        b.dot(i, j, k)
        continue
      }
      const v = noise(x, y, seed)
      let k
      if (t === 'rio') {
        const edge = level - Math.abs(y - stream(x, seed))
        k = edge < 1 ? 12 : edge < 3 ? 11 : v < 0.028 ? 11 : 10
        if (noise(Math.floor(x / 5), y, seed + 3) < 0.019 && x % 5 !== 0) k = 12
      } else if (t === 'canal') {
        k = v < 0.14 ? 12 : v < 0.42 ? 11 : 10
      } else if (t === 'ponte' || (bridge(x) && Math.abs(y - stream(x, seed)) <= level + 4)) {
        const u = Math.abs(x - 226)
        k = u >= 9 ? 9 : u >= 7 ? 7 : y % 3 === 0 ? 8 : v < 0.54 ? 7 : 6
        if (u >= 7 && y % 7 === 0) k = 0
      } else if (t === 'terra') k = v < 0.15 ? 8 : 27
      else if (t === 'barro') k = v < 0.06 ? 7 : v < 0.3 ? 9 : 28
      else if (t === 'caminho') k = v < 0.13 ? 27 : 29
      else if (t === 'areia' || t === 'trilha') k = v < 0.15 ? 7 : 6
      else {
        if (!grassCells.has(index))
          grassCells.set(index, grassAt(x, y, seed, fog ? (record.at ?? 0) : scene.t))
        const grass = grassCells.get(index)
        k =
          v < 0.026
            ? 3
            : v > 0.967
              ? 5
              : Math.sin(x / 12) + Math.cos(y / 10) + Math.sin((x + y) / 7) > 1.6
                ? 5
                : [4, 48, 47][grass.species]
        if (
          noise(Math.floor(x / 6), Math.floor(y / 6), seed) < 0.19 + grass.stage * 0.1 &&
          Math.abs((y % 6) - 3) <= grass.stage / 2 &&
          Math.abs(x % 6) < 3
        )
          k = x % 6 === 0 && v < 0.26 ? 13 : [3, 40, 41][grass.species]
      }
      b.dot(i, j, k)
    }
  for (const o of items
    .filter((o) => o.x > left - 26 && o.y > top - 8 && o.x < left + w + 26 && o.y < top + h + 37)
    .sort((a, c) => a.y - c.y)) {
    if (partial && !visible(local, p, o.x, o.y)) continue
    const x = o.x - left,
      y = o.y - top
    if (!simple) plant(b, o, x, y)
    else if (layer === 'objetos') {
      const r = solid(o) ? 5 : 3
      b.blob(x, y, r + 1, r + 1, 18)
      b.blob(x, y, r, r, dist(p, o) <= radius(o) + 17 ? 6 : 11)
      if (solid(o)) b.rect(x - 2, y - 2, 5, 5, 21)
    } else if (layer === 'terreno' && solid(o)) b.blob(x, y, radius(o), radius(o), 21)
  }
  if (mode === 'global' && withBody) for (const a of scene.fauna ?? []) animal(b, a, a.x - left, a.y - top)
  if (partial)
    for (const a of scene.fauna ?? []) {
      if (!visible(local, p, a.x, a.y)) continue
      if (layer === 'objetos') b.blob(a.x - left, a.y - top, 2, 2, 37)
      if (layer === 'termica')
        b.blob(a.x - left, a.y - top, 1, 1, ['ave', 'roedor'].includes(a.family) ? 35 : 33)
    }
  if (mode === 'path') {
    const route = scene.route
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        q = route[i]
      if (q.cut) continue
      const start = { x: a.x - left, y: a.y - top },
        end = { x: q.x - left, y: q.y - top }
      b.line({ ...start, y: start.y - 1 }, { ...end, y: end.y - 1 }, 13)
      b.line(start, end, [22, 23, 24][q.leg % 3])
    }
    for (const [i, o] of groups(scene.notes).entries()) {
      const x = Math.round(o.x - left),
        y = Math.round(o.y - top)
      const offset = dist(o, p) < 17 ? -18 : -9
      b.line({ x, y }, { x, y: y + offset }, 0)
      b.number(x, y + offset, i + 1)
    }
  }
  if (withBody) {
    if (simple) {
      b.blob(p.x - left, p.y - top, 4, 4, 18)
      b.blob(p.x - left, p.y - top, 3, 3, layer === 'termica' ? thermalColor(p.temperature) : 26)
      b.dot(p.x - left, p.y - top, 0)
    } else {
      sprite(b, Math.round(p.x - left), Math.round(p.y - top), p, phase)
      if (!p.held)
        for (const o of items
          .filter((o) => solid(o) && o.y > p.y && o.y - p.y < 46 && Math.abs(o.x - p.x) < 34)
          .sort((a, b) => a.y - b.y))
          plant(b, o, o.x - left, o.y - top)
    }
  }
  if (partial)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        if (!visible(local, p, i + left, j + top)) b.dot(i, j, 18)
      }
  return b
}
export function groups(notes) {
  const byPlace = new Map()
  for (const note of notes) {
    const key = cell(note.x, note.y)
    if (!byPlace.has(key)) byPlace.set(key, { x: note.x, y: note.y, events: [] })
    byPlace.get(key).events.push(note)
  }
  return [...byPlace.values()]
}
