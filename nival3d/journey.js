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
    desire(hour >= 17 && hour < 18 ? 'Quero ver o sol se pôr antes de voltar.' :
      'Vou ficar um pouco aqui, ouvindo o lago.', hour < 6 || hour >= 19 ?
      'À noite a margem parece outro lugar.' : 'A água muda de cor até quando eu fico quietinho.')
    await h.animate(14)
    if (!observe || life.outings % 4 !== 0) return
    await face(1.87)
    const frame = await observe(h.pose)
    const seen = frame && observedTargets(frame, work)
    if (seen?.length) {
      desire('', 'Olha o brilho desse cristal de ' + seen[0].mineral + ' na margem.')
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
      desire('Quero deixar uma lembrança aqui.', 'Da próxima vez vou reconhecer a curva.')
      const heading = h.drive.heading
      for (const turn of [0, Math.PI / 2, -Math.PI / 2]) {
        if (turn) await face(heading + turn)
        const result = await act('pinca', { modo: 'instalar', objeto: keepsake })
        if (result.ok) {
          story.remember('Construção', recipes[keepsake].nome + ' · ' + life.place)
          await h.animate(3)
          return
        }
        if (result.erro !== 'sem_espaco') break
      }
      desire('Vou guardar essa peça para outro lugar.', 'Esse cantinho já está cheio.')
      return
    }
    const interests = ['mosaico', 'tijolo', 'estrela', 'marco']
    const first = Math.floor(life.outings / 4) % interests.length
    const choices = [...interests.slice(first), ...interests.slice(0, first)]
    if (objetos.tijolo) choices.unshift('mureta', 'tijolo')
    const choice = choices.find(id =>
      podeFabricar.includes(id) && (objetos[id] ?? 0) < (id === 'tijolo' ? 2 : 1))
    if (!choice) return
    const plans = {
      mosaico: 'Vou fazer um mosaico que me lembre o lago.',
      estrela: 'Quero fazer uma estrela para marcar um lugar especial.',
      marco: 'Vou fazer um marco para a trilha.',
      tijolo: 'Vou moldar um tijolo com o barro da margem.',
      mureta: 'Quero juntar meus tijolos e fazer uma mureta.',
    }
    desire(plans[choice], 'Gosto de imaginar onde isso vai ficar.')
    const result = await act('pinca', { modo: 'fabricar', objeto: choice })
    if (result.ok) story.remember('Oficina', recipes[choice].nome)
  }

  async function outing() {
    const n = life.outings
    const familiar = bond.trust > 0 && bond.reunion
    bond.reunion = false
    if (bond.distance < bond.nextService) {
      if (n % 4 === 0) {
        desire('Quero passar um tempo na margem do lago.', familiar ?
          'Que bom que você voltou. Vou te mostrar meu lugar preferido.' :
          n ? 'Será que a luz na água mudou desde a última vez?' : 'Daqui dá para ver o céu na água. Quero chegar mais perto.')
        if ((await walk(3.8, -6.4)).ok) {
          await contemplate()
          await workshop()
        }
      } else if (n % 4 === 1) {
        desire(n === 1 ? 'Quero ver o outro lado da curva.' : 'Quero descobrir outra trilha.',
          familiar ? 'Estava com saudade dos nossos passeios.' : 'Você vem comigo?')
        if (n === 1) await walk(7.2, -3.1)
        else await wander(4 + n % 3)
        await h.animate(4)
        await workshop()
      } else if (n % 4 === 2) {
        desire('Vou procurar outro jeito de ver o lago.', 'Será que daqui dá para ver o reflexo da montanha?')
        if ((await walk(2.24, -4.55)).ok) {
          if (n > 2) await wander(2)
          await face(-1.75)
          await h.animate(9)
        }
      } else {
        const i = cutIndex(soil)
        if (i < cutCount) {
          const cut = boreStep(i)
          desire('Vou abrir caminho sob a montanha.', 'Quero descobrir o que tem do outro lado.')
          if ((await walk(cut.x, cut.z)).ok) await act('escavar', { trechos: 5 })
        } else {
          desire('Quero rever a gruta.', 'Aqui o som das minhas rodas volta para mim.')
          if ((await walk(chamber.x, chamber.z)).ok) await h.animate(8)
        }
      }
    }
    if (n % 4 === 1 && bond.distance < bond.nextService) {
      life.outings++
      await h.animate(4)
      return
    }
    desire('Vou voltar para a cápsula.', bond.distance >= bond.nextService ?
      'Uma roda está rangendo. É hora de cuidar dela.' : 'Agora quero descansar um pouco em casa.')
    const home = await walk(0, 0)
    if (home.ok) desire('Vou descansar junto da cápsula.', 'Gosto de reconhecer o caminho de casa.')
    else desire('Vou procurar outra trilha.', 'A passagem mudou desde a última vez.')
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
