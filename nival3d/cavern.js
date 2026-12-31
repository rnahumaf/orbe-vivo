import * as T from 'three'
import { mesh, random, tau } from './valley.js'
import { halo } from './orbe.js'

function scree(scene, maps, ground, blockers, rng, geology, deposits) {
  const block = new T.Object3D()
  const stones = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshStandardMaterial({
      map: maps.stone,
      flatShading: true,
      roughness: 0.93,
    }),
    2300,
  )
  const tint = new T.Color()
  let count = 0
  for (let i = 0; i < 1300; i++) {
    const a = tau * rng(),
      band = i < 420
    const radius = band ? 3.69 + 0.36 * rng() : 3.9 * Math.sqrt(rng())
    const x = 19.36 + Math.cos(a) * radius,
      z = -6 + Math.sin(a) * radius
    const y = ground.support(x, z, -1.63, 0.34)
    if (!Number.isFinite(y)) continue
    const nearGate = x < 17.2 && Math.abs(z + 6) < 1.42
    const r = band && !nearGate ? 0.07 + 0.245 * rng() : 0.016 + 0.105 * rng() ** 3
    if (deposits.some(o => o.x > 16.8 && !o.rise && Math.hypot(x - o.x, z - o.z) < r + o.shape.diameter * 0.61))
      continue
    block.position.set(x, y, z)
    block.rotation.set(0.3 * rng(), a + rng(), 0.4 * rng())
    block.scale.set(r, r * (0.45 + 0.5 * rng()), r * 0.79)
    if (r > 0.13) blockers.push({ x, z, radius: r, top: y + r, bottom: y - r })
    block.updateMatrix()
    stones.setMatrixAt(count, block.matrix)
    stones.setColorAt(count++, tint.copy(geology.at(x, z).rock).multiplyScalar(2.8 + 4.1 * rng()))
  }
  // Matriz e detritos basálticos ao redor das inclusões. Usar o
  // relevo da câmara, sem atravessar o teto nem cobrir a amostra.
  for (const site of deposits) {
    if (site.x < 16.8 || !site.attached || site.rise) continue
    const span = site.shape.diameter
    const bed = geology.at(site.x, site.z).rock
    for (let i = 0; i < 150; i++) {
      const angle = tau * rng()
      const d = i === 0 ? 0 : (0.34 + 2.3 * rng() ** 2) * span
      const x = site.x + d * Math.cos(angle),
        z = site.z + d * Math.sin(angle)
      const r = i === 0 ? 0.61 * span : span * (0.014 + 0.13 * rng() ** 3)
      if (deposits.some(o => !o.attached && Math.hypot(x - o.x, z - o.z) < r + o.shape.diameter * 0.62)) continue
      const y = ground.support(x, z, site.level, 0.12)
      if (!Number.isFinite(y)) continue
      block.position.set(x, y - (i ? 0 : r * 0.23), z)
      block.rotation.set(0.15 * rng(), angle, 0.18 * rng())
      block.scale.set(r, r * (i ? 0.33 + 0.52 * rng() : 0.48), r * 0.78)
      block.updateMatrix()
      stones.setMatrixAt(count, block.matrix)
      stones.setColorAt(count++, tint.copy(bed).multiplyScalar(2.8 + 3.5 * rng()))
    }
  }
  stones.count = count
  scene.add(stones)
}

// O ponto de impacto é a primeira parede à frente da ferramenta. As lascas
// seguem arcos curtos e o brilho cessa durante o avanço entre dois cortes.
function cutter(scene, ground, rng) {
  const flash = halo(0.68, 0xff8b31, 0.89)
  const beam = mesh(
    new T.CylinderGeometry(0.009, 0.017, 1, 8),
    new T.MeshBasicMaterial({ color: 0xffdba3 }),
    scene,
  )
  const chips = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ color: 0xffb763 }), 36)
  chips.frustumCulled = false
  scene.add(chips, flash)
  const particle = new T.Object3D(),
    hit = new T.Vector3(),
    start = new T.Vector3(),
    dir = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  const speeds = Array.from({ length: chips.count }, () => [rng(), rng(), rng()])
  return (pose, time) => {
    chips.visible = beam.visible = flash.visible = pose.drilling > 0
    if (!beam.visible) return
    start.set(0, 0.52, 0.34).applyQuaternion(pose.orientation).add(pose.center)
    if (pose.cutTarget) dir.copy(pose.cutTarget).sub(start).normalize()
    else dir.set(1, -0.58 + 0.19 * Math.sin(time * 23), 0.48 * Math.cos(time * 17)).normalize()
    const reach = pose.cutTarget ? start.distanceTo(pose.cutTarget) + 0.05 : 1.56
    for (let d = 0.08; d < reach; d += 0.035) {
      hit.copy(start).addScaledVector(dir, d)
      if (ground.air(hit.x, hit.y, hit.z) < 0.055) break
    }
    flash.position.copy(hit)
    beam.position.lerpVectors(start, hit, 0.5)
    beam.scale.y = start.distanceTo(hit)
    beam.quaternion.setFromUnitVectors(up, dir)
    for (const [i, [a, b, c]] of speeds.entries()) {
      const t = (time * 3 + a) % 1
      particle.position.copy(hit)
      particle.position.x -= t * (0.1 + 0.38 * a)
      particle.position.z += t * (b - 0.5) * 1.2
      particle.position.y += t * (0.15 + c) - 0.93 * t * t
      particle.rotation.set(a, time * 8, b)
      particle.scale.setScalar((1 - t) * (0.01 + a * 0.022))
      particle.updateMatrix()
      chips.setMatrixAt(i, particle.matrix)
    }
    chips.instanceMatrix.needsUpdate = true
  }
}

export function cavern(scene, maps, ground, blockers, geology, deposits) {
  const rng = random(318)
  scree(scene, maps, ground, blockers, rng, geology, deposits)
  const drill = cutter(scene, ground, rng)
  const lamp = new T.PointLight(0xffdcac, 0, 5.3, 1.75)
  const spot = new T.SpotLight(0xffe3bf, 0, 6.8, 0.83, 0.86, 2)
  scene.add(lamp, spot, spot.target)
  return (pose, time, darkness) => {
    const assistance = Math.max(pose.shelter, darkness)
    lamp.position.set(-0.18, 0.69, 0.12).applyQuaternion(pose.orientation).add(pose.center)
    lamp.intensity = assistance * (2.6 - pose.focus * 1.2) + pose.drilling * (1.15 + 0.42 * Math.sin(time * 72))
    spot.position.set(0.17, 0.65, 0.08).applyQuaternion(pose.orientation).add(pose.center)
    const yaw = pose.heading + pose.gaze
    const tilt = pose.tilt
    spot.target.position
      .set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt))
      .add(spot.position)
    if (pose.aim) spot.target.position.lerp(pose.aim, pose.focus)
    spot.angle = 0.84 - 0.52 * pose.focus
    spot.intensity =
      (1 - pose.focus) * assistance * 6.8 + pose.focus * (1.9 + 1.3 * assistance + pose.scan * 0.42)
    drill(pose, time)
  }
}
