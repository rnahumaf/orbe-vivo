// Orientação e órbita 3D da câmera: o mundo gira livremente em 360° (yaw) e inclina
// suavemente no eixo vertical (pitch) sem alterar o corpo, o terreno ou os sentidos
// do organismo. As mesmas fórmulas vivem em CAMERA_GLSL para manter tela, toque,
// profundidade 3D e silhueta perfeitamente alinhados.

export const TAU = Math.PI * 2
export const ROTATION_STEP = Math.PI / 4

export const DEFAULT_PITCH = 0.92 // ~53°: visão 3D imersiva equilibrada
export const MIN_PITCH = 0.42 // ~24°: ângulo baixo imersivo rente às ruas e fachadas
export const MAX_PITCH = 1.44 // ~82.5°: visão quase zenital para planta baixa

export function normalizeAngle(radians) {
  let value = (radians + Math.PI) % TAU
  if (value < 0) value += TAU
  return value - Math.PI
}

export function clampPitch(radians) {
  return Math.max(MIN_PITCH, Math.min(MAX_PITCH, radians))
}

export function rotateToView(dx, dy, angle = 0) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return { x: dx * c + dy * s, y: -dx * s + dy * c }
}

export function rotateToWorld(dx, dy, angle = 0) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return { x: dx * c - dy * s, y: dx * s + dy * c }
}

export function worldToScreen(wx, wy, focus, angle = 0) {
  return rotateToView(wx - focus.x, wy - focus.y, angle)
}

export function screenToWorld(vx, vy, focus, angle = 0) {
  const d = rotateToWorld(vx, vy, angle)
  return { x: focus.x + d.x, y: focus.y + d.y }
}

// Projeção ortogonal 3D completa (yaw + pitch): devolve deslocamento na tela e profundidade no eixo da câmera
export function project3D(wx, wy, wz, focus, yaw = 0, pitch = DEFAULT_PITCH) {
  const r = rotateToView(wx - focus.x, wy - focus.y, yaw)
  const sp = Math.sin(pitch),
    cp = Math.cos(pitch)
  return {
    x: r.x,
    y: r.y * sp - wz * cp,
    depth: r.y * cp + wz * sp,
  }
}

// Inversa exata sobre o plano do chão (z = 0) para clique, hover, arrasto e posicionamento
export function unprojectGround(vx, vy, focus, yaw = 0, pitch = DEFAULT_PITCH) {
  const sp = Math.max(0.25, Math.sin(pitch))
  const d = rotateToWorld(vx, vy / sp, yaw)
  return { x: focus.x + d.x, y: focus.y + d.y }
}

export function cameraDepth(wx, wy, focus, angle = 0) {
  return focus.y + rotateToView(wx - focus.x, wy - focus.y, angle).y
}

// Retângulo alinhado aos eixos do mundo que contém toda a área visível girada.
export function viewBounds(focus, width, height, angle = 0) {
  const c = Math.abs(Math.cos(angle)),
    s = Math.abs(Math.sin(angle))
  const halfW = c * (width / 2) + s * (height / 2)
  const halfH = s * (width / 2) + c * (height / 2)
  return { x: focus.x - halfW, y: focus.y - halfH, width: halfW * 2, height: halfH * 2 }
}

// Retângulo no mundo cobrindo a área visível sob inclinação 3D (pitch)
export function viewBounds3D(focus, width, height, yaw = 0, pitch = DEFAULT_PITCH) {
  const sp = Math.max(0.35, Math.sin(pitch))
  return viewBounds(focus, width, height / sp, yaw)
}

export function angleLabel(angle = 0) {
  const deg = Math.round((normalizeAngle(angle) * 180) / Math.PI)
  return (Math.abs(deg) === 180 ? 180 : deg === 0 ? 0 : deg) + '°'
}

export function pitchLabel(pitch = DEFAULT_PITCH) {
  return Math.round((clampPitch(pitch) * 180) / Math.PI) + '°'
}
