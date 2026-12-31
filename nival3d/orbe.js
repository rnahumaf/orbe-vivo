import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { geometry, mesh, random, tau } from './valley.js'

// Agrupe as partes rígidas com o mesmo acabamento. Rodas e cabeça
// conservam seus próprios eixos e não exigem recompor as malhas.
export function finish(group) {
  const parts = new Map()
  for (const child of [...group.children]) {
    if (!child.isMesh) continue
    child.updateMatrix()
    const geo = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry
    geo.applyMatrix4(child.matrix)
    if (!parts.has(child.material)) parts.set(child.material, [])
    parts.get(child.material).push(geo)
    group.remove(child)
  }
  for (const [material, list] of parts) {
    const batch = mesh(list.length === 1 ? list[0] : mergeGeometries(list), material, group)
    batch.castShadow = !material.isMeshBasicMaterial
    batch.receiveShadow = true
  }
}

function ceramic() {
  const canvas = document.createElement('canvas')
  canvas.width = 1536
  canvas.height = 768
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#e9e0cc'
  ctx.fillRect(0, 0, 1536, 768)
  const rng = random(24)
  for (let i = 0; i < 12000; i++) {
    const x = rng() * 1536,
      y = rng() * 768
    const size = rng() ** 5
    ctx.fillStyle = i % 4 ? '#663317' : '#fff7cd'
    ctx.globalAlpha = 0.035 + 0.31 * rng() ** 3
    ctx.fillRect(x, y, 0.66 + size * 2.9, 0.53 + rng() ** 4 * 2.6)
  }
  // Pátina mais forte perto dos encaixes e do chão.
  for (let i = 0; i < 520; i++) {
    const x = rng() * 1536,
      y = 126 + rng() ** 0.58 * 546
    ctx.fillStyle = '#56240d'
    ctx.globalAlpha = 0.06 + rng() * 0.33
    for (let j = 0; j < 21; j++) {
      const spread = rng() ** 2 * 19
      ctx.fillRect(x + Math.sin(j) * spread, y + Math.cos(j) * spread, 1.1 + rng() * 3, 0.7 + rng() * 2.6)
    }
  }
  ctx.globalAlpha = 1
  const patina = ctx.createLinearGradient(0, 174, 0, 700)
  patina.addColorStop(0, '#361f1400')
  patina.addColorStop(0.42, '#51280311')
  patina.addColorStop(0.77, '#8c562159')
  patina.addColorStop(1, '#3d2013bd')
  ctx.fillStyle = patina
  ctx.fillRect(0, 0, 1536, 768)
  function seam(x, y, w, h) {
    ctx.fillStyle = '#685143'
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = '#fff7e6'
    ctx.fillRect(x + 3, y + 3, w, 1)
    ctx.fillRect(x + 3, y + 3, 1, h)
  }
  for (const y of [118, 195, 553, 658]) seam(0, y, 1536, 2)
  for (let i = 0; i < 8; i++) {
    const u = i * 192 + 96
    seam(u, 118, 2, 77)
    seam(u - 56, 195, 3, 358)
    seam(u, 553, 2, 105)
    for (const y of [211, 537, 567]) {
      const x = u - 43
      ctx.fillStyle = '#978273'
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, tau)
      ctx.fill()
      ctx.fillStyle = '#32292a'
      ctx.fillRect(x - 2, y - 2, 4, 4)
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function face(radius, half, high) {
  const vertices = [],
    uv = [],
    idx = []
  for (let j = 0; j <= 18; j++) {
    const v = j / 9 - 1
    const span = half - 0.29 * (1 - Math.sqrt(1 - Math.max(0, Math.abs(v) * 1.75 - 0.75) ** 2))
    for (let i = 0; i <= 40; i++) {
      const a = (i / 20 - 1) * span,
        b = v * high + 0.093
      vertices.push(radius * Math.sin(a) * Math.cos(b), radius * Math.sin(b), radius * Math.cos(a) * Math.cos(b))
      uv.push(i / 40, j / 18)
      const k = j * 41 + i
      if (i && j) idx.push(k - 42, k - 41, k, k - 42, k, k - 1)
    }
  }
  return geometry(vertices, idx, uv)
}

function falloff() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, '#fff')
  fade.addColorStop(0.23, '#ffffff88')
  fade.addColorStop(1, '#ffffff00')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(canvas)
}

const spot = falloff()

export function halo(size, color, opacity = 0.5) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: spot,
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  sprite.scale.setScalar(size)
  return sprite
}

export function explorer(scene) {
  const base = new T.Group(),
    head = new T.Group()
  scene.add(base)
  base.add(head)
  head.position.y = 0.493
  const metal = (color, metalness, roughness) => new T.MeshStandardMaterial({ color, metalness, roughness })
  const rim = metal(0x445161, 0.66, 0.38)
  const trim = metal(0x222429, 0.62, 0.38)
  const alloy = metal(0xac8970, 0.75, 0.29)
  const copper = metal(0xd6853f, 0.66, 0.35)
  const tire = metal(0x26252d, 0.16, 0.85)
  const rubber = metal(0x3a3739, 0.12, 0.8)
  const paint = ceramic()
  const shell = new T.MeshStandardMaterial({
    map: paint,
    roughness: 0.48,
    metalness: 0.27,
    bumpMap: paint,
    bumpScale: 0.0019,
  })
  const glass = metal(0x0a1720, 0.48, 0.115)
  glass.envMapIntensity = 1.2
  const glow = color => new T.MeshBasicMaterial({ color })
  const mint = glow(0x8dffce),
    amber = glow(0xffac38)
  function add(group, geo, mat, x, y, z) {
    const part = mesh(geo, mat, group)
    part.position.set(x, y, z)
    return part
  }
  function box(group, mat, w, h, d, x, y, z, r = 0.008) {
    return add(group, new RoundedBoxGeometry(w, h, d, 1, r), mat, x, y, z)
  }
  function disk(group, mat, x, y, z, r, h) {
    const piece = add(group, new T.CylinderGeometry(r, r, h, 40), mat, x, y, z)
    piece.rotation.z = Math.PI / 2
    return piece
  }
  function ring(group, mat, x, y, z, r, t) {
    const piece = add(group, new T.TorusGeometry(r, t, 8, 48), mat, x, y, z)
    piece.rotation.y = Math.PI / 2
  }
  add(head, new T.SphereGeometry(0.367, 64, 44), shell, 0, 0, 0)
  for (const [mat, r, w, h] of [
    [trim, 0.37, 1.083, 0.459],
    [alloy, 0.373, 1.057, 0.435],
    [glass, 0.376, 1.022, 0.406],
  ]) {
    mesh(face(r, w, h), mat, head)
  }
  const eyes = []
  for (const sign of [-1, 1]) {
    const a = sign * 0.313
    const eye = box(head, mint, 0.026, 0.122, 0.018, Math.sin(a) * 0.375, 0.039, Math.cos(a) * 0.375, 0.009)
    eye.rotation.y = a
    eyes.push(eye)
    disk(head, trim, sign * 0.357, 0.02, 0, 0.096, 0.05)
    disk(head, alloy, sign * 0.381, 0.02, 0, 0.084, 0.012)
    disk(head, rim, sign * 0.39, 0.02, 0, 0.076, 0.014)
    ring(head, mint, sign * 0.4, 0.02, 0, 0.06, 0.004)
    disk(head, trim, sign * 0.399, 0.02, 0, 0.052, 0.008)
    for (let i = 0; i < 6; i++) {
      const angle = (tau * i) / 6
      disk(head, trim, sign * 0.394, 0.02 + Math.sin(angle) * 0.085, Math.cos(angle) * 0.085, 0.005, 0.011)
    }
  }
  for (const eye of eyes) head.remove(eye)
  box(head, trim, 0.089, 0.036, 0.018, 0, -0.151, 0.336).rotation.x = 0.38
  box(head, copper, 0.056, 0.008, 0.021, 0, -0.15, 0.338).rotation.x = 0.38
  box(head, trim, 0.392, 0.29, 0.17, 0, 0.014, -0.365, 0.046)
  box(head, rim, 0.35, 0.255, 0.145, 0, 0.023, -0.403, 0.029)
  box(head, alloy, 0.26, 0.16, 0.033, 0, 0.025, -0.474, 0.01)
  box(head, trim, 0.251, 0.151, 0.035, 0, 0.025, -0.479, 0.01)
  for (let j = 0; j < 4; j++) box(head, rim, 0.18, 0.012, 0.018, 0, 0.081 - j * 0.026, -0.5)
  box(head, amber, 0.12, 0.011, 0.018, 0, -0.026, -0.499)
  for (const sign of [-1, 1]) {
    box(head, copper, 0.018, 0.182, 0.027, sign * 0.161, 0.018, -0.469)
    box(head, alloy, 0.023, 0.085, 0.139, sign * 0.188, -0.03, -0.367)
  }
  add(head, new T.CylinderGeometry(0.039, 0.057, 0.042, 24), trim, 0, 0.36, -0.065)
  add(head, new T.CylinderGeometry(0.008, 0.012, 0.13, 18), alloy, 0, 0.431, -0.087).rotation.x = -0.28
  add(head, new T.SphereGeometry(0.036, 22, 16), copper, 0, 0.499, -0.106)
  add(head, new T.SphereGeometry(0.031, 22, 16), glow(0xffdc6b), 0, 0.513, -0.106)
  finish(head)
  head.add(...eyes)
  const lamp = halo(0.19, 0xff790c, 1)
  lamp.position.set(0, 0.537, -0.106)
  head.add(lamp)
  box(base, trim, 0.49, 0.218, 0.47, 0, 0.208, 0, 0.065)
  box(base, rim, 0.48, 0.103, 0.46, 0, 0.131, 0, 0.034)
  disk(base, alloy, 0, 0.191, 0, 0.056, 0.65)
  box(base, mint, 0.178, 0.012, 0.015, 0, 0.134, -0.236)
  finish(base)
  const wheel = new T.Group()
  disk(wheel, tire, 0, 0, 0, 0.179, 0.133)
  for (const side of [-1, 1]) {
    ring(wheel, rubber, 0.052 * side, 0, 0, 0.16, 0.022)
    disk(wheel, trim, 0.068 * side, 0, 0, 0.132, 0.011)
    ring(wheel, copper, 0.074 * side, 0, 0, 0.113, 0.009)
    disk(wheel, rim, 0.076 * side, 0, 0, 0.095, 0.015)
    disk(wheel, alloy, 0.085 * side, 0, 0, 0.049, 0.013)
    disk(wheel, trim, 0.092 * side, 0, 0, 0.026, 0.006)
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8
      disk(wheel, alloy, 0.086 * side, 0.074 * Math.sin(a), 0.074 * Math.cos(a), 0.007, 0.01)
    }
  }
  for (let i = 0; i < 28; i++) {
    const a = (i * tau) / 28
    const block = add(
      wheel,
      new T.BoxGeometry(0.123, 0.015, 0.032),
      rubber,
      0,
      0.181 * Math.cos(a),
      0.181 * Math.sin(a),
    )
    block.rotation.set(a, 0.145 * (i % 2 ? 1 : -1), 0)
  }
  finish(wheel)
  const left = wheel.clone()
  wheel.position.set(0.283, 0.189, 0)
  left.position.set(-0.283, 0.189, 0)
  base.add(wheel, left)
  const dust = wheelDust(scene)
  const hubs = [left, wheel].map(side => {
    const paint = copper.clone()
    side.traverse(part => { if (part.material === copper) part.material = paint })
    return paint
  })
  function animate(pose, time, bond) {
    if (bond) {
      head.scale.setScalar(0.92 + 0.08 * Math.min(1, bond.age / 4))
      hubs.forEach((paint, i) => {
        if (bond.parts[i]) paint.color.setHex(bond.parts[i] % 2 ? 0x66dfbf : 0xecba68)
      })
    }
    dust(pose, time)
    base.visible = !pose.visor
    base.position.copy(pose.center)
    base.quaternion.copy(pose.orientation)
    const rolling = pose.rolling ?? pose.distance
    wheel.rotation.x = (rolling - 0.283 * pose.turn) / 0.189
    left.rotation.x = (rolling + 0.283 * pose.turn) / 0.189
    head.rotation.set(-pose.tilt, pose.gaze, 0)
    head.position.y = 0.493 + pose.speed * 0.004 * Math.sin(pose.distance * 17)
    const blink = Math.min(1, 0.09 + Math.abs((time % 5.5) - 4.2) * 13)
    for (const eye of eyes) eye.scale.y = blink
    lamp.material.opacity = 0.86 + 0.14 * Math.sin(time * 4)
  }
  return { animate, body: base }
}

// O contato com o solo solta pares de partículas a cada 2 cm de avanço.
// Elas continuam no ponto de origem mesmo quando o orbe já fez a curva.
function wheelDust(scene) {
  const count = 48
  const origin = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)
  const birth = new T.InstancedBufferAttribute(new Float32Array(count).fill(-2), 1)
  const geo = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1))
  geo.instanceCount = count
  geo.setAttribute('origin', origin)
  geo.setAttribute('birth', birth)
  const time = { value: 0 }
  const mist = mesh(
    geo,
    new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      uniforms: { time, particle: { value: spot } },
      vertexShader: `
      uniform float time;
      attribute vec3 origin;
      attribute float birth;
      varying float opacity;
      varying vec2 coords;
      void main(){
        float age = clamp(time-birth,0.,1.);
        float wind = sin(birth*41.);
        vec3 p = origin + vec3((wind+.6)*.11*age,.032+(.27+.1*wind)*age-.14*age*age,.11*age);
        vec4 v = modelViewMatrix*vec4(p,1.);
        v.xy += position.xy*(.064+age*.41);
        gl_Position = projectionMatrix*v;
        opacity = .124 * (1.-age)*(1.-age);
        coords = uv;
      }`,
      fragmentShader: `
      uniform sampler2D particle;
      varying float opacity;
      varying vec2 coords;
      void main(){
        gl_FragColor = vec4(1.,.53,.24,opacity*texture2D(particle,coords).a);
        #include <colorspace_fragment>
      }`,
    }),
    scene,
  )
  mist.frustumCulled = false
  const point = new T.Vector3()
  let index = 0,
    last = 0,
    stamp = -2
  return (pose, now) => {
    time.value = now
    if (last > pose.distance) {
      birth.array.fill(-2)
      birth.needsUpdate = true
      last = pose.distance
    }
    if (pose.speed && pose.distance - last >= 0.02) {
      last = pose.distance
      stamp = now
      for (const side of [-0.283, 0.283]) {
        point.set(side, 0, -0.08).applyQuaternion(pose.orientation).add(pose.center)
        origin.setXYZ(index, point.x, point.y, point.z)
        birth.setX(index, now)
        index = (index + 1) % count
      }
      origin.needsUpdate = birth.needsUpdate = true
    }
    mist.visible = now === 0 || now - stamp < 1
  }
}
