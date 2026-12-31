import * as T from 'three'
import { smooth } from './valley.js'

// A câmera do orbe, as rodas e o braço compartilham o mesmo referencial.
export function chassis(ground) {
  const pose = {
    center: new T.Vector3(),
    orientation: new T.Quaternion(),
    turn: 0,
    speed: 0,
    distance: 0,
    scan: 0,
    gaze: 0,
    tilt: 0,
    focus: 0,
    grip: 0,
    drilling: 0,
    shelter: 0,
    heading: 0,
  }
  const side = new T.Vector3(),
    forward = new T.Vector3(),
    normal = new T.Vector3(),
    matrix = new T.Matrix4()
  function follow(drive, paused = false) {
    const p = drive.position
    const center = pose.center.set(p.x, p.y, p.z)
    const yaw = drive.heading
    const floor = (dx, dz) => {
      const y = ground.support(p.x + dx, p.z + dz, p.y)
      return Number.isFinite(y) ? y : p.y
    }
    normal.set(floor(-0.16, 0) - floor(0.16, 0), 0.32, floor(0, -0.16) - floor(0, 0.16)).normalize()
    forward.set(Math.sin(yaw), 0, Math.cos(yaw))
    side.crossVectors(normal, forward).normalize()
    forward.crossVectors(side, normal)
    matrix.makeBasis(side, normal, forward)
    pose.orientation.setFromRotationMatrix(matrix)
    pose.heading = yaw
    pose.turn = yaw - 2.6
    pose.speed = paused ? 0 : drive.speed
    pose.distance = drive.distance
    pose.rolling = drive.rolling
    pose.shelter = smooth(9.95, 12.3, center.x)
    return pose
  }
  return { pose, follow }
}
