import { image, restorePicture } from './png.js'
import { sense } from './world.js'
import { groups } from '../public/pixels.js'

// Formato de leitura dos registros visuais das missões anteriores.
export function visualRecord(s) {
  const obs = sense(s)
  const trecho = s.legs.at(-1)
  const viajou = trecho?.id === s.turn && trecho.path.length > 1
  const { body, vision, clock, weather, seed, t, tiles, soil, wear, moisture } = s
  const episodio = { body, vision, clock, weather, seed, t, tiles, soil, wear, moisture, items: [] }
  if (viajou) Object.assign(episodio, { route: trecho.path, notes: trecho.notes, known: trecho.known, seen: trecho.seen })
  else {
    episodio.surface = s
    const targets = new Set(obs.objetos.map((o) => o.sinal))
    episodio.items = s.items.filter((o) => targets.has('v' + o.id))
  }
  const quadro = image(episodio, viajou ? 'path' : 'sensor')
  const texto = { agora: obs }
  if (viajou) texto.percurso = {
    mapa: 'Norte acima. Para cada marca, registros por lugar em formato [instante, ordem, percepção].',
    inicio: trecho.start, fim: s.clock,
    locais: groups(trecho.notes).map((g, i) => ({
      n: i + 1, registros: g.events.map((e) => [e.instant, e.ordem, e.label]),
    })),
  }
  const state = [JSON.stringify(texto), { type: 'image_url', image_url: { url: quadro } }]
  if (s.recalled && (s.recalled.orbe ?? 1) === s.player) {
    const { agora, percurso, picture } = s.recalled
    state.push(JSON.stringify({ registroAnterior: { agora, percurso } }), restorePicture(picture))
  }
  return state
}
