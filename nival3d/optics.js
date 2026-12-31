import * as T from 'three'

import { sensorWidth as width, sensorHeight as height } from './exposure.js'
const pixels = () => new Uint8Array(width * height * 4)
const quantize = value =>
  Math.round(255 * T.ColorManagement.workingToColorSpace(new T.Color(value, 0, 0), T.SRGBColorSpace).r)

// A câmera vê radiância e uma silhueta. Identificadores de rastreio só
// atravessam essa fronteira se houver pixels iluminados e sem oclusão.
function observe(rgb, mask, ids) {
  const regions = ids.map(() => ({
    count: 0,
    x: 0,
    y: 0,
    left: width,
    right: 0,
    top: height,
    bottom: 0,
    sum: [0, 0, 0],
  }))
  for (let i = 0; i < mask.length; i += 4) {
    const region = regions[mask[i] - 1]
    if (!region || rgb[i] + rgb[i + 1] + rgb[i + 2] < 5) continue
    const x = (i / 4) % width,
      y = height - 1 - Math.floor(i / 4 / width)
    region.count++
    region.x += x
    region.y += y
    region.left = Math.min(x, region.left)
    region.right = Math.max(x, region.right)
    region.top = Math.min(y, region.top)
    region.bottom = Math.max(y, region.bottom)
    for (let k = 0; k < 3; k++) region.sum[k] += rgb[i + k]
  }
  const targets = []
  for (const [i, r] of regions.entries()) {
    if (r.count < 3) continue
    targets.push({
      id: ids[i],
      pixels: r.count,
      x: Math.round(r.x / r.count),
      y: Math.round(r.y / r.count),
      width: r.right - r.left + 1,
      height: r.bottom - r.top + 1,
      rgb: r.sum.map(c => quantize(c / (r.count * 255))),
    })
  }
  return targets
}

// O sensor só faz exposições nos pontos de decisão. Usa os pixels da
// própria cena, com a direção da cabeça independente da câmera do jogador.
// O segundo passe desenha apenas as amostras no mesmo buffer de profundidade.
export class Optics {
  constructor(renderer) {
    this.renderer = renderer
    this.lens = new T.PerspectiveCamera(75, width / height, 0.052, 760)
    this.target = new T.WebGLRenderTarget(width, height, { depthBuffer: true })
    this.mask = new T.Scene()
    this.proxies = []
  }
  // O destino linear da câmera exige programas diferentes dos do
  // canvas. Preparar inclusive a gruta antes do primeiro deslocamento.
  async prepare(scene, pose, objects, body) {
    const prior = this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(this.target)
    try {
      await this.renderer.compileAsync(scene, this.lens)
    } finally {
      this.renderer.setRenderTarget(prior)
    }
    await this.frame(scene, pose, objects, { body, tilt: -0.69 })
  }
  frame(scene, pose, objects, { body, tilt = -0.045, pan = 0 } = {}) {
    if (this.busy) throw new Error('O sensor ainda está lendo a imagem anterior.')
    const { renderer, lens, target, mask, proxies } = this
    const point = pose.center
    lens.position.set(point.x, point.y + 0.66, point.z)
    const direction = new T.Vector3(0, 0, 1).applyQuaternion(pose.orientation)
    const yaw = pose.heading + (pose.gaze ?? 0) + pan,
      pitch = Math.asin(direction.y) + tilt
    direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    lens.lookAt(direction.add(lens.position))
    const prior = renderer.getRenderTarget(),
      clear = renderer.autoClear
    const alpha = renderer.getClearAlpha(),
      background = renderer.getClearColor(new T.Color())
    const visible = body?.visible,
      shadow = renderer.shadowMap
    const { autoUpdate, needsUpdate } = shadow
    const ids = []
    const rgba = pixels(),
      labels = pixels()
    let image, stencil
    const read = data => renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, data)
    try {
      if (body) body.visible = false
      shadow.autoUpdate = shadow.needsUpdate = false
      renderer.setRenderTarget(target)
      renderer.autoClear = true
      renderer.render(scene, lens)
      image = read(rgba)
      mask.clear()
      scene.traverseVisible(object => {
        const id = objects.get(object)
        if (id == null || !object.isMesh || !object.material.visible || !object.layers.test(lens.layers)) return
        const index = ids.length
        if (index >= 255) throw new RangeError('Excesso de alvos na mesma exposição.')
        ids.push(id)
        if (!proxies[index]) {
          const material = new T.MeshBasicMaterial({ toneMapped: false, fog: false })
          material.color.setRGB((index + 1) / 255, 0, 0)
          const proxy = new T.Mesh(object.geometry, material)
          proxy.matrixAutoUpdate = false
          proxies.push(proxy)
        }
        const proxy = proxies[index]
        proxy.geometry = object.geometry
        proxy.matrix.copy(object.matrixWorld)
        proxy.matrixWorldNeedsUpdate = true
        mask.add(proxy)
      })
      renderer.autoClear = false
      renderer.setClearColor(0, 0)
      renderer.clear(true, false, false)
      renderer.render(mask, lens)
      stencil = read(labels)
    } finally {
      if (body) body.visible = visible
      shadow.autoUpdate = autoUpdate
      shadow.needsUpdate = needsUpdate
      renderer.autoClear = clear
      renderer.setClearColor(background, alpha)
      renderer.setRenderTarget(prior)
    }
    this.busy = true
    const origin = { x: point.x, y: point.y, z: point.z }
    return Promise.all([image, stencil])
      .then(() => ({
        origin,
        width,
        height,
        rgba,
        targets: observe(rgba, labels, ids),
      }))
      .finally(() => {
        this.busy = false
      })
  }
  dispose() {
    this.target.dispose()
    this.mask.clear()
    for (const proxy of this.proxies) proxy.material.dispose()
    this.proxies.length = 0
  }
}

// Três telêmetros horizontais independentes da iluminação e da visão RGB.
// A leitura de inclinação usa a orientação do chassi em relação à gravidade.
export function telemetry(pose, ground, blockers) {
  const p = pose.center
  function beam(offset) {
    const a = pose.heading + offset,
      dx = Math.sin(a),
      dz = Math.cos(a),
      y = p.y + 0.38
    let range = 4
    for (const rock of blockers) {
      if (y > rock.top || y < (rock.bottom ?? rock.top - 2 * rock.radius)) continue
      const x = rock.x - p.x,
        z = rock.z - p.z
      const projection = x * dx + z * dz
      const d = rock.radius ** 2 - (x * dz - z * dx) ** 2
      if (d >= 0 && projection >= 0) range = Math.min(range, Math.max(0, projection - Math.sqrt(d)))
    }
    for (let d = 0.04; d < range; d += 0.04) {
      if (ground.air(p.x + d * dx, y, p.z + d * dz) <= 0) return Math.round(d * 100)
    }
    return range < 4 ? Math.round(range * 100) : null
  }
  const direction = new T.Vector3(0, 0, 1).applyQuaternion(pose.orientation)
  return {
    leftCm: beam(0.6),
    frontCm: beam(0),
    rightCm: beam(-0.6),
    slopeDegrees: Math.round(T.MathUtils.radToDeg(Math.asin(direction.y))),
  }
}
