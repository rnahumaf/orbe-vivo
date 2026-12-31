import * as T from 'three'

export const tau = Math.PI * 2
import { grainPixels, detail, mix, noise, shore, smooth } from './shore.js'
export { clamp, detail, mix, noise, random, shore, smooth } from './shore.js'

// Metros, Y para cima. A antiga trilha só delimita a faixa de areia da margem.
export const mineral = new T.Vector3(5.25, 0, -6.85)
const bankLine = new T.CatmullRomCurve3(
  [
    [-2.8, 0, 2.5],
    [-1.9, 0, 1.1],
    [0, 0, 0],
    [1.45, 0, -0.85],
    [2.15, 0, -2.33],
    [2.24, 0, -4.55],
    [3.02, 0, -5.73],
    [4.1, 0, -6.35],
  ].map(p => new T.Vector3(...p)),
)
const path = Array.from({ length: 81 }, (_, i) => bankLine.getPointAt(i / 80))

// As amostras da trilha também delimitam a faixa livre de pedras.
export function trailDistance(x, z) {
  if (x < -6 || x > 7 || z > 6 || z < -9) return 10
  let d = 100
  for (const p of path) d = Math.min(d, (x - p.x) ** 2 + (z - p.z) ** 2)
  return Math.sqrt(d)
}

export function height(x, z, track = trailDistance(x, z)) {
  const coast = shore(x, z)
  const rough = smooth(0.55, 2.2, track)
  const variation = detail(x * 0.42 + 10, z * 0.42, 5)
  const bank = 0.28 + 0.055 * variation + 0.038 * Math.sin(z * 1.4) + 0.07 * Math.sin(x * 1.5)
  const slope = smooth(4.6, 17, coast) * (1.7 + 1.7 * detail(0.14 * x, 0.14 * z))
  const ridge = smooth(7, 28, coast) * 2.6
  const foothills = smooth(-6, 6, x) * 0.64 + 0.08
  const land = bank + rough * (0.09 + variation * 0.21 + (slope + ridge) * foothills + 0.049 * noise(x * 5, z * 5))
  return mix(0.21 * coast - 0.013, land, 1 - rough * (1 - smooth(0, 1.45, coast)))
}
mineral.y = height(mineral.x, mineral.z)

export function mesh(geometry, material, parent) {
  const part = new T.Mesh(geometry, material)
  parent.add(part)
  return part
}

export function geometry(vertices, indices, uvs, colors) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  if (colors) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  if (uvs) geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export async function materials(renderer) {
  const loader = new T.TextureLoader()
  const textures = {}
  await Promise.all(
    Object.entries({
      gravel: '/materials/brown_mud_rocks_01.jpg',
      soil: '/materials/sandy_gravel_Diffuse.jpg',
      sandNormal: '/materials/sandy_gravel_nor_gl.jpg',
      sandArm: '/materials/sandy_gravel_arm.jpg',
      stone: 'assets/rock_face_03_diff_1k.jpg',
      rockNormal: 'assets/rock_face_03_nor_gl_1k.jpg',
      rockArm: 'assets/rock_face_03_arm_1k.jpg',
      moon: 'assets/lroc_color_2k.jpg',
    }).map(async ([key, file]) => {
      const map = await loader.loadAsync(file)
      if (['soil', 'gravel', 'stone'].includes(key)) map.colorSpace = T.SRGBColorSpace
      map.wrapS = map.wrapT = T.RepeatWrapping
      map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
      textures[key] = map
    }),
  )
  const pixels = grainPixels()
  const grains = new T.DataTexture(pixels, 256, 256)
  grains.wrapS = grains.wrapT = T.RepeatWrapping
  grains.minFilter = T.LinearMipmapLinearFilter
  grains.magFilter = T.LinearFilter
  grains.generateMipmaps = true
  grains.needsUpdate = true
  return { ...textures, grains }
}
