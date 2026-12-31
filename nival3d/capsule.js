import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mesh, tau } from './valley.js'
import { finish } from './orbe.js'

// A boca de recepção fica rente ao chão na origem. O corpo da cápsula
// fica fora da passagem e participa das colisões e da câmera externa.
export function capsule(exterior, land, ground) {
  const x = 0.84,
    z = 1.56
  const floor = (x, z) => ground.support(x, z, 0.42)
  const group = new T.Group()
  group.position.set(x, floor(x, z), z)
  group.rotation.y = Math.atan2(-x, -z)
  exterior.add(group)
  const material = (color, metalness, roughness) => new T.MeshStandardMaterial({ color, metalness, roughness })
  const shell = material(0xe0d8c8, 0.25, 0.48)
  const steel = material(0x474953, 0.69, 0.55)
  const seals = material(0x161927, 0.35, 0.42)
  const paint = material(0xc15b27, 0.27, 0.51)
  const part = (geo, mat, a, b, c) => {
    const piece = mesh(geo, mat, group)
    piece.position.set(a, b, c)
    return piece
  }
  const ring = (r, top, h, y, mat) => part(new T.CylinderGeometry(top, r, h, 32), mat, 0, y, 0)
  const box = (w, h, d, mat, a, b, c) => part(new RoundedBoxGeometry(w, h, d, 1, 0.015), mat, a, b, c)
  ring(0.395, 0.51, 0.21, 0.23, steel)
  ring(0.515, 0.515, 0.075, 0.355, paint)
  ring(0.51, 0.505, 0.07, 0.416, seals)
  ring(0.51, 0.464, 0.74, 0.818, shell)
  ring(0.468, 0.46, 0.048, 1.208, steel)
  ring(0.46, 0.344, 0.212, 1.335, shell)
  ring(0.345, 0.332, 0.046, 1.46, paint)
  ring(0.327, 0.305, 0.082, 1.52, seals)
  ring(0.296, 0.25, 0.038, 1.58, steel)
  const aerial = part(new T.CylinderGeometry(0.008, 0.016, 0.52, 8), steel, -0.19, 1.83, 0.02)
  aerial.rotation.z = 0.11
  part(new T.SphereGeometry(0.03, 10, 6), paint, -0.218, 2.09, 0.02)
  group.updateMatrixWorld()
  for (let i = 0; i < 8; i++) {
    const angle = ((i + 0.5) * tau) / 8
    const a = Math.sin(angle),
      b = Math.cos(angle)
    const rail = box(0.026, 0.835, 0.034, steel, 0.49 * a, 0.78, 0.49 * b)
    rail.rotation.set(-0.06, angle, 0, 'YXZ')
    if (i % 2) continue
    const leg = box(0.096, 0.46, 0.084, steel, 0.545 * a, 0.14, 0.545 * b)
    leg.rotation.set(-0.46, angle, 0, 'YXZ')
    const foot = group.localToWorld(new T.Vector3(0.65 * a, 0, 0.65 * b))
    const y = floor(foot.x, foot.z) - group.position.y
    part(new T.CylinderGeometry(0.053, 0.053, 0.18 - y, 8), steel, 0.65 * a, (y + 0.18) / 2, 0.65 * b)
    part(new T.CylinderGeometry(0.106, 0.13, 0.076, 12), seals, 0.65 * a, y, 0.65 * b)
  }
  box(0.364, 0.46, 0.121, steel, 0, 0.815, 0.47)
  box(0.31, 0.398, 0.129, seals, 0, 0.815, 0.474)
  for (const [radius, mat, depth] of [
    [0.126, paint, 0.54],
    [0.105, steel, 0.553],
    [0.082, seals, 0.568],
  ]) {
    const port = part(new T.CylinderGeometry(radius, radius, 0.024, 24), mat, 0, 0.854, depth)
    port.rotation.x = Math.PI / 2
  }
  for (let i = 0; i < 4; i++) box(0.186, 0.012, 0.024, steel, 0, 0.657 + i * 0.023, 0.54)
  const distance = Math.hypot(x, z)
  const inlet = floor(0, 0) - group.position.y
  part(new T.CylinderGeometry(0.318, 0.335, 0.069, 32), steel, 0, inlet - 0.015, distance)
  part(new T.CylinderGeometry(0.258, 0.27, 0.025, 32), seals, 0, inlet + 0.021, distance)
  for (let i = -4; i <= 4; i++) {
    const offset = i * 0.052
    const span = 2 * Math.sqrt(0.258 ** 2 - offset ** 2)
    part(new T.BoxGeometry(span, 0.014, 0.017), steel, 0, inlet + 0.038, distance + offset)
  }
  const conduit = new T.CatmullRomCurve3(
    [0.32, 0.57, 0.85, 1.17, 1.5].map((d, i) => {
      const t = 1 - d / distance
      const y = i === 0 ? 0.18 : floor(x * t, z * t) - group.position.y
      return new T.Vector3(0, y, d)
    }),
  )
  part(new T.TubeGeometry(conduit, 16, 0.04, 8, false), seals, 0, 0, 0)
  finish(group)
  land.blockers.push({ x, z, radius: 0.74, bottom: group.position.y - 0.3, top: group.position.y + 1.61 })

  // Ventilação da cápsula.
  const rotor = box(0.135, 0.026, 0.012, paint, 0, 0.854, 0.585)
  return time => { rotor.rotation.z = time * 1.3 }
}
