import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mesh } from './valley.js'
import { species } from './mineralogy.js'
import { buildings } from './buildings.js'
import { gripMotion } from './grip.js'

// As próprias faces usadas no cálculo da massa formam a malha visível.
// Mapas de relevo variam o polimento, sem luz interna ou halo.
function sampleMesh(shape, maps) {
  // Coordenadas por face evitam esticar a textura nos lados do cristal.
  const geo = new T.BufferGeometry()
  const vertices = [],
    uv = [],
    axis = new T.Vector3()
  const corner = index => new T.Vector3(...shape.points[shape.indices[index]])
  for (let i = 0; i < shape.indices.length; i += 3) {
    const a = corner(i),
      b = corner(i + 1),
      c = corner(i + 2)
    const n = axis.copy(b).sub(a).cross(c.clone().sub(a)).normalize()
    const first = Math.abs(n.x) > 0.8 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0)
    const v = first.cross(n).normalize()
    const u = n.clone().cross(v)
    for (const p of [a, b, c]) {
      vertices.push(p.x, p.y, p.z)
      uv.push(0.25 + 4.6 * p.dot(u), 0.5 + 4.6 * p.dot(v))
    }
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  const iron = shape.kind === 'magnetite'
  const mat = new T.MeshStandardMaterial({
    color: species[shape.kind].tint,
    roughness: iron ? 0.49 : 0.4,
    roughnessMap: maps.rockArm,
    metalness: iron ? 0.46 : 0,
    normalMap: maps.rockNormal,
    normalScale: new T.Vector2(0.36, 0.36),
    map: maps.stone,
  })
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec3 inclusion=texture2D(map,vMapUv).rgb;
      float band=texture2D(map,vMapUv*.26+vec2(.183,.3)).g;
      float grain=clamp(.21+1.44*inclusion.r+.91*band,.26,1.);
      float plane = abs(fract(dot(vMapUv,vec2(3.8,-5.2))+inclusion.r*.2)-.5);
      diffuseColor.rgb*=mix(grain,1.,.65*(1.-smoothstep(.004,.023,plane)));
    `,
    )
  }
  const item = new T.Mesh(geo, mat)
  item.castShadow = item.receiveShadow = true
  return item
}

// A pinça leva uma peça da oficina até a posição de assentamento.
function gripper(scene) {
  const steel = new T.MeshStandardMaterial({ color: 0x64625c, roughness: 0.46, metalness: 0.68 })
  const tip = new T.MeshStandardMaterial({ color: 0xb08a52, roughness: 0.63, metalness: 0.43 })
  const tool = new T.Group()
  scene.add(tool)
  const jawBody = new T.MeshStandardMaterial({ color: 0x29282b, roughness: 0.62, metalness: 0.4 })
  const rail = mesh(new T.CylinderGeometry(0.009, 0.013, 1, 14).rotateX(Math.PI / 2), steel, tool)
  const collar = mesh(new T.CylinderGeometry(0.015, 0.018, 0.045, 16).rotateX(Math.PI / 2), jawBody, tool)
  collar.position.z = -0.093
  const jaws = [-1, 1].map(sign => {
    const jaw = new T.Group()
    tool.add(jaw)
    const arm = mesh(new RoundedBoxGeometry(0.009, 0.013, 0.067, 1, 0.002), steel, jaw)
    arm.position.z = -0.039
    const pad = mesh(new RoundedBoxGeometry(0.012, 0.015, 0.023, 1, 0.0025), tip, jaw)
    pad.position.x = -0.002 * sign
    const joint = mesh(new T.CylinderGeometry(0.006, 0.006, 0.019, 12), tip, jaw)
    joint.position.z = -0.064
    return { jaw, sign }
  })
  const mount = mesh(new RoundedBoxGeometry(0.106, 0.017, 0.017, 1, 0.003), jawBody, tool)
  mount.position.z = -0.067
  const start = new T.Vector3(),
    point = new T.Vector3()
  tool.visible = false
  return (pose, item) => {
    tool.visible = !!item
    if (!item) return
    const { reach, gap, t } = gripMotion(pose.grip, 0.064, pose.release)
    start.set(-0.22, 0.31, 0.24).applyQuaternion(pose.orientation).add(pose.center)
    point.lerpVectors(start, pose.aim, reach)
    if (t > 0.6) point.y += Math.sin((Math.PI * (t - 0.6)) / 0.4) * 0.12
    tool.position.copy(point)
    tool.lookAt(start)
    tool.rotateY(Math.PI)
    rail.scale.z = Math.max(0.005, point.distanceTo(start) - 0.067)
    rail.position.z = -0.067 - rail.scale.z * 0.5
    for (const { jaw, sign } of jaws) {
      jaw.position.x = sign * (0.0085 + gap * 0.5)
    }
    if (t > 0.6) item.position.copy(point)
    else if (pose.release) item.position.copy(pose.aim)
  }
}

export function specimens(scene, maps, work) {
  const objects = new Map(),
    items = new Map()
  const grip = gripper(scene)
  const assemble = buildings(scene, work)
  const contact = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: `varying vec2 coord;
      void main(){coord=2.*uv-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 coord;
      void main(){gl_FragColor=vec4(.025,.018,.015,.72*(1.-smoothstep(.05,1.,length(coord))));}`,
  })
  const plane = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  let ground = -1,
    memory = -1
  function sync() {
    if (work.ground.revision === ground && work.life.revision === memory) return
    ground = work.ground.revision
    memory = work.life.revision
    objects.clear()
    for (const { item, shadow } of items.values()) item.visible = shadow.visible = false
    function place(o, active) {
      const { x, y, z, id, shape } = o
      if (!items.has(id)) {
        const item = sampleMesh(shape, maps)
        scene.add(item)
        items.set(id, { item, shape, shadow: mesh(plane, contact, scene) })
      }
      const { item, shadow } = items.get(id)
      item.position.set(x, y, z)
      item.userData.rest = { x, y, z }
      item.visible = true
      if (active) objects.set(item, id)
      if (o.rise) return
      const floor = y + shape.bottom * (o.attached ? 0.62 : 1)
      shadow.position.set(x, floor + 0.002, z)
      shadow.scale.setScalar(shape.diameter * (o.attached ? 1.18 : 1.44))
      shadow.visible = true
    }
    for (const o of work.exposed) place(o, true)
    for (const o of work.collection) place(o, false)
  }
  sync()
  return {
    objects,
    update(pose) {
      sync()
      grip(pose, assemble(pose))
    },
  }
}
