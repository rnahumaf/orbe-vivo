import { deflateSync, inflateSync, crc32 } from 'node:zlib'
import { render } from '../public/pixels.js'

const prefix = 'data:image/png;base64,'
const minSide = 280
const maxSide = 1568

function uint(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(type, body) {
  const v = Buffer.concat([Buffer.from(type), body])
  return Buffer.concat([uint(body.length), v, uint(crc32(v))])
}
export function png({ width, height, data }) {
  const rows = []
  for (let j = 0; j < height; j++)
    rows.push(Buffer.from([0]), Buffer.from(data.subarray(j * width * 4, (j + 1) * width * 4)))
  const info = Buffer.concat([uint(width), uint(height), Buffer.from([8, 6, 0, 0, 0])])
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', info),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64')
}
// Jev mede o PNG recebido, não a resolução lógica do mapa. Adapte somente
// os pixels já visíveis, sem consultar o mundo para completar as bordas.
// https://docs.typesafe.ai/images#limits
export function forJev({ width, height, data }) {
  const scale = width === 160 && height === 144 ? 2 : 1
  const w = Math.max(minSide, width * scale)
  const h = Math.max(minSide, height * scale)
  if (w > maxSide || h > maxSide || width * height * 4 !== data.length)
    throw new Error('Dimensões inválidas no registro visual.')
  const left = Math.floor((w - width * scale) / 2)
  const top = Math.floor((h - height * scale) / 2)
  const pixels = Buffer.alloc(w * h * 4, Buffer.from([32, 62, 54, 255]))
  for (let y = 0; y < height; y++) {
    const start = ((top + y * scale) * w + left) * 4
    const row = data.subarray(y * width * 4, (y + 1) * width * 4)
    if (scale === 1) pixels.set(row, start)
    else {
      for (let x = 0; x < width; x++) {
        const color = row.subarray(4 * x, 4 * x + 4)
        pixels.set(color, start + 8 * x)
        pixels.set(color, start + 8 * x + 4)
      }
      pixels.copyWithin(start + w * 4, start, start + width * 8)
    }
  }
  return prefix + png({ width: w, height: h, data: pixels })
}

// Apenas o formato produzido pelo gravador local v1 (RGBA8, filtro zero,
// um bloco IDAT). O registro e seu hash permanecem inalterados.
export function recalledForJev(picture) {
  const url = picture.image_url.url
  const bytes = Buffer.from(url.slice(prefix.length), 'base64')
  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  if (width >= minSide && height >= minSide && width <= maxSide && height <= maxSide) return picture
  const oldFormat = (width === 160 && height === 144) || (width === 256 && height === 240)
  if (!oldFormat || bytes[24] !== 8 || bytes[25] !== 6 || bytes.toString('ascii', 37, 41) !== 'IDAT')
    throw new Error('Formato de lembrança visual incompatível.')
  const stride = 1 + 4 * width
  const rows = inflateSync(bytes.subarray(41, 41 + bytes.readUInt32BE(33)), {
    maxOutputLength: stride * height,
  })
  const data = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    if (rows.length !== stride * height || rows[y * stride] !== 0)
      throw new Error('Registro visual inválido.')
    rows.copy(data, y * width * 4, y * stride + 1, (y + 1) * stride)
  }
  return { type: 'image_url', image_url: { url: forJev({ width, height, data }) } }
}

export function image(s, mode = 'sensor') {
  const path = mode === 'path'
  let center = s.body
  if (path) {
    const span = (axis) => {
      const points = s.route.map((point) => point[axis])
      return (Math.min(...points) + Math.max(...points)) / 2
    }
    center = { x: span('x'), y: span('y') }
  }
  return forJev(render(s, mode, path ? 256 : 160, path ? 240 : 144, center))
}
