import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_PITCH,
  MAX_PITCH,
  MIN_PITCH,
  ROTATION_STEP,
  angleLabel,
  cameraDepth,
  clampPitch,
  normalizeAngle,
  pitchLabel,
  project3D,
  rotateToView,
  rotateToWorld,
  screenToWorld,
  unprojectGround,
  viewBounds,
  viewBounds3D,
  worldToScreen,
} from '../public/view.js'

test('A rotação da câmera preserva distâncias e inverte o próprio giro', () => {
  const focus = { x: 142, y: 194 }
  for (const angle of [0, ROTATION_STEP, Math.PI / 2, Math.PI, -ROTATION_STEP, 2.7]) {
    for (const [wx, wy] of [
      [142, 194],
      [164, 171],
      [80, 240],
      [-30, 400],
    ]) {
      const view = worldToScreen(wx, wy, focus, angle)
      assert.ok(Math.abs(Math.hypot(view.x, view.y) - Math.hypot(wx - focus.x, wy - focus.y)) < 1e-9)
      const back = screenToWorld(view.x, view.y, focus, angle)
      assert.ok(Math.abs(back.x - wx) < 1e-9)
      assert.ok(Math.abs(back.y - wy) < 1e-9)
      const dir = rotateToView(wx - focus.x, wy - focus.y, angle)
      const inv = rotateToWorld(dir.x, dir.y, angle)
      assert.ok(Math.abs(inv.x - (wx - focus.x)) < 1e-9)
      assert.ok(Math.abs(inv.y - (wy - focus.y)) < 1e-9)
    }
  }
})

test('A profundidade acompanha a projeção na tela e gira com a câmera', () => {
  const focus = { x: 100, y: 100 }
  assert.equal(cameraDepth(100, 120, focus, 0), 120)
  assert.equal(cameraDepth(120, 100, focus, 0), 100)
  assert.ok(Math.abs(cameraDepth(120, 100, focus, Math.PI / 2) - 80) < 1e-9)
  assert.ok(Math.abs(cameraDepth(100, 120, focus, Math.PI / 2) - 100) < 1e-9)
})

test('viewBounds cobre todos os cantos girados da área visível', () => {
  const focus = { x: 30, y: -40 }
  for (const angle of [0, ROTATION_STEP, Math.PI / 2, 1.1, Math.PI, -2.3]) {
    const w = 320,
      h = 180
    const bounds = viewBounds(focus, w, h, angle)
    const corners = [
      screenToWorld(-w / 2, -h / 2, focus, angle),
      screenToWorld(w / 2, -h / 2, focus, angle),
      screenToWorld(-w / 2, h / 2, focus, angle),
      screenToWorld(w / 2, h / 2, focus, angle),
    ]
    for (const c of corners) {
      assert.ok(c.x >= bounds.x - 1e-9 && c.x <= bounds.x + bounds.width + 1e-9)
      assert.ok(c.y >= bounds.y - 1e-9 && c.y <= bounds.y + bounds.height + 1e-9)
    }
    assert.ok(bounds.width > 0 && bounds.height > 0)
    assert.ok(bounds.width >= Math.min(w, h) - 1e-9)
    assert.ok(bounds.height >= Math.min(w, h) - 1e-9)
  }
})

test('Ângulos normalizam e exibem graus legíveis', () => {
  assert.ok(Math.abs(Math.abs(normalizeAngle(3 * Math.PI)) - Math.PI) < 1e-9)
  assert.ok(Math.abs(normalizeAngle(-Math.PI / 2) + Math.PI / 2) < 1e-9)
  assert.equal(angleLabel(0), '0°')
  assert.equal(angleLabel(ROTATION_STEP), '45°')
  assert.equal(angleLabel(-ROTATION_STEP), '-45°')
  assert.equal(angleLabel(Math.PI), '180°')
  assert.equal(angleLabel(2 * Math.PI), '0°')
})

test('Projeção 3D (yaw + pitch) inverte o plano do chão e limita a inclinação', () => {
  const focus = { x: 80, y: -60 }
  assert.equal(clampPitch(0.05), MIN_PITCH)
  assert.equal(clampPitch(3.0), MAX_PITCH)
  assert.equal(clampPitch(DEFAULT_PITCH), DEFAULT_PITCH)
  assert.match(pitchLabel(DEFAULT_PITCH), /^\d+°$/)

  for (const yaw of [0, 0.7, -1.2, Math.PI, -2.5]) {
    for (const pitch of [MIN_PITCH, 0.68, DEFAULT_PITCH, 1.22, MAX_PITCH]) {
      for (const [wx, wy] of [
        [80, -60],
        [145, -10],
        [-20, 40],
      ]) {
        const p = project3D(wx, wy, 0, focus, yaw, pitch)
        const back = unprojectGround(p.x, p.y, focus, yaw, pitch)
        assert.ok(Math.abs(back.x - wx) < 1e-8)
        assert.ok(Math.abs(back.y - wy) < 1e-8)

        // Elevação z positiva sempre projeta para cima (-y na tela) e aproxima do observador (+depth)
        const high = project3D(wx, wy, 20, focus, yaw, pitch)
        assert.ok(high.y < p.y)
        assert.ok(high.depth > p.depth)
      }
      const b3 = viewBounds3D(focus, 240, 140, yaw, pitch)
      const c1 = unprojectGround(-120, -70, focus, yaw, pitch)
      const c2 = unprojectGround(120, 70, focus, yaw, pitch)
      for (const c of [c1, c2]) {
        assert.ok(c.x >= b3.x - 1e-6 && c.x <= b3.x + b3.width + 1e-6)
        assert.ok(c.y >= b3.y - 1e-6 && c.y <= b3.y + b3.height + 1e-6)
      }
    }
  }
})
