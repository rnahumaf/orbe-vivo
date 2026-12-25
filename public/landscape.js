import { TILE, clamp, noise, stream, tile } from './land.js'
import { grassAt } from './nature.js'
import { moisture, spacing } from './soil.js'
import { shadowMap } from './pixels.js'
import { paint } from './sprites.js'
import { rotateToView, viewBounds } from './view.js'

function canvas(w, h) {
  const result = document.createElement('canvas')
  result.width = w
  result.height = h
  return result
}
const density = 3
// Cada pixel do relevo vale 1/16 m. As folhas usam uma resolução maior.
function meadow(s, x0, y0) {
  const picture = canvas(TILE * density, TILE * density)
  const ctx = picture.getContext('2d')
  const base = canvas(TILE, TILE),
    brush = base.getContext('2d')
  const image = brush.createImageData(TILE, TILE)
  const data = image.data
  const tufts = [new Path2D(), new Path2D()]
  const { stroke, oval } = paint(ctx)
  const random = (x, y) => noise(x, y, s.seed)
  const grass = []
  for (let y = 0; y < TILE; y += spacing)
    for (let x = 0; x < TILE; x += spacing) grass.push(grassAt(x0 + x, y0 + y, s.seed, s.t))
  const rivers = Array.from({ length: TILE + 10 }, (_, i) => stream(x0 + i - 5, s.seed))
  const depth = (i, j) => s.level - Math.abs(j + y0 - rivers[i + 5])
  for (let j = 0; j < TILE; j++)
    for (let i = 0; i < TILE; i++) {
      const x = x0 + i,
        y = y0 + j
      const n = random(x, y)
      const d = depth(i, j) + 1.7 * (n - 0.5)
      const mix = Math.sin(x * 0.08 + y * 0.15) * 0.26 + Math.sin(x * 0.21 - y * 0.12) * 0.14 + 0.5 * n + 0.33
      const light = (mix - 0.5) * 112
      const at = 4 * (j * TILE + i)
      if (d > 0) {
        const z = Math.min(12, d)
        data[at] = 107 - 4.55 * z + light * 0.4
        data[at + 1] = 198 - 6.75 * z + light * 0.56
        data[at + 2] = 206 - 5.1 * z + light * 0.52
      } else if (d > -3.4) {
        data[at] = 225 + light * 0.69
        data[at + 1] = 205 + light * 0.81
        data[at + 2] = 153 + light
      } else {
        const g = grass[(Math.floor(j / spacing) * TILE) / spacing + Math.floor(i / spacing)]
        data[at] = 136 + light * 1.27 + [0, 6, -7][g.species]
        data[at + 1] = 175 + light * 0.83 + g.stage * 1.6
        data[at + 2] = 84 + light * 0.88 + g.species * 2
      }
      data[at + 3] = 255
    }
  brush.putImageData(image, 0, 0)
  ctx.drawImage(base, 0, 0, picture.width, picture.height)
  ctx.scale(density, density)
  for (let j = -1; j < TILE + 4; j++)
    for (let i = -4; i < TILE + 4; i++) {
      const x = x0 + i,
        y = y0 + j
      const h = random(x, y),
        f = random(y, x),
        d = depth(i, j)
      if (d > 0) {
        if (h < 0.065) oval(i, j, 1 + f * 3, 0.12 + f * 0.1, f > 0.25 ? '#d1fbf386' : '#16647591')
        if (d < 1.5 && f < 0.39) oval(i, j, 1.7, 0.26, '#fff9dfaa')
      } else if (d > -4) {
        if (f < 0.18) oval(i + h, j, h * 0.87 + 0.2, h * 0.49 + 0.09, f < 0.1 ? '#857453' : '#fff3cd')
      } else if (h < 0.55) {
        const stage = grassAt(x, y, s.seed, s.t).stage
        const path = tufts[Number(h > 0.27)]
        path.moveTo(i, j)
        path.lineTo(i + f - 0.65, j - 0.48 - 1.5 * f - 0.18 * stage)
        if (f > 0.86 && h < 0.056 && stage > 0) {
          stroke(i, j, i + 0.65, j - 2.2, '#416425', 0.32)
          oval(i + 0.65, j - 2.25, 0.48, 0.38, h < 0.018 ? '#ffc750' : '#fffada')
        }
      }
    }
  ctx.lineWidth = 0.23
  ctx.strokeStyle = '#eafd986e'
  ctx.stroke(tufts[0])
  ctx.strokeStyle = '#344b1849'
  ctx.stroke(tufts[1])
  return picture
}

function crossing(ctx, s) {
  const y = stream(226, s.seed)
  const start = Math.floor(y - s.level - 6),
    end = Math.ceil(y + s.level + 6)
  const { stroke, oval } = paint(ctx)
  ctx.fillStyle = '#503523'
  ctx.fillRect(214, start, 24, end - start)
  for (let j = start; j < end; j += 3) {
    ctx.fillStyle = j % 2 ? '#c68750' : '#dfab6d'
    ctx.fillRect(214, j, 24, 2.7)
    stroke(215, j + 0.42, 237, j + 0.42, '#ffdf9b', 0.34)
    stroke(217 + (j % 9), j + 1.45, 226 + (j % 10), j + 1.4, '#945634', 0.25)
  }
  for (const x of [215, 237]) {
    stroke(x, start, x, end, '#533425', 1.35)
    for (let i = 0; i <= 4; i++) {
      const j = start + ((end - start) * i) / 4
      oval(x, j, 1.63, 1.33, '#603a21')
      oval(x, j - 0.95, 1.51, 1.05, '#ffc982')
    }
  }
}

// Cada amostra de desgaste colore uma área de borda irregular. O ruído
// permanece preso ao solo enquanto a câmera se move e a umidade varia.
function stains(s, left, top, w, h) {
  const layer = canvas(w, h),
    ctx = layer.getContext('2d')
  const pixels = ctx.createImageData(w, h),
    data = pixels.data
  const cover = new Float32Array(w * h),
    dampness = new Float32Array(w * h),
    sand = new Float32Array(w * h)
  for (const [key, value] of Object.entries({ ...s.wear, ...s.soil })) {
    const [i, j] = key.split(',').map(Number)
    const x = i * spacing + 4,
      y = j * spacing + 4
    if (x < left - 12 || y < top - 12 || x > left + w + 12 || y > top + h + 12) continue
    const explicit = typeof value === 'string'
    const worn = explicit ? 1.28 : value / 1000
    if (worn < 0.014) continue
    const wet = moisture(s, x, y)
    // As áreas de contato se sobrepõem. Somar os pesos evita uma trilha de discos separados.
    for (let dx = -12; dx < 12; dx++)
      for (let dy = -12; dy < 12; dy++) {
        const u = x + dx - left,
          v = y + dy - top
        if (u < 0 || v < 0 || u >= w || v >= h) continue
        const at = u + w * v
        const distance = (dx + 0.5) ** 2 + (dy + 0.5) ** 2
        const power = worn * 0.82 * Math.exp(-distance / 32)
        cover[at] += power
        dampness[at] += power * wet
        if (value === 'caminho') sand[at] += power * 22
      }
  }
  for (let i = 0; i < cover.length; i++) {
    const impact = cover[i]
    if (impact < 0.045) continue
    const x = left + (i % w),
      y = top + Math.floor(i / w)
    if (!s.tiles[tile(x, y)] || Math.abs(y - stream(x, s.seed)) <= s.level) continue
    const n = noise(x, y, s.seed + 77) - 0.5
    const wet = (dampness[i] / impact) ** 2
    const light = sand[i] / impact + n * 41
    const alpha = clamp((impact - 0.065) * (1.62 + n * 0.55), 0, 1)
    data[4 * i] = 193 + light - 100 * wet
    data[4 * i + 1] = 139 + light - 77 * wet
    data[4 * i + 2] = 86 + light - 41 * wet
    data[4 * i + 3] = Math.round(255 * alpha)
  }
  ctx.putImageData(pixels, 0, 0)
  return layer
}
function damp(s, left, top, w, h) {
  const layer = canvas(Math.ceil(w / spacing) + 1, Math.ceil(h / spacing) + 1),
    ctx = layer.getContext('2d')
  const image = ctx.createImageData(layer.width, layer.height)
  for (let j = 0; j < layer.height; j++)
    for (let i = 0; i < layer.width; i++) {
      const x = left + i * spacing,
        y = top + j * spacing,
        index = (j * layer.width + i) * 4
      if (!s.tiles[tile(x, y)] || Math.abs(y - stream(x, s.seed)) < s.level) continue
      const wet = moisture(s, x, y) - 0.32
      image.data.set(wet > 0 ? [9, 64, 45, wet * 112] : [241, 195, 83, -wet * 128], index)
    }
  ctx.putImageData(image, 0, 0)
  return layer
}

function cached(cache, id, limit, make) {
  if (cache.has(id)) return cache.get(id)
  if (cache.size >= limit) cache.delete(cache.keys().next().value)
  const image = make()
  cache.set(id, image)
  return image
}

export function landscape(ctx) {
  const field = new Map(),
    trees = new Map()
  const brush = paint(ctx)
  let floor, overlay, clouds
  function drawTree(o) {
    const picture = cached(trees, [o.species, o.stage, o.id % 7].join('-'), 104, () => {
      const bitmap = canvas(48 * 4, 50 * 4)
      const c = bitmap.getContext('2d')
      c.scale(4, 4)
      paint(c).plant({ ...o, x: 24, y: 46, id: o.id % 7 })
      return bitmap
    })
    ctx.drawImage(picture, o.x - 24, o.y - 46, 48, 50)
  }
  return function draw(map, state, focus, w, h, position, phase, rotation = 0) {
    const s = { ...map, ...state }
    const bounds = viewBounds(focus, w, h, rotation)
    const x0 = bounds.x,
      y0 = bounds.y
    const body = {
      ...s.body,
      ...position,
      sleepUntil: s.body.sleepUntil || s.plan?.kind === 'descanso',
      end: s.ended,
    }
    const sx = ctx.canvas.width / w,
      sy = ctx.canvas.height / h
    const c = Math.cos(rotation),
      sn = Math.sin(rotation)
    // O plano do mundo gira ao redor do foco; o vetor (x - foco) é levado
    // pelas mesmas fórmulas de public/view.js.
    const a = sx * c,
      b = -sy * sn,
      cc = sx * sn,
      d = sy * c
    ctx.save()
    ctx.setTransform(
      a,
      b,
      cc,
      d,
      ctx.canvas.width / 2 - (a * focus.x + cc * focus.y),
      ctx.canvas.height / 2 - (b * focus.x + d * focus.y),
    )
    ctx.imageSmoothingEnabled = true
    ctx.fillStyle = '#dce5d9'
    ctx.fillRect(x0 - 1, y0 - 1, bounds.width + 2, bounds.height + 2)
    const visible = (o) =>
      o.x > x0 - 26 && o.x < x0 + bounds.width + 26 && o.y > y0 - 14 && o.y < y0 + bounds.height + 48
    const left = Math.floor(x0 / 32) * 32,
      top = Math.floor(y0 / 32) * 32
    const width = Math.ceil(bounds.width) + 36,
      height = Math.ceil(bounds.height) + 36
    const view = [left, top, width, height].join(',')
    const age = Math.floor(s.t / 60)
    const revision = [view, s.seed, s.level, age, Object.keys(s.tiles).length].join('/')
    // Monte o recorte em coordenadas inteiras do mundo. Mova-o como uma única
    // imagem por frações de pixel, sem arredondar o deslocamento da câmera.
    if (!floor || floor.revision !== revision) {
      const image = canvas(width * density, height * density)
      const base = image.getContext('2d')
      for (let j = Math.floor(top / TILE); j * TILE < top + height; j++)
        for (let i = Math.floor(left / TILE); i * TILE < left + width; i++) {
          const key = i + ',' + j
          if (!s.tiles[key]) continue
          const x = i * TILE,
            y = j * TILE
          const patch = cached(field, [key, s.seed, s.level, age].join('/'), 100, () => meadow(s, x, y))
          base.drawImage(patch, (x - left) * density, (y - top) * density)
        }
      floor = { image, revision }
    }
    ctx.drawImage(floor.image, left, top, width, height)
    if (!overlay || overlay.view !== view || overlay.map !== map || overlay.level !== s.level) {
      overlay = {
        map,
        view,
        level: s.level,
        wet: damp(s, left, top, width, height),
        dirt: stains(s, left, top, width, height),
      }
    }
    ctx.drawImage(overlay.wet, left, top, overlay.wet.width * spacing, overlay.wet.height * spacing)
    ctx.drawImage(overlay.dirt, left, top)
    if (x0 < 240 && x0 + bounds.width > 212 && s.tiles[tile(226, stream(226, s.seed))]) crossing(ctx, s)
    const items = s.items.filter(visible)
    for (const o of items) brush.shadow(o)
    const objects = [...items, ...s.fauna.filter(visible)]
    if (!body.held) objects.push(body)
    // Os sprites continuam eretos: o chão gira sob eles, mas cada objeto é
    // desenhado em coordenadas de tela e ordenado pela profundidade da câmera.
    const turn = (o) => rotateToView(o.x - focus.x, o.y - focus.y, rotation)
    const depth = (o) => turn(o).y
    const placed = (o) => {
      const v = turn(o)
      return { ...o, x: focus.x + v.x, y: focus.y + v.y }
    }
    ctx.save()
    ctx.setTransform(
      sx,
      0,
      0,
      sy,
      ctx.canvas.width / 2 - sx * focus.x,
      ctx.canvas.height / 2 - sy * focus.y,
    )
    for (const o of objects.sort((a, b) => depth(a) - depth(b))) {
      const item = placed(o)
      if (o === body) brush.body(item, phase)
      else if (o.family) brush.animal(item, s.t)
      else if (o.type === 'arvore') drawTree(item)
      else brush.plant(item)
    }
    if (body.held) brush.body(placed(body), phase)
    ctx.restore()
    const step = 3
    if (!clouds || clouds.view !== view || clouds.time !== s.t || clouds.map !== map) {
      const p = shadowMap(s, Math.ceil(width / step), Math.ceil(height / step), left, top, step)
      const bitmap = canvas(p.width, p.height)
      bitmap.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0)
      clouds = { view, time: s.t, map, bitmap }
    }
    ctx.drawImage(clouds.bitmap, left, top, clouds.bitmap.width * step, clouds.bitmap.height * step)
    if (s.weather === 'Chuva')
      for (let i = 0; i < (bounds.width * bounds.height) / 265; i++) {
        const x = left + noise(i, 0, s.seed) * width
        const y = top + ((noise(i, 1, s.seed) * height + 73 * s.t) % height)
        brush.stroke(x + 1, y - 4, x, y, '#d6fcff8a', 0.28)
      }
    ctx.restore()
  }
}
