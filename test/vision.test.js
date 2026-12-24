import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { render } from '../public/pixels.js'
import { image, png, recalledForJev } from '../src/png.js'
import { create } from '../src/world.js'
import { requestDecision } from '../src/mind.js'

function decode(url) {
  const b = Buffer.from(url.split(',')[1], 'base64')
  const width = b.readUInt32BE(16),
    height = b.readUInt32BE(20)
  const raw = inflateSync(b.subarray(41, 41 + b.readUInt32BE(33)))
  assert.equal(raw.length, (width * 4 + 1) * height)
  return { width, height, pixel: (x, y) => raw.readUInt32BE((width * 4 + 1) * y + 1 + 4 * x) }
}

test('O Jev recebe o campo visual inteiro em 320 × 288 sem pixels de fora do campo', () => {
  const s = create(123)
  const source = Buffer.from(render(s, 'sensor', 160, 144).data)
  const sent = decode(requestDecision(s).body.state[1].image_url.url)
  assert.deepEqual([sent.width, sent.height], [320, 288])
  for (let y = 0; y < sent.height; y++)
    for (let x = 0; x < sent.width; x++) {
      assert.equal(sent.pixel(x, y), source.readUInt32BE(4 * (Math.floor(y / 2) * 160 + Math.floor(x / 2))))
    }
})
test('O mapa de percurso usa só margem opaca e preserva cada pixel do traçado', () => {
  const s = create(41)
  s.route = [
    { x: 150, y: 171, leg: 1 },
    { x: 170, y: 171, leg: 1 },
  ]
  const source = Buffer.from(render(s, 'path', 256, 240).data)
  const sent = decode(image(s, 'path'))
  assert.deepEqual([sent.width, sent.height], [280, 280])
  for (let y = 0; y < 280; y++)
    for (let x = 0; x < 280; x++) {
      const border = x < 12 || x >= 268 || y < 20 || y >= 260
      assert.equal(sent.pixel(x, y), border ? 0x203e36ff : source.readUInt32BE(4 * ((y - 20) * 256 + x - 12)))
    }
})
test('Memórias antigas são convertidas no envio sem alterar o original nem redimensionar duas vezes', () => {
  const s = create(99)
  s.route = [{ x: 160, y: 171, leg: 1 }]
  for (const [mode, w, h] of [
    ['sensor', 160, 144],
    ['path', 256, 240],
  ]) {
    const url = 'data:image/png;base64,' + png(render(s, mode, w, h))
    const picture = { type: 'image_url', image_url: { url } }
    s.recalled = { agora: { hora: '08:00:00' }, picture }
    const current = requestDecision(s).body.state[3]
    assert.equal(current.image_url.url, image(s, mode))
    assert.equal(picture.image_url.url, url)
    assert.equal(recalledForJev(current), current)
  }
})
