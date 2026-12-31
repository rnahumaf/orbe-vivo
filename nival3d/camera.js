import * as T from 'three'
import { clamp, mix, smooth } from './valley.js'
import { entrance } from './subsoil.js'
import { offset } from './earthworks.js'

export function rig(camera, canvas, button, ground, blockers) {
  const location = button.querySelector('span'),
    sight = document.getElementById('sight')
  const view = new T.Vector3(),
    eye = new T.Vector3(),
    toward = new T.Vector3(),
    delta = new T.Vector3()
  let yaw = 0,
    pitch = 0,
    zoom = 1,
    horizontal = 0,
    vertical = 0,
    scale = 1,
    last
  let preferVisor = false,
    tight = false,
    override = false,
    visor,
    arm = Infinity,
    returnAngle = 0,
    previous
  let lift = 0, overlook = 0
  function reset() {
    zoom = 1
    yaw = pitch = 0
  }
  function toggle() {
    preferVisor = !visor
    override = tight && !preferVisor
    reset()
  }
  function setVisor(next) {
    if (visor === next) return
    visor = next
    sight.hidden = !next
    button.title = (next ? 'Câmera externa' : 'Visão do orbe') + ' (C)'
    button.setAttribute('aria-pressed', String(next))
  }
  button.disabled = false
  button.addEventListener('click', toggle)
  canvas.addEventListener('pointerdown', event => {
    if (last) return
    canvas.setPointerCapture(event.pointerId)
    last = event
  })
  canvas.addEventListener('pointermove', event => {
    if (last?.pointerId !== event.pointerId) return
    yaw -= (event.clientX - last.clientX) * 0.0065
    pitch = clamp(pitch + (event.clientY - last.clientY) * 0.004, -0.8, 1.14)
    last = event
  })
  canvas.addEventListener('lostpointercapture', () => {
    last = null
  })
  canvas.addEventListener('dblclick', reset)
  canvas.addEventListener(
    'wheel',
    event => {
      if (event.ctrlKey) return
      event.preventDefault()
      zoom = clamp(zoom * Math.exp(event.deltaY * 0.001), 0.65, 2.7)
    },
    { passive: false },
  )

  // Verificar todo o braço da câmera, inclusive o caminho até a lente.
  // A altura da superfície exterior não limita o movimento dentro da gruta.
  function safeLength(start, direction, length) {
    for (let d = 0.1; d < length + 0.08; d += 0.08) {
      const x = start.x + direction.x * d,
        y = start.y + direction.y * d,
        z = start.z + direction.z * d
      if (ground.air(x, y, z) < 0.105 || (x < 3.8 && y < 0.19)) return Math.max(0.1, d - 0.14)
    }
    return length
  }

  function follow(pose, dt) {
    const p = pose.center
    const ease = 1 - Math.exp(-dt * 11)
    horizontal += (yaw - horizontal) * ease
    vertical += (pitch - vertical) * ease
    scale += (zoom - scale) * ease
    if (previous > pose.distance) {
      arm = Infinity
      returnAngle = lift = 0
    }
    previous = pose.distance
    const cave = p.x > 10.8 || (ground.works.length && ground.covered(p.x, p.y + 0.66, p.z))
    const area = cave ? 'Gruta de basalto' : 'Lago Espelhado'
    if (location.textContent !== area) location.textContent = area
    const low = cave && !Number.isFinite(ground.support(p.x, p.z, p.y, tight ? 2.32 : 2.06))
    if (!low) override = false
    tight = low
    const shelter = pose.shelter
    const portrait = smooth(1.28, 0.5, camera.aspect)
    const east = smooth(4.1, 8.8, p.x)
    const nearMineral = smooth(-3.1, -6.15, p.z) * (1 - east)
    // Na margem de uma vala, erguer suavemente a câmera externa para
    // mostrar a frente molhada sem mudar a lente usada pelos sensores.
    const cut = ground.works.at(-1)
    const bank = cut?.modo === 'canal' && !cave
      ? smooth(3.5, 0.95, offset(cut, p.x, p.z).distance - cut.largura / 2) : 0
    overlook += (bank - overlook) * (1 - Math.exp(-dt * 2.7))
    const turnBack = pose.phase === 'return' ? smooth(21.2, 18.8, p.x) : 0
    returnAngle += (turnBack - returnAngle) * (1 - Math.exp(-dt * 2.8))
    const angle =
      horizontal -
      portrait * 0.39 * (1 - 0.46 * nearMineral) -
      east * mix(1.13, 1.31, shelter) * (1 - 2 * returnAngle)
    const dx = Math.sin(angle),
      dz = Math.cos(angle)
    const radius = mix(2.52 + 0.9 * nearMineral + 0.76 * east, 2.25, shelter) * scale * (1 + 0.32 * portrait)
    eye.set(p.x, p.y + 0.53, p.z)
    view.set(p.x, p.y + 0.48 - 0.34 * overlook, p.z)
    const desired = clamp(mix(0.233 + 0.036 * nearMineral + 0.22 * east, 0.234, shelter) +
      vertical + 0.53 * overlook, -0.18, 1.34)
    let clear = 0
    for (const rock of blockers) {
      const x = rock.x - p.x,
        z = rock.z - p.z,
        along = x * dx + z * dz
      if (along < 0 || along > radius + rock.radius || rock.top < eye.y || rock.bottom > eye.y + 1.7) continue
      const side = Math.abs(x * dz - z * dx)
      const weight = smooth(rock.radius + 0.43, rock.radius * 0.7, side)
      clear = Math.max(
        clear,
        weight * Math.atan2(rock.top - eye.y + 0.19, Math.max(0.26, along - 0.54 * rock.radius)),
      )
    }
    lift = Math.max(clear, lift * (1 - ease))
    const elevation = Math.max(desired, lift)
    delta.set(
      radius * dx * Math.cos(elevation),
      radius * Math.sin(elevation),
      radius * dz * Math.cos(elevation),
    )
    const length = delta.length()
    delta.normalize()
    const safe = safeLength(eye, delta, length)
    arm = Math.min(safe, arm + dt * 2.4)
    setVisor(preferVisor || (tight && !override) || safe < (visor && !override ? 1.42 : 1.03))
    pose.visor = visor
    if (visor) {
      toward.set(0, 0, 1).applyQuaternion(pose.orientation)
      const yaw = pose.heading + pose.gaze + horizontal
      camera.position.set(p.x, p.y + 0.66, p.z)
      const track = Math.asin(toward.y) + pose.tilt
      const target = pose.aim
      const angle = target
        ? Math.atan2(target.y - camera.position.y, Math.hypot(target.x - p.x, target.z - p.z)) + 0.032
        : track
      const elevation = clamp(mix(track, angle, pose.focus) + vertical, -1.49, 1.49)
      view
        .set(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), Math.cos(yaw) * Math.cos(elevation))
        .add(camera.position)
      camera.lookAt(view)
    } else {
      camera.position.copy(eye).addScaledVector(delta, arm)
      camera.lookAt(view)
      camera.rotateX(mix(0.108 + 0.03 * nearMineral, 0.045, shelter) * Math.min(1, scale))
    }
    const close = pose.building ? 43 : 38
    const fov =
      (visor
        ? clamp(mix(75, close, pose.focus) / scale, 16, 96)
        : 51 + 10 * shelter + smooth(2.2, 1.08, arm) * 15) +
      16 * Math.max(0, 1 - camera.aspect)
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
  }
  // A otimização pela boca da rampa só é válida sem aberturas adicionais.
  const mouth = new T.Box3(
    new T.Vector3(entrance.x - 1.4, -1, entrance.z - 1.5),
    new T.Vector3(entrance.x + 2.7, 2.4, entrance.z + 1.5),
  )
  const frustum = new T.Frustum(),
    projection = new T.Matrix4()
  function seesOutside() {
    const p = camera.position
    if (ground.works.length || !ground.covered(p.x, p.y, p.z)) return true
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    return frustum.intersectsBox(mouth)
  }
  return { toggle, reset, follow, seesOutside }
}
