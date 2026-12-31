import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mesh } from './valley.js'

// Peças centradas no ponto de pega. A mureta é assentada em duas fiadas.
export function buildings(scene, work) {
  const clay = new T.MeshStandardMaterial({ color: 0xba6543, roughness: 0.94 })
  const mortar = new T.MeshStandardMaterial({ color: 0x925e46, roughness: 1 })
  const basalt = new T.MeshStandardMaterial({ color: 0x595863, roughness: 0.78 })
  const quartz = new T.MeshStandardMaterial({ color: 0xffe6c9, roughness: 0.32 })
  const brick = new RoundedBoxGeometry(0.158, 0.07, 0.084, 2, 0.007)
  const templates = new Map()
  function piece(id) {
    if (templates.has(id)) return templates.get(id).clone()
    const group = new T.Group()
    const box = (x, y, z, material) => mesh(new RoundedBoxGeometry(x, y, z, 2, 0.004), material, group)
    if (id === 'tijolo' || id === 'mureta') {
      mesh(brick, clay, group)
      if (id === 'mureta') box(0.156, 0.013, 0.084, mortar).position.y = -0.039
    } else if (id === 'marco') {
      for (let i = 0; i < 3; i++) {
        const stone = mesh(new T.DodecahedronGeometry(0.124 - 0.025 * i), basalt, group)
        stone.scale.y = 0.4
        stone.rotation.y = i * 1.9
        stone.position.y = i * 0.063
      }
    } else if (id === 'mosaico') {
      box(0.234, 0.042, 0.234, clay).position.y = -0.02
      for (let i = 0; i < 4; i++) {
        const tile = box(0.073, 0.014, 0.073, quartz)
        tile.rotation.y = Math.PI / 4
        tile.position.set(Math.cos(i * Math.PI / 2) * 0.057, 0.006, Math.sin(i * Math.PI / 2) * 0.057)
      }
    } else {
      box(0.14, 0.081, 0.14, basalt)
      for (let i = 0; i < 3; i++) box(0.04, 0.16, 0.04, quartz).rotation.z = i * Math.PI / 3
      group.children.slice(1).forEach(ray => { ray.position.y = 0.113 })
    }
    for (const p of group.children) p.castShadow = p.receiveShadow = true
    templates.set(id, group)
    return group.clone()
  }
  const held = new T.Group()
  scene.add(held)
  let placed = 0, current
  return pose => {
    const records = work.collector?.lab.placed ?? []
    while (placed < records.length) {
      const [id, x, y, z, heading] = records[placed++]
      for (let i = 0; i < (id === 'mureta' ? 2 : 1); i++) {
        const item = piece(id)
        item.position.set(x, y + 0.04 + i * 0.078, z)
        item.rotation.y = heading
        scene.add(item)
      }
    }
    held.visible = !!pose.building
    if (!held.visible) return
    if (current !== pose.building) {
      current = pose.building
      held.clear()
      const { objeto, layer } = current
      if (layer) {
        const base = piece(objeto)
        base.position.copy(pose.aim)
        base.position.y -= 0.078
        base.rotation.y = pose.heading
        held.add(base)
      }
      held.add(piece(objeto))
    }
    const item = held.children.at(-1)
    item.rotation.y = pose.heading
    return item
  }
}
