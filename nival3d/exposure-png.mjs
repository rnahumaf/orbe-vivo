import { Buffer } from 'node:buffer'
import { crc32, deflateSync } from 'node:zlib'
import { rawPrefix, sensorWidth, sensorHeight, validRaw } from './exposure.js'

function chunk(name, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length)
  out.write(name, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, -4)), 8 + data.length)
  return out
}

// O navegador não escolhe o formato enviado ao provedor. Para uma leitura
// RGB, construir um PNG pequeno, sem metadados e com dimensões fixas.
export function visorImage(image) {
  if (!validRaw(image)) return image
  const rgb = Buffer.from(image.slice(rawPrefix.length), 'base64')
  const stride = sensorWidth * 3
  const scan = Buffer.alloc((stride + 1) * sensorHeight)
  for (let y = 0; y < sensorHeight; y++) {
    // Byte de filtro zero no início de cada linha.
    rgb.copy(scan, 1 + y * (stride + 1), y * stride, (y + 1) * stride)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(sensorWidth)
  header.writeUInt32BE(sensorHeight, 4)
  header[8] = 8
  header[9] = 2
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(scan, { level: 1 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
  return 'data:image/png;base64,' + png.toString('base64')
}
