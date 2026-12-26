import { blocked, dist, radius, tile } from '../public/land.js'

export const MAX_ORBS = 8
export const factory = Object.freeze({ velocidade: 100, margem: 45, dispersao: 24, rumo: 0 })
export const drive = () => ({ angle: 0, left: 0, right: 0, spinL: 0, spinR: 0, pitch: 0, roll: 0 })
export const pilot = () => ({ auto: true, profile: { ...factory }, course: null, failures: 0 })

export function newOrb(player, x = 160, y = 171) {
  return {
    player, scouts: [], turn: 0, pilot: pilot(),
    body: {
      x, y, z: 0, ...drive(),
      solar: 0, demanda: 0, dust: 0, integridade: 100, oxidacao: 0, umidade: 0, temperatura: 28,
      desligado: false, esforco: 0, items: [], bagWorn: true, skill: 0, inside: null,
    },
    known: {}, seen: {}, memory: [], messages: [], notes: [], route: [], legs: [], distance: 0,
    recipes: [], vision: 'terreno', plan: null, wake: 'Primeira conexão com o robô',
    lastTouch: 'Rodas apoiadas no solo', concepts: {}, lastLook: null, lastAction: null,
    goal: '', attempts: 0, noteNumber: 0, alarm: 0, anchors: [], spontaneous: null,
    missao: { descobertas: [], plantios: 0, descendentes: [] },
  }
}

// Uma única superfície e um único relógio. A serialização de cada jogador
// contém somente seu robô, seu piloto e as observações individuais.
const shared = [
  'id', 'seed', 'worldKey', 'serial', 't', 'clock', 'weather', 'oxigenio', 'climateAt', 'waterAt',
  'tracks', 'drift', 'air', 'tunnels', 'tiles', 'items', 'soil', 'dug', 'moisture', 'wear', 'pause', 'reason', 'loadTile', 'root', 'beacons',
]
export function attach(root, orb = root) {
  if (orb === root) Object.defineProperty(root, 'root', { value: root, configurable: true })
  else for (const key of shared)
    Object.defineProperty(orb, key, {
      configurable: true, get: () => root[key], set: (v) => { root[key] = v },
    })
  Object.defineProperty(orb, 'others', {
    configurable: true,
    get: () => [root, ...root.team].filter((member) => member !== orb).map((member) => member.body),
  })
  return orb
}

export function addOrb(s, identity) {
  if (s.team.length + 1 >= MAX_ORBS) throw new Error('A equipe já está completa.')
  const home = s.exoplanet ? { x: 160, y: 171 } : s.body
  for (let r = 20; r <= 80; r += 10) {
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12 + (s.exoplanet ? Math.PI / 2 : 0)
      const p = { x: home.x + r * Math.cos(a), y: home.y + r * Math.sin(a) }
      if (s.exoplanet && !s.body.inside && dist(s.body, p) < 12) continue
      if (!s.tiles[tile(p.x, p.y)] || blocked(s, p) || s.items.some((o) => dist(o, p) < radius(o) + 7)) continue
      const orb = attach(s, newOrb(s.team.length + 2, p.x, p.y))
      orb.identity = identity
      s.team.push(orb)
      return orb
    }
  }
  throw new Error('Não há espaço para pousar outro orbe aqui.')
}
