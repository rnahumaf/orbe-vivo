import { blueprint } from './blueprint.js'
import { install } from './machines.js'
import { create, expand, look, object } from './world.js'
import { forecast } from './weather.js'
import { suspension } from './motion.js'

// Amostra reproduzível sem acesso ao arquivo de missões. Só o terreno,
// a disposição inicial dos objetos e a janela de tempo são selecionados.
export function encosta() {
  const s = create(342)
  Object.assign(s.body, { x: 398, y: 120, angle: 0 })
  s.items = []
  s.seen = {}
  s.known = {}
  s.shelters = []
  s.lastLook = null
  expand(s)
  s.items = []
  s.pilot.auto = false
  const part = (type, x, y, i) => object(s, type, x, y, false, i)
  part('conteiner', 335, 130)
  part('chapa', 386, 120, 3)
  part('circuito', 409, 116, 2)
  part('sucata', 431, 126, 2)
  part('ruina', 437, 63).variante = 1
  part('ruina', 479, 164).variante = 3
  part('ruina', 529, 113).variante = 2
  part('carcaca', 447, 150)
  part('fio', 439, 98, 4)
  part('pilha', 429, 94, 2)
  part('peca', 469, 157, 1)
  part('painel_solar', 403, 165)
  suspension(s)
  look(s)
  // Escolha uma frente de areia entre as produzidas por esta amostra.
  s.climateAt = 120
  while (forecast(s) !== 'Tempestade de areia') s.climateAt++
  return s
}

export function oficina() {
  const s = encosta()
  s.items = s.items.filter((o) => !['circuito', 'chapa'].includes(o.type))
  s.known = {}
  s.seen = {}
  s.lastLook = null
  const design = blueprint(s, 4, 1)
  install(s, design, [{ x: 398, y: 103 }, { x: 413, y: 119 }, { x: 398, y: 138 }, { x: 420, y: 98 }].slice(0, design.nodes.length))
  object(s, 'chapa', 386, 116, false, 3)
  look(s)
  return s
}
