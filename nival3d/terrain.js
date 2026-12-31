import * as T from 'three'
import { detail, geometry, mesh, mineral, noise, random, shore, smooth, tau, trailDistance } from './valley.js'
import { stoneAt, surface } from './subsoil.js'
import { landscape } from './landscape.js'
import { body } from './navigation.js'
import { Geology } from './geology.js'
import { offset } from './earthworks.js'

function shape(seed, complexity) {
  const geo = new T.IcosahedronGeometry(1, complexity)
  const { position, uv } = geo.attributes
  const colors = []
  const p = new T.Vector3()
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    const field = detail(p.x * 1.6 + p.y + seed, p.z * 1.77 + p.y * 0.63, 4)
    const r = (1 + field * 0.21) * (1 + 0.14 * (1 - Math.abs(p.y)))
    p.multiplyScalar(r)
    p.y = Math.min(p.y, 0.66 + p.x * 0.13 + field * 0.16)
    p.x += 0.17 * p.y
    position.setXYZ(i, p.x, p.y, p.z)
    const ao = 0.51 + smooth(-0.55, 0.5, p.y) * 0.46 + 0.09 * field
    colors.push(ao, ao, ao)
    uv.setXY(i, uv.getX(i) * 2, uv.getY(i))
  }
  geo.computeVertexNormals()
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return geo
}

function boulders(scene, maps, rng, geology) {
  const groups = Array.from({ length: 9 }, () => [])
  const placements = []
  const nearby = []
  function place(x, z, size, layer, stretch = 1) {
    const far = x < -7 || x > 11 || z < -14 || z > 6
    const n =
      layer === 0
        ? 0
        : far
          ? 7 + Math.floor(rng() * 2)
          : layer === 1
            ? 1 + Math.floor(rng() * 3)
            : 4 + Math.floor(rng() * 3)
    // Soltar cascalho decorativo em cima de uma entrada escavável o
    // deixaria suspenso no ar quando o orbe removesse a primeira camada.
    if (x > 8.8 && x < 11.7 && Math.abs(z + 6) < 1.32) return
    const stone = stoneAt(x, z, size, stretch)
    const sample = geology.clast(x, z, stone.size)
    stone.stretch *= sample.aspect / 0.87
    stone.tint = sample.tint
    groups[n].push(stone)
    if (stone.size > 0.075) placements.push(stone)
  }
  // O orbe contorna este afloramento antes de alcançar o cristal.
  place(3.54, -3.42, 0.83, 2, 0.67)
  place(3.99, -3.05, 0.62, 2, 0.65)
  place(-1.42, 0.58, 0.64, 2, 0.76)
  place(-1.37, -1.8, 0.37, 2, 0.93)
  place(2.13, 1.1, 0.85, 2, 0.62)
  for (let i = 0; i < 14; i++) {
    const a = rng() * tau
    place(mineral.x + Math.cos(a) * 0.77, mineral.z + Math.sin(a) * 0.64, 0.12 + rng() * 0.31, 2, 0.86)
  }
  for (let i = 0; i < 910; i++) {
    const x = rng() * 24 - 8,
      z = rng() * 26 - 18
    const coast = shore(x, z)
    if (coast < -1.3) continue
    const t = trailDistance(x, z)
    let size = 0.065 + Math.pow(rng(), 3) * (0.65 + 0.25 * Math.max(0, x - 5))
    if (t < size * 1.35 + 0.78 || Math.hypot(x - mineral.x, z - mineral.z) < 1.3) continue
    if (x < 5 && x > -2 && z > -9 && z < 4) size *= 0.66
    place(x, z, size, size > 0.38 ? 2 : 1, 0.27 + rng() * 0.69)
  }
  for (let i = 0; i < 600; i++) {
    const a = rng() * tau,
      d = 12 + 35 * rng()
    const x = d * Math.cos(a),
      z = d * Math.sin(a)
    const coast = shore(x, z)
    if (coast < -1) continue
    const size = Math.min(0.56 + rng() * 0.095 * d, 0.45 + Math.max(0, coast) * 0.85)
    place(x, z, size, 1, 0.28 + rng() * 0.53)
  }
  for (let i = 0; i < 255; i++) {
    const x = -45 + rng() * 41
    const z = -37.5 + rng() * 4.6
    place(x, z, 0.18 + rng() ** 2 * 1.52, 1, 0.28 + rng() * 0.59)
  }
  for (let i = 0; i < 2900; i++) {
    const x = -3 + rng() * 11,
      z = -9 + rng() * 12
    if (shore(x, z) < -0.12) continue
    const onTrail = trailDistance(x, z) < 0.75
    place(x, z, 0.007 + rng() ** 3 * (onTrail ? 0.021 : 0.079), 0, 0.32 + rng() * 0.41)
  }
  // Fragmentos no pé da escarpa e junto às paredes da ravina. Usar o
  // lote de seixos, sem ocupar a passagem transitável ou a frente de corte.
  for (let i = 0; i < 1150; i++) {
    const x = 5.3 + rng() * 5.4, z = -13.5 + rng() * 13.1
    const { height, slope } = geology.at(x, z)
    if (height > 0.13 || slope > 1.1 || (slope < 0.26 && rng() < 0.7)) continue
    place(x, z, 0.036 + 0.091 * rng(), 0, 0.44 + rng() * 0.36)
  }
  const material = new T.MeshStandardMaterial({
    map: maps.stone,
    normalMap: maps.rockNormal,
    roughnessMap: maps.rockArm,
    normalScale: new T.Vector2(1.33, 1.33),
    vertexColors: true,
    roughness: 0.83,
  })
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      float grain = texture2D(map, vMapUv * 4.7).r;
      diffuseColor.rgb *= .56 + 1.48 * min(grain,.56);
    `,
    )
  }
  const pebble = new T.MeshStandardMaterial({ roughness: 0.87, vertexColors: true })
  const obj = new T.Object3D(),
    color = new T.Color()
  for (const [g, list] of groups.entries()) {
    const geo = shape(17 * g, g === 0 ? 0 : g > 3 && g <= 6 ? 3 : 1)
    // Uma pedra no horizonte não deve obrigar a GPU a desenhar todas
    // as instâncias atrás da câmera. Conservar a ordem do gerador aleatório.
    const sizeOfCell = g < 7 ? 10 : 22
    const key = stone => Math.floor(stone.x / sizeOfCell) + Math.floor(stone.z / sizeOfCell) * 64
    const groupsByCell = new Map()
    for (const stone of list) {
      const id = key(stone)
      groupsByCell.set(id, (groupsByCell.get(id) ?? 0) + 1)
    }
    for (const [id, count] of groupsByCell) {
      const batch = new T.InstancedMesh(geo, g ? material : pebble, count)
      batch.count = 0
      batch.castShadow = g !== 0 && g < 7
      batch.receiveShadow = g < 7
      batch.renderOrder = g >= 7 ? 3 : 0
      scene.add(batch)
      groupsByCell.set(id, batch)
    }
    for (const stone of list) {
      const batch = groupsByCell.get(key(stone)),
        i = batch.count++
      const { x, y, z, size, stretch } = stone
      obj.position.set(x, y + size * 0.054, z)
      obj.rotation.set(0.46 * (rng() - 0.5), rng() * tau, 0.53 * (rng() - 0.5), 'YXZ')
      obj.scale.set(size, size * stretch, size * (0.53 + rng() * 0.58))
      obj.updateMatrix()
      batch.setMatrixAt(i, obj.matrix)
      if (x > -4 && x < 26 && z > -14 && z < 4) nearby.push({ stone, batch, i })
      const light = (0.58 + 0.77 * rng()) * (y < 0.15 ? 0.62 : 1)
      const grain = 0.8 + 0.4 * rng()
      batch.setColorAt(i, color.set(stone.tint).multiplyScalar(light * grain * (g ? 4.5 : 0.85)))
    }
  }
  return { placements, nearby }
}

function plumes(scene, rng, clock, geology) {
  const roots = []
  const p = [],
    idx = [],
    colors = [],
    uvs = []
  for (let i = 0; i < 780; i++) {
    const x = -4 + rng() * 14,
      z = -12 + rng() * 15
    const y = surface(x, z)
    if (
      (x > 8 && Math.abs(z + 6) < 1.75) ||
      (x > 5 && z < -2 && z > -4.15) ||
      y < 0.04 ||
      trailDistance(x, z) < 1.02 ||
      noise(x, z) < -0.21
    )
      continue
    const { slope, damp, mantle, shoreBand } = geology.at(x, z)
    if (slope > 0.58 || mantle < 0.09 || rng() > 0.33 + damp + 0.38 * shoreBand) continue
    const scale = (0.13 + 0.28 * rng()) * (0.86 + 1.35 * damp + 0.32 * shoreBand)
    roots.push({ x, z, y, first: p.length / 3 })
    const tip = new T.Color(0xcba461).lerp(new T.Color(0x699658), Math.min(1, damp + 0.36 * shoreBand + 0.3 * rng()))
    for (let j = 0; j < 26; j++) {
      const a = j * 2.4
      const dx = Math.sin(a),
        dz = Math.cos(a)
      const top = (0.48 + rng() * 0.57) * scale,
        spread = (0.23 + rng() * 0.64) * scale
      const first = p.length / 3
      for (let k = 0; k < 3; k++) {
        const s = k / 2
        const lean = spread * (0.19 + s * s)
        const width = scale * (k === 2 ? 0.002 : 0.027)
        for (const sign of [-1, 1]) {
          p.push(x + dx * lean + dz * width * sign, y - 0.04 + top * s, z + dz * lean - dx * width * sign)
          const amount = (k === 0 ? 0.085 : k === 1 ? 0.45 : 1.1) * (0.55 + rng() * 0.58)
          colors.push(tip.r * amount, tip.g * amount, tip.b * amount)
          uvs.push(s * s, a)
        }
      }
      for (let k = first; k <= first + 2; k += 2) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  material.onBeforeCompile = shader => {
    shader.uniforms.windTime = clock
    shader.vertexShader =
      'uniform float windTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      transformed.x += uv.x * (.055 + .052 * sin(windTime*1.7 + position.x*2. + position.z + uv.y*.04));
      transformed.y -= 1.15 * (1. - smoothstep(.4,1.1,distance(position.xz,cameraPosition.xz)));
    `,
      )
  }
  const grass = mesh(geometry(p, idx, uvs, colors), material, scene)
  grass.receiveShadow = true
  return cut => {
    const positions = grass.geometry.attributes.position
    for (const root of roots) {
      if (root.removed || offset(cut, root.x, root.z).distance > cut.largura / 2 + 0.38) continue
      if (cut.modo === 'tunel' && root.y > Math.max(cut.fundo1, cut.fundo2) + 2) continue
      for (let i = root.first; i < root.first + 26 * 6; i++) positions.setXYZ(i, root.x, -6, root.z)
      root.removed = positions.needsUpdate = true
    }
  }
}

export function terrain(scene, maps, clock, ground, exterior) {
  const rng = random(729)
  mineral.y = ground.support(mineral.x, mineral.z, surface(mineral.x, mineral.z))
  const geology = new Geology()
  const { placements: stones, nearby } = boulders(exterior, maps, rng, geology)
  const land = landscape(scene, maps, stones, ground, exterior, geology)
  const clearGrass = plumes(exterior, rng, clock, geology)
  const blockers = stones
    .filter(
      ({ x, z, size, stretch }) =>
        size * (stretch + 0.054) > body.step && x >= -5 && x <= 28 && z >= -17 && z <= 8,
    )
    .map(({ x, y, z, size, stretch }) => ({
      x,
      z,
      radius: size,
      bottom: y - size * stretch,
      top: y + size * (stretch + 0.054),
    }))
  let done = 0
  const removed = new T.Matrix4().makeScale(0, 0, 0)
  function clearCuts() {
    while (done < ground.works.length) {
      const cut = ground.works[done++]
      clearGrass(cut)
      for (const { stone, batch, i } of nearby) {
        const { x, y, z } = stone
        if (offset(cut, x, z).distance > cut.largura / 2 + 0.1 || ground.topAt(x, z) > y - 0.07) continue
        batch.setMatrixAt(i, removed)
        batch.instanceMatrix.needsUpdate = true
        const index = blockers.findIndex(r => r.x === x && r.z === z)
        if (index >= 0) blockers.splice(index, 1)
      }
    }
  }
  clearCuts()
  return { ...land, blockers, geology, rebuild(dirty) {
    clearCuts()
    land.rebuild(dirty)
  } }
}
