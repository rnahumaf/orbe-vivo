import { noise, UNIT } from './land.js'
import { local } from './planet.js'

// O custo da forma acompanha a silhueta em pixels CSS. Até a última
// faixa ainda desenha um polígono, inclusive além da janela de simulação.
export function detail(pixels, distance = 0) {
  if (pixels < 9 || distance > 36 * UNIT) return 0
  if (pixels < 29 || distance > 15 * UNIT) return 1
  if (pixels < 64 || distance > 6 * UNIT) return 2
  return 3
}

const d = Math.SQRT1_2
const axis = [0, d, 1, d, 0, -d, -1, -d]

export function projection(center, width, scale, horizon, anchor, sector, focal = 0) {
  const cos = axis[(sector + 2) % 8], sin = axis[sector]
  const depth = anchor - horizon
  return (point) => {
    const q = local(center, point)
    const dx = q.x - center.x, dy = q.y - center.y
    const forward = dx * sin - dy * cos, right = dx * cos + dy * sin
    const range = Math.sqrt(dx * dx + dy * dy)
    if (focal) {
      if (forward < 1) return null
      const size = focal / forward
      return { x: width / 2 + right * size, y: horizon + 10 * size, size, range }
    }
    const distance = -forward * scale * 0.74
    const ratio = distance < 0 ? depth / (depth - distance) : 1 + distance / (depth * 2)
    return { x: width / 2 + right * scale * ratio,
      y: anchor + distance * Math.min(1, ratio), size: scale * ratio, range }
  }
}

// Três malhas esparsas de pedra inerte. As posições ficam ancoradas no
// terreno, independem da chave planetária e não indicam recursos ocultos.
export function scree() {
  const grids = [[13, 12, 1.8], [53, 10, 5.4], [174, 8, 11]].map(([step, n, size]) =>
    ({ step, n, size, points: [] }))
  return (center, project, width, height, draw) => {
    for (const grid of grids) {
      const { step, n, size, points } = grid
      const x = Math.floor(center.x / step), y = Math.floor(center.y / step)
      if (x !== grid.x || y !== grid.y) {
        grid.x = x
        grid.y = y
        points.length = 0
        for (let i = x - n; i <= x + n; i++) for (let j = y - n; j <= y + n; j++) {
          if (noise(i, j, step + 3) < 0.43) continue
          points.push({ x: (i + noise(i, j, 4)) * step, y: (j + noise(i, j, 7)) * step,
            width: size * (0.22 + noise(i, j, 39) ** 3) })
        }
      }
    }
    for (let index = grids.length - 1; index >= 0; index--) for (const rock of grids[index].points) {
      const p = project(rock)
      if (!p || p.y > height + 20 || p.x < -48 || p.x > width + 48) continue
      const span = Math.max(1.2, Math.min(85, p.size * rock.width))
      if (p.x < -span || p.x > width + span) continue
      draw(p.x, p.y, span, detail(span, p.range))
    }
  }
}
