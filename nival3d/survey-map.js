import { bounds, depth, width, xAt, zAt, boreStep, spacing } from './subsoil.js'
import { cutCount } from './deposits.js'
import { clamp } from './valley.js'

const scale = 720 / (bounds.right - bounds.left)
const px = (x) => (x - bounds.left) * scale
const py = (z) => (z - bounds.back) * scale

function channels(ctx, { ground, water }) {
  if (!ground.works.length) return
  ctx.save()
  for (const cut of ground.works) {
    const tunnel = cut.modo === 'tunel'
    ctx.setLineDash(tunnel ? [6, 9] : [])
    ctx.lineWidth = tunnel ? 9 : cut.largura * scale
    ctx.strokeStyle = tunnel ? '#1e2534dc' : '#754e33b3'
    ctx.beginPath()
    ctx.moveTo(px(cut.x1), py(cut.z1))
    ctx.lineTo(px(cut.x2), py(cut.z2))
    ctx.stroke()
  }
  ctx.setLineDash([])
  const size = spacing * scale
  if (ground.works.length) {
    ctx.fillStyle = '#2d6885'
    for (const n of water.shore) {
      const x = xAt(n % width), z = zAt(Math.floor(n / width))
      if (ground.topAt(x, z) < water.source.head)
        ctx.fillRect(px(x) - size / 2, py(z) - size / 2, size + 0.6, size + 0.6)
    }
  }
  let current, strongest = 0
  for (const c of water.cells) {
    if (c.h < 0.0005) continue
    ctx.fillStyle = c.h < 0.08 ? '#41b6bd' : c.h < 0.32 ? '#178aa5' : '#226684'
    ctx.fillRect(px(c.x) - size / 2, py(c.z) - size / 2, size + 0.6, size + 0.6)
    const flow = Math.hypot(c.vx, c.vz)
    if (flow > strongest && c.x >= 3 && !c.canyon) {
      current = c
      strongest = flow
    }
  }
  if (current && water.report().direcao) {
    ctx.translate(px(current.x), py(current.z))
    ctx.rotate(Math.atan2(current.vz, current.vx))
    ctx.beginPath()
    ctx.moveTo(-19, 0)
    ctx.lineTo(17, 0)
    ctx.moveTo(7, -9)
    ctx.lineTo(17, 0)
    ctx.lineTo(7, 9)
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#103949'
    ctx.lineWidth = 9
    ctx.stroke()
    ctx.strokeStyle = '#a8ffec'
    ctx.lineWidth = 5
    ctx.stroke()
  }
  ctx.restore()
}

// Uma carta hipsométrica da superfície. O mapa só revela a galeria
// onde há cortes confirmados e a trilha que as rodas já percorreram.
function relief(land) {
  const base = document.createElement('canvas')
  base.width = width
  base.height = depth
  const ctx = base.getContext('2d')
  const image = ctx.createImageData(width, depth)
  const columns = land.geology.columns
  for (let k = 0; k < depth; k++) {
    for (let i = 0; i < width; i++) {
      const n = i + k * width
      const { height, slope, damp } = columns[n]
      const west = columns[i ? n - 1 : n].height
      const north = columns[k ? n - width : n].height
      const contour = Math.floor(height) !== Math.floor(north) || Math.floor(height) !== Math.floor(west)
      const shade = clamp(0.98 + (2 * height - west - north) * 0.91, 0.51, 1.38) * (contour ? 0.78 : 1)
      const h = clamp(height * 0.24, -0.72, 1)
      const water = xAt(i) < 3.8 && height < 0
      const color = water
        ? [47, 101, 129]
        : slope > 1.18
          ? [106, 91, 76]
          : [157 + 46 * h - 60 * damp, 130 + 53 * h - 9 * damp, 96 + 68 * h - 14 * damp]
      for (let c = 0; c < 3; c++) image.data[n * 4 + c] = color[c] * shade
      image.data[n * 4 + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return base
}

export function surveyMap(canvas, land, soil, collector, trail = []) {
  const ctx = canvas.getContext('2d')
  let base
  function trace({ x, z }) {
    const last = trail.at(-1)
    if (last && Math.hypot(x - last.x, z - last.z) < 0.24) return
    trail.push({ x, z, start: !last || Math.hypot(x - last.x, z - last.z) > 2 })
    if (trail.length > 4096) {
      const old = trail.splice(0, 2048)
      trail.unshift(...old.filter((p, i) => p.start || i % 2 === 0))
    }
  }
  function label(text, x, y) {
    ctx.font = '600 26px "Segoe UI",sans-serif'
    ctx.lineWidth = 6
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#141620aa'
    ctx.strokeText(text, x, y)
    ctx.fillStyle = '#fffdf0'
    ctx.fillText(text, x, y)
  }
  function draw({ center, heading }) {
    base ??= relief(land)
    ctx.drawImage(base, 0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#362a2866'
    for (const rock of land.blockers) {
      ctx.beginPath()
      ctx.arc(px(rock.x), py(rock.z), rock.radius * scale, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.lineCap = 'round'
    channels(ctx, soil)
    ctx.beginPath()
    for (let i = 0; i < cutCount; i++) {
      const point = boreStep(i)
      if (!soil.has(point)) break
      ctx.lineTo(px(point.x), py(point.z))
    }
    ctx.strokeStyle = '#1f2332bc'
    ctx.lineWidth = 18
    ctx.stroke()
    ctx.beginPath()
    for (const p of trail) p.start ? ctx.moveTo(px(p.x), py(p.z)) : ctx.lineTo(px(p.x), py(p.z))
    ctx.lineTo(px(center.x), py(center.z))
    ctx.strokeStyle = '#fff5da'
    ctx.lineWidth = 4
    ctx.setLineDash([7, 8])
    ctx.stroke()
    ctx.setLineDash([])
    for (const [, x, , z] of collector.lab.placed ?? []) {
      ctx.fillStyle = '#ffca79'
      ctx.strokeStyle = '#402d24'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(px(x), py(z), 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.fillStyle = '#fff5da'
    ctx.fillRect(px(0) - 11, py(0) - 11, 22, 22)
    label('Cápsula', px(0) + 18, py(0) + 29)
    label('Lago', 15, 75)
    label('Cânion', 294, 79)
    label('N ↑', 654, 38)
    label('5 m', 624, 397)
    ctx.fillRect(577, 405, 5 * scale, 4)
    const x = px(center.x),
      y = py(center.z)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-heading)
    ctx.beginPath()
    ctx.moveTo(0, 21)
    ctx.lineTo(-14, -12)
    ctx.lineTo(0, -6)
    ctx.lineTo(14, -12)
    ctx.closePath()
    ctx.fillStyle = '#8affda'
    ctx.strokeStyle = '#12272a'
    ctx.lineWidth = 4
    ctx.fill()
    ctx.stroke()
    ctx.restore()
    label('Orbe', x > 589 ? x - 96 : x + 20, y < 52 || (soil.water.hasPath && y < 190) ? y + 33 : y - 18)
  }
  return { trace, draw }
}
