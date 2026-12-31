import { species } from './mineralogy.js'
import { lorebook } from './lorebook.js'

const captions = {
  mineral: 'Explorando a margem',
  approach: 'Contornando o cânion',
  ramp: 'Descendo pela rampa',
  drill: 'Escavando passagem',
  saving: 'Escavando passagem',
  cavern: 'Explorando a gruta',
  sample: 'Observando…',
  return: 'Voltando à margem',
}
const handling = {
  fixed: 'Preso à rocha',
  oversize: 'Maior que a pinça',
  heavy: 'Acima do limite',
  loose: 'Fragmento solto',
}
const next = { bank: 'Explorar a margem', cavern: 'Explorar a gruta', tunnel: 'Investigar o túnel' }
const name = reading => {
  const mineral = species[reading.match]?.name ?? 'Não identificado'
  return mineral[0].toUpperCase() + mineral.slice(1)
}
function describe(reading) {
  const cm = (100 * reading.diameter).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  return [name(reading), handling[reading.handling], cm + ' cm'].join(' · ')
}
function cargo(reading) {
  return name(reading) + ' · ' + Math.round(reading.mass * 1000) + ' g'
}

export function instruments(button, work) {
  const label = button.querySelector('span')
  const guide = document.querySelector('#guide span')
  const speech = document.getElementById('speech')
  const strip = document.getElementById('reading')
  const reading = strip.querySelector('span')
  let lastKey
  function show(state, phase, text, hint, voice, fact) {
    if (label.textContent !== text) label.textContent = text
    if (speech.textContent !== voice) speech.textContent = voice
    if (reading.textContent !== fact) reading.textContent = fact
    speech.hidden = !voice
    strip.hidden = !fact
    const skip = ['arrived', 'collect', 'another'].includes(state)
    const extra = skip ? ' · → seguir' : ''
    button.title = hint + ' (Espaço)' + extra
    guide.textContent = hint.toLowerCase() + extra
    button.toggleAttribute('data-ready', skip || ['leave', 'home', 'done', 'blocked'].includes(state))
    button.disabled = ['looking', 'saving'].includes(state)
    button.dataset.state = state
    button.dataset.phase = phase
  }
  return (state, trip, id, voice = '', message = '') => {
    const phase = trip.phase
    const life = work.life
    const key = [state, phase, id, voice, life.revision, message].join('|')
    if (lastKey === key) return
    lastKey = key
    const current = life.findings[id]
    const set = (text, hint = text, fact = '', line = voice) => show(state, phase, text, hint, line, fact)
    switch (state) {
      case 'blocked':
        return set('Tentar novamente', 'Retomar', '', message)
      case 'paused':
        return set('Continuar percurso', 'Continuar')
      case 'looking':
        return set('Observando…', 'Observar')
      case 'arrived':
        return set('Analisar fragmento', 'Analisar')
      case 'scan':
        return set('Lendo o espectro…', 'Pausar')
      case 'collect':
        return set('Recolher', 'Recolher', describe(current))
      case 'picking':
        return set('Recolhendo…', 'Pausar', describe(current))
      case 'saving':
        return set('Registrando…', 'Registrar')
      case 'another':
        return set('Examinar outra pedra', 'Examinar', describe(current))
      case 'leave':
        return set(
          trip.station === 'cavern' ? 'Voltar à margem' : 'Seguir caminho',
          'Seguir',
          current ? describe(current) : '',
        )
      case 'home':
        return set('Guardar na margem', 'Guardar', cargo(life.findings[life.cargo]), lorebook.lines.home)
      case 'done': {
        const last = life.findings[life.collection.at(-1)]
        const count = life.collection.length
        const collection = last ? cargo(last) + ' · ' + count + ' na coleção' : ''
        return set(next[work.objective], 'Explorar', collection)
      }
      default:
        return set(captions[phase], 'Pausar', life.cargo ? cargo(life.findings[life.cargo]) : '')
    }
  }
}
