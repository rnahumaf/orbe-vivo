import { noise } from './land.js'

// Espécies do mundo e propriedades de jogo. O observador recebe só os sinais sensoriais.
export const fruit = [
  {
    tree: 'pitangueira',
    name: 'Pitanga',
    look: 'Fruto pequeno vermelho com gomos',
    scent: 'doce e ácido',
    food: 26,
    life: 760,
  },
  {
    tree: 'amoreira',
    name: 'Amora',
    look: 'Conjunto de bagas arroxeadas',
    scent: 'doce e suave',
    food: 27,
    life: 640,
  },
  {
    tree: 'laranjeira',
    name: 'Laranja',
    look: 'Esfera alaranjada de casca rugosa',
    scent: 'cítrico',
    food: 31,
    life: 1600,
  },
  {
    tree: 'mangueira',
    name: 'Manga',
    look: 'Fruto amarelo ovalado',
    scent: 'doce e intenso',
    food: 38,
    life: 1100,
  },
  {
    tree: 'goiabeira',
    name: 'Goiaba',
    look: 'Forma verde com casca fina',
    scent: 'floral',
    food: 29,
    life: 960,
  },
]
export const trees = [...fruit.map((f) => f.tree), 'araucária', 'ipê']
export const rocks = ['basalto', 'arenito', 'quartzo', 'granito']
export const grasses = ['grama-batatais', 'capim-fino', 'grama-esmeralda']
export const animals = {
  inseto: 'Ponto alado em zigue-zague',
  ave: 'Forma com asas e bico',
  roedor: 'Corpo baixo com cauda fina',
  anfibio: 'Pequena forma saltadora de pele lisa',
  reptil: 'Forma alongada com escamas',
}
export function grassAt(x, y, seed, t) {
  const a = Math.floor(x / 8),
    b = Math.floor(y / 8)
  const species = Math.floor(noise(Math.floor(x / 32), Math.floor(y / 32), seed + 201) * grasses.length)
  const duration = 1200 + species * 660
  const age = (t + Math.floor(noise(a, b, seed + 202) * duration)) % duration
  return { species, age, stage: Math.floor((age / duration) * 3) }
}
export function plantAge(o, t) {
  return Math.max(0, (o.initialAge ?? 0) + t - o.born)
}
export function treeStage(o, t) {
  const age = plantAge(o, t)
  return age < 600 ? 0 : age < 1800 ? 1 : 2
}
export function diversify(s, o, wild = false) {
  if (!['arvore', 'fruto', 'pedra'].includes(o.type)) return
  const r = noise(o.id, 9, s.seed)
  const area = noise(Math.floor(o.x / 64), Math.floor(o.y / 64), s.seed + 41)
  const mix = r < 0.55 ? area : noise(o.id, 18, s.seed)
  if (o.type === 'arvore') {
    o.species ??= Math.floor(mix * trees.length)
    o.initialAge ??= wild ? Math.floor(7200 * noise(o.id, 12, s.seed)) : 2400
    o.stage = treeStage(o, s.t)
  } else if (o.type === 'fruto') {
    o.species ??= Math.floor(mix * fruit.length)
  } else {
    o.composition ??= Math.floor(mix * rocks.length)
    o.size ??= wild ? 4 + Math.floor(noise(o.id, 4, s.seed) * 5) : 6
  }
}
export function appearance(o, fallback) {
  if (o.type === 'fruto') return fruit[o.species].look
  if (o.type === 'arvore')
    return (
      (o.species === 5 ? 'Copa em cone' : o.species === 6 ? 'Copa com flores' : 'Copa arredondada') +
      ' · ' +
      ['jovem', 'em crescimento', 'adulta'][o.stage]
    )
  if (o.type === 'pedra')
    return (
      ['Rocha escura', 'Rocha granulada ocre', 'Rocha cristalina clara', 'Rocha cinza salpicada'][
        o.composition
      ] +
      ' · ' +
      (o.size < 6 ? 'pequena' : o.size > 6 ? 'grande' : 'média')
    )
  return fallback
}
export function bounty(o, t) {
  const phase = (Math.floor(t / 3600) + o.species) % 6
  return o.stage === 2 && o.species < fruit.length ? (phase <= 2 ? 0.09 : 0.015) : 0
}
