import { canCarryMore, catalogo, clamp, dist, hands, UNIT } from '../public/land.js'

export const landing = Object.freeze({ x: 160, y: 171 })
export const baseRadius = 1.35 * UNIT
const capacityJ = 40, launchJ = 24, collectJ = 6, craftJ = 18
const charge = (s) => s.engineering?.chargeJ ?? launchJ
const atBase = (s) => !s.body.inside && dist(s.body, landing) <= baseRadius &&
  s.items.some((o) => o.type === 'conteiner' && o.x === 100 && o.y === 180)
const sample = (o) => o.type === 'amostra'
const working = (o) => o.type === 'microssonda' && o.durability > 0

// O capacitor só alimenta as ferramentas. Os motores e o rádio continuam
// dependentes do painel. A energia conta como consumo na descarga, uma vez.
export function rechargeTools(s, dt) {
  const p = s.body
  if (p.solar < 0.25 || p.solar <= p.demanda || charge(s) >= capacityJ) return
  const bank = s.engineering ??= {}
  bank.chargeJ = Math.min(capacityJ, charge(s) + Math.min(5, p.solar - p.demanda) * dt)
}

function ready(s, cost) {
  const p = s.body
  if (s.root.exoplanet !== 1 || s.end || p.desligado || p.solar < 0.25)
    throw new Error('Instrumentos indisponíveis.')
  if (p.inside || p.crossing || p.grasp || p.left || p.right || s.probe ||
      ['deslocamento', 'pulso', 'passagem'].includes(s.plan?.kind))
    throw new Error('Pare o orbe na superfície e libere o braço.')
  if (!p.bagWorn) throw new Error('Acople a mala de instrumentos.')
  if (charge(s) < cost) throw new Error(`Aguarde a recarga solar até ${cost} J.`)
}

function discharge(s, cost) {
  const bank = s.engineering ??= {}
  bank.chargeJ = charge(s) - cost
  s.body.energiaUsadaJ = (s.body.energiaUsadaJ ?? 0) + cost
}

export function engineeringView(s) {
  const items = s.body.items
  const probe = items.find(working)
  return {
    samples: items.filter(sample).length, atBase: atBase(s),
    tool: probe ? {
      id: probe.id, durability: probe.durability, maxDurability: probe.maxDurability,
      energyJ: probe.energyJ, kg: catalogo.microssonda.kg,
    } : null,
    spent: items.filter((o) => o.type === 'microssonda' && !o.durability).length,
    chargeJ: Math.floor(charge(s) * 100) / 100, capacityJ, collectJ, craftJ,
  }
}

export function storeSample(s, collect, emit) {
  ready(s, collectJ)
  const p = s.body, item = { type: 'amostra' }
  const bag = canCarryMore(p.items, item)
  if (!bag.ok) throw new Error(bag.reason)
  const grip = canCarryMore(hands(p), item, false)
  if (!grip.ok) throw new Error(grip.reason)
  // Somente a rotina científica autoritativa pode retirar matéria da jazida.
  // Guarde a procedência e as medidas já feitas, nunca o registro do depósito.
  const { id, hardness, conductivity } = collect()
  Object.assign(item, { id: ++s.serial, born: s.t, signal: id, collector: s.player, hardness, conductivity })
  p.items.push(item)
  discharge(s, collectJ)
  emit('coleta', { objeto: item.id, tipo: item.type, sinal: id, energiaJ: collectJ })
  return item
}

export function fabricate(s, emit) {
  if (!atBase(s)) throw new Error('Volte à bancada externa da base.')
  const items = s.body.items
  if (items.some(working)) throw new Error('A microssonda ainda tem uma ponta útil.')
  const index = items.findIndex(sample)
  if (index < 0) throw new Error('Traga uma amostra mineral para a bancada.')
  const material = items[index]
  if (!(material.hardness > 0 && material.conductivity > 0))
    throw new Error('Faltam medidas de dureza e condutividade da amostra.')
  ready(s, craftJ)
  // A bancada conforma a amostra sem alterar massa ou volume de transporte.
  // A dureza prolonga a vida da ponta e a condução reduz a perda resistiva.
  const durability = clamp(Math.round(material.hardness), 1, 10)
  const energyJ = clamp(Math.round(6 - 0.6 * Math.log10(material.conductivity)), 3, 6)
  const probe = { id: ++s.serial, type: 'microssonda', born: s.t, signal: material.signal,
    durability, maxDurability: durability, energyJ }
  items[index] = probe
  discharge(s, craftJ)
  s.engineering.firstBuild ??= { id: probe.id, signal: probe.signal, collector: material.collector, at: s.t }
  emit('construcao', { insumos: [material.id], objeto: { ...probe }, energiaJ: craftJ,
    texto: `Instalei a microssonda. A ponta permite ${durability} leituras de ${energyJ} J.` })
  return probe
}

export function useProbe(s, measure, emit) {
  const probe = s.body.items.find(working)
  if (!probe) throw new Error('Instale uma microssonda com ponta útil.')
  ready(s, probe.energyJ)
  const result = measure()
  discharge(s, probe.energyJ)
  probe.durability--
  s.engineering.lastProbe = { id: probe.id, at: s.t }
  emit('microssonda', { objeto: probe.id, energiaJ: probe.energyJ, leiturasRestantes: probe.durability,
    texto: probe.durability ? `Leituras restantes na microssonda: ${probe.durability}.` :
      'A ponta da microssonda se esgotou. Leve outra amostra à bancada.' })
  return result
}
