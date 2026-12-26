import { cell, clearance, dist, itemWeightKg, portable, radius, round, tile, vivo } from '../public/land.js'
import { contact, heightAt } from '../public/relief.js'
import { fold } from '../public/planet.js'
import { scrape } from './imprints.js'
import { supporting } from './balance.js'

export const connected = (o) => Boolean(o?.links?.length || o?.tow || o?.anchored)
const movable = (o) => portable(o) && !vivo(o) && o.vz == null && !o.support && !o.tow
const available = (s, o) => movable(o) && s.items.includes(o) && !supporting(s, o)
function group(s, origin) {
  const result = new Set([origin])
  for (const o of result) {
    for (const id of o.links ?? []) {
      const part = s.items.find((p) => p.id === id)
      if (part) result.add(part)
    }
  }
  return [...result]
}
const ref = (o) => 'v' + o.id
const weight = (members) => members.reduce((sum, o) => sum + itemWeightKg(o), 0)
export function fittings(s, near, add) {
  if (s.body.tow) add('Desengatar conjunto', 'desengatar')
  const candidates = near.filter(movable)
  for (const [i, o] of candidates.entries()) {
    const alvo = ref(o)
    const parts = group(s, o)
    if (!s.body.tow && parts.every((it) => !it.anchored && available(s, it)) && weight(parts) <= 8)
      add('Engatar ' + alvo + ' · ' + round(weight(parts)).toLocaleString('pt-BR') + ' kg', 'engatar', { alvo })
    if (o.links?.length) add('Desunir ' + alvo, 'desunir', { alvo })
    if (o.anchored) add('Desafixar ' + alvo, 'desafixar', { alvo })
    else add('Fixar no solo ' + alvo, 'fixar', { alvo })
    for (const other of candidates.slice(i + 1)) {
      if (o.links?.includes(other.id) || dist(o, other) > radius(o) + radius(other) + 9) continue
      add('Unir ' + alvo + ' a ' + ref(other), 'unir', { alvo, peca: ref(other) })
    }
  }
}
export function detach(s) {
  for (const o of s.items) if (o.tow === s.player) delete o.tow
  delete s.body.tow
  s.root.revision = (s.root.revision ?? 0) + 1
}
export function fit(s, d, near) {
  if (d.ato === 'desengatar') {
    detach(s)
    return 'Engate aberto. As peças ficaram no terreno.'
  }
  const a = near.find((o) => ref(o) === d.alvo)
  if (!available(s, a)) return 'Peça indisponível.'
  if (d.ato === 'engatar') {
    const parts = group(s, a)
    const mass = weight(parts), kg = round(mass)
    if (s.body.tow || mass > 8 || parts.some((o) => o.anchored || !available(s, o))) return 'Conjunto preso ou pesado demais.'
    for (const o of parts) o.tow = s.player
    s.body.tow = { id: a.id, kg, length: Math.max(7, dist(contact(s.body, -4, 0), a)) }
    return 'Engate fechado · ' + kg.toLocaleString('pt-BR') + ' kg.'
  }
  if (d.ato === 'fixar' || d.ato === 'desafixar') {
    const anchor = d.ato === 'fixar'
    if (Boolean(a.anchored) === anchor) return 'A âncora já está nessa posição.'
    if (anchor) a.anchored = true
    else delete a.anchored
    s.root.revision = (s.root.revision ?? 0) + 1
    return a.anchored ? 'Peça ancorada no solo.' : 'Âncora removida.'
  }
  if (d.ato === 'unir') {
    const b = near.find((o) => ref(o) === d.peca)
    if (b === a || !available(s, b) || a.links?.includes(b.id) ||
      dist(a, b) > radius(a) + radius(b) + 9) return 'Junta fora de alcance.'
    ;(a.links ??= []).push(b.id)
    ;(b.links ??= []).push(a.id)
    return 'Junta rígida entre ' + ref(a) + ' e ' + ref(b) + '.'
  }
  if (d.ato !== 'desunir' || !a.links?.length) return 'Junta indisponível.'
  for (const o of s.items) if (o.links?.includes(a.id)) {
    o.links = o.links.filter((id) => id !== a.id)
    if (!o.links.length) delete o.links
  }
  delete a.links
  return 'Juntas removidas de ' + ref(a) + '.'
}

// Um único tirante traseiro transmite tração, sem empurrar. Ao atingir a
// extensão, o grupo inteiro desliza conservando as distâncias das juntas.
export function pull(s, next) {
  const tow = s.body.tow
  if (!tow) return
  const pieces = s.items.filter((o) => o.tow === s.player)
  const a = pieces.find((o) => o.id === tow.id)
  if (!a) return detach(s)
  const hook = contact(next, -4, 0), gap = dist(hook, a)
  const k = Math.max(0, 1 - tow.length / gap)
  const dx = (hook.x - a.x) * k, dy = (hook.y - a.y) * k
  const moves = []
  for (const o of pieces) {
    const q = fold(o.x + dx, o.y + dy)
    if (!s.tiles[tile(q.x, q.y)] || s.soil[cell(q.x, q.y)] === 'canteiro' ||
      (dist(q, next) < radius(o) + 4 && dist(q, next) < dist(o, s.body)) ||
      s.others.some((p) => !p.inside && dist(p, q) < radius(o) + 4) ||
      s.items.some((b) => b.tow !== s.player && b.type !== 'monte' &&
        clearance(q, b) < radius(o) && clearance(q, b) < clearance(o, b)) ||
      heightAt(s, q) - heightAt(s, o) > Math.hypot(dx, dy) * 0.9) return 'Resistência no engate'
    moves.push([o, q])
  }
  for (const [o, q] of moves) {
    scrape(s, o, q)
    Object.assign(o, q)
  }
}
