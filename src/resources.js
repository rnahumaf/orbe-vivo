import { natural } from '../public/relief.js'
import { noise, TILE } from '../public/land.js'
import { createHmac, randomBytes } from 'node:crypto'

// Só o servidor conhece a chave. A textura pode ser reproduzida pelo cliente
// sem revelar a sequência de jazidas, de escavações ou de tempestades.
export const worldKey = () => randomBytes(32).toString('hex')
export function draw(s, domain, x, y, layer = 0) {
  const bytes = createHmac('sha256', s.worldKey)
    .update([domain, x, y, layer].join('/')).digest()
  return bytes.readUInt32LE(0) / 2 ** 32
}

// Unidades litológicas contíguas. A textura pública só sugere tendências.
// A presença de jazidas depende do sorteio privado de cada região.
export function geology(s, tx, ty) {
  const x = Math.floor(tx / 9), y = Math.floor(ty / 9)
  const basalt = noise(x, y, s.seed + 531)
  const low = 0.5 - natural(s, (tx + 0.5) * TILE, (ty + 0.5) * TILE) / 57
  const basin = 0.56 * noise(Math.floor(tx / 14), Math.floor(ty / 14), s.seed + 371) + 0.44 * low
  return { basalt, basin, industry: 0.52 * basalt + 0.48 * draw(s, 'distrito', x, y) }
}

// Probabilidades por região de 6 m × 6 m. Veios de platina são ainda mais
// raros que os refúgios vegetais. A descoberta não depende de quem chegou.
export function deposit(s, tx, ty) {
  const n = draw(s, 'superficie', tx, ty)
  const { basalt, basin } = geology(s, tx, ty)
  const metal = (0.1 + 1.8 * basalt) / 32000, refuge = (0.1 + 1.8 * basin) / 6000
  if (n < metal) return 'platina'
  if (n < metal + refuge)
    return ['grama', 'planta', 'broto'][Math.floor(draw(s, 'especie', tx, ty) * 3)]
  if (n < metal + refuge + (0.1 + 1.8 * basin) / 2000) return 'agua'
  return null
}
