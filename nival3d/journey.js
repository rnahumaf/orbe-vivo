import { Actuators } from './actuators.js'
import { boreStep, chamber } from './ramp.js'
import { cutCount } from './deposits.js'
import { cutIndex, observedTargets, terrainReport } from './sensors.js'
import { recipes } from './workshop.js'

// Sem conexão, o passeio usa o mesmo chassi, a mesma mochila e a mesma
// oficina. Nada no painel do companheiro escolhe o rumo ou aciona o braço.
export function journey(story, soil, land, work, observe, landing, laboratory) {
  const h = new Actuators(soil, land, work, observe, landing, laboratory)
  const { life, desire } = story
  const { bond } = life
  let active = false, busy = false
  const act = (name, args = {}) => {
    h.plan = work.plan({ origin: { ...h.drive.position }, targets: [] }, {})
    return h.execute({ name, args })
  }
  const walk = (x, z) => act('navegar', { x, z })
  const face = heading => h.until(dt => h.drive.turnTo(heading, dt) < 0.01)

  async function contemplate() {
    await face(-Math.PI / 2)
    const { hour } = land.weather
    if (hour >= 17 && hour < 18) desire('', 'Só mais um pouquinho. O sol já vai se esconder.')
    else if (hour < 6 || hour >= 19) desire('', 'De noite, quase não dá pra ver onde o lago acaba.')
    await h.animate(14)
    if (!observe || life.outings % 4 !== 0) return
    await face(1.87)
    const frame = await observe(h.pose)
    const seen = frame && observedTargets(frame, work)
    if (seen?.length) {
      desire('', 'Aquele brilho ali… ' + seen[0].mineral + '!')
      await h.animate(3)
    }
  }

  // Procura vistas novas a partir das saídas que o próprio chassi viu.
  // O mapa dos passeios basta. A mochila não participa da escolha.
  async function wander(steps) {
    const recent = life.trail.slice(-650)
    recent.push({ ...h.drive.position })
    for (let step = 0; step < steps && bond.distance < bond.nextService; step++) {
      const exits = terrainReport(h.pose, h.world, h.passage).saidasXZ
      const score = ([x, z]) => {
        let nearest = Infinity
        for (const p of recent) nearest = Math.min(nearest, Math.hypot(x - p.x, z - p.z))
        return nearest + 0.4 * Math.sin(2 * x + z + life.outings)
      }
      const best = exits.sort((a, b) => score(b) - score(a))[0]
      if (!best || !(await walk(...best)).ok) break
      recent.push({ ...h.drive.position })
    }
  }

  async function workshop() {
    const { inventario } = await act('inventario')
    const { objetos, podeFabricar } = inventario
    const keepsake = ['mosaico', 'estrela', 'marco', 'mureta'].find(id => objetos[id])
    if (keepsake && life.outings % 2) {
      const heading = h.drive.heading
      for (const turn of [0, Math.PI / 2, -Math.PI / 2]) {
        if (turn) await face(heading + turn)
        const result = await act('pinca', { modo: 'instalar', objeto: keepsake })
        if (result.ok) {
          story.remember('Construção', recipes[keepsake].nome + ' · ' + life.place)
          desire('', 'Pronto. Agora vou reconhecer esse cantinho de longe.')
          await h.animate(3)
          return
        }
        if (result.erro !== 'sem_espaco') break
      }
      desire('', 'Aqui não cabe. Onde será que fica bom?')
      return
    }
    const interests = ['mosaico', 'tijolo', 'estrela', 'marco']
    const first = Math.floor(life.outings / 4) % interests.length
    const choices = [...interests.slice(first), ...interests.slice(0, first)]
    if (objetos.tijolo) choices.unshift('mureta', 'tijolo')
    const choice = choices.find(id =>
      podeFabricar.includes(id) && (objetos[id] ?? 0) < (id === 'tijolo' ? 2 : 1))
    if (!choice) return
    const result = await act('pinca', { modo: 'fabricar', objeto: choice })
    if (result.ok) {
      story.remember('Oficina', recipes[choice].nome)
      if (choice === 'mosaico') desire('', 'Até que ficou com a cara do lago.')
    }
  }

  async function outing() {
    const n = life.outings
    const familiar = bond.trust > 0 && bond.reunion && bond.away >= 10
    bond.reunion = false
    if (bond.distance < bond.nextService) {
      if (n % 4 === 0) {
        desire('Quero ficar um pouco à beira do lago.', familiar ? 'Senti falta de vir aqui com você.' : '')
        if ((await walk(3.8, -6.4)).ok) {
          await contemplate()
          await workshop()
        }
      } else if (n % 4 === 1) {
        desire(n === 1 ? 'Quero espiar o que tem depois da curva.' : 'Hoje vou por outra trilha.',
          familiar ? 'Já tava com saudade dos nossos passeios.' : '')
        if (n === 1) await walk(7.2, -3.1)
        else await wander(4 + n % 3)
        await h.animate(4)
        await workshop()
      } else if (n % 4 === 2) {
        desire('Quero ver o lago de outro ângulo.')
        if ((await walk(2.24, -4.55)).ok) {
          if (n > 2) await wander(2)
          await face(-1.75)
          desire('', 'Será que a montanha inteira cabe no reflexo?')
          await h.animate(9)
        }
      } else {
        const i = cutIndex(soil)
        if (i < cutCount) {
          const cut = boreStep(i)
          desire('Quero chegar ao outro lado da montanha.')
          if ((await walk(cut.x, cut.z)).ok) await act('escavar', { trechos: 5 })
        } else {
          desire('Hoje vou até a gruta.')
          if ((await walk(chamber.x, chamber.z)).ok) {
            desire('', 'Pelo eco, parece que tem mais alguém de rodinhas aqui.')
            await h.animate(8)
          }
        }
      }
    }
    if (n % 4 === 1 && bond.distance < bond.nextService) {
      life.outings++
      await h.animate(4)
      return
    }
    const repair = bond.distance >= bond.nextService
    desire(repair ? 'Preciso voltar pra trocar a roda.' : 'Vou descansar em casa.')
    const home = await walk(0, 0)
    if (!home.ok) desire('Preciso achar outro caminho pra casa.', 'Ué, eu passava por aqui.')
    life.outings++
    await h.animate(7)
  }

  return {
    start() { active = true },
    advance: dt => h.advance(dt),
    perceive() {
      if (!active || busy) return
      busy = true
      return outing().catch(() => {
        active = false
        desire('Preciso reabrir meu caderno para continuar.')
        if (typeof document !== 'undefined') document.getElementById('storage-error').hidden = false
      }).finally(() => { busy = false })
    },
    active: () => active,
  }
}
