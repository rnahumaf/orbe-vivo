const icons = {
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 1 6 0 3 3 0 1 1-6 0',
  motion: 'M8 3h8v18H8zM3 8q-2 4 0 8m18-8q2 4 0 8M11 18h2',
  drop: 'M12 2Q5 11 5 15a7 7 0 0 0 14 0Q19 11 12 2ZM9 15q0 3 3 3',
  gem: 'm12 2 7 7-7 13L5 9zM5 9h14M12 2v20',
  fracture: 'M8 3H3v18h6m7-18h5v18h-6M13 2 9 10l6 2-4 10',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM8 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0Z',
  restore: 'M4 10a8 8 0 1 1 2 8M4 4v6h6',
  send: 'M3 10 21 3l-7 18-3-8-8-3Zm8 3L21 3',
  next: 'm9 5 7 7-7 7',
  chip: 'M5 5h14v14H5zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9z',
  flag: 'M4 21V3c6-4 10 4 16 0v11c-6 4-10-4-16 0',
  mount: 'M2 19 10 5l4 7 3-4 5 11zM6 12l4 2 3-2',
  local: 'M3 12h6m6 0h6M12 3v6m0 6v6M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  signalup: 'M3 18 21 6m-9-2 9 2-2 9',
  check: 'm4 12 5 5 11-11',
  time: 'M3 12a9 9 0 1 1 18 0 9 9 0 0 1-18 0Zm9-6v6l4 2',
  team: 'M4 21v-2q0-5 6-5t6 5v2M6 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0M17 4q6 3 0 6m1 5q4 0 4 5',
  alert: 'M12 3 2 21h20zM12 10v4m0 3v.5',
  down: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  route: 'M4 5a2 2 0 1 0 4 0 2 2 0 0 0-4 0m4 0h9a3.5 3.5 0 1 1 0 7H7a3.5 3.5 0 1 0 0 7h9m0 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  heat: 'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0ZM18 5h3m-3 4h2',
  layers: 'm12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5',
  play: 'M7 4v16l12-8z',
  weight: 'M3 20 6 8h12l3 12ZM9 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z',
  volume: 'm12 2 9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5M12 12v10',
  back: 'm15 6-6 6 6 6',
  close: 'm6 6 12 12M18 6 6 18',
  compass: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M16 8l-2.8 5.2L8 16l2.8-5.2z',
  scan: 'M3 3h5M3 3v5M16 3h5v5M21 16v5h-5M8 21H3v-5 M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
  wrench: 'M14 6l4 4 3-3a6 6 0 0 1-8 7l-7 7a2.1 2.1 0 0 1-3-3l7-7a6 6 0 0 1 7-8z',
  book: 'M12 6v15M3 3h5q4 0 4 3 0-3 4-3h5v15h-5q-4 0-4 3 0-3-4-3H3z',
  home: 'M3 21V9l9-6 9 6v12H3ZM9 21v-8h6v8',
  code: 'M16 18l6-6-6-6M8 6l-6 6 6 6M14 4l-4 16',
  radio: 'M3 20v-2M9 20v-7M15 20V8M21 20V3',
  menu: 'M4 6h16M4 12h16M4 18h16',
  zoom: 'M17 17l5 5M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14M7 10h6m-3-3v6',
  solar: 'M13 2 3 14h9l-1 8 10-12h-9z',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6z M8 12l3 3 5-6',
  graph: 'M3 3v18h18M6 14l4-4 4 4 7-7',
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('class', 'glyph')
  path.setAttribute('d', icons[name])
  svg.append(path)
  return svg
}

export function mountIcons() {
  for (const el of document.querySelectorAll('[data-icon]')) el.prepend(icon(el.dataset.icon))
}

export function reception({ seconds, signal, age } = {}) {
  if (age == null) return 'Aguardando sinal'
  if (signal === 'Recuperando simulação') return 'Sincronizando'
  if (seconds === 0 && age < 1.5 && signal !== 'Sinal interrompido') return 'Ao vivo'
  const strength = signal === 'Sinal fraco' ? 'Fraco · ' : signal === 'Sinal interrompido' ? 'Sem sinal · ' : ''
  return strength + 'Imagem há ' + Math.floor(age) + ' s'
}

export function node(tag, className, text) {
  const el = document.createElement(tag)
  if (className) el.className = className
  if (text != null) el.textContent = text
  return el
}

export function text(id, value) {
  const el = document.getElementById(id)
  if (el.textContent !== value) el.textContent = value
}

export function picture(type) {
  const file = { amostra: 'mineral', orbe: 'viajante', base: 'modulo' }[type]
  if (file) {
    const image = node('img', 'cargo-art')
    image.src = './' + file + '.svg'
    image.alt = ''
    return image
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS(svg.namespaceURI, 'use')
  use.setAttribute('href', './cargo.svg#' + type)
  svg.setAttribute('class', 'cargo-art')
  svg.setAttribute('aria-hidden', 'true')
  svg.append(use)
  return svg
}

export function row(symbol, name, value = '') {
  const el = node('div', 'panel-row')
  el.append(icons[symbol] ? icon(symbol) : picture(symbol), node('span', '', name), node('b', '', value))
  return el
}

export function pointCompass(id, heading) {
  const compass = document.getElementById(id)
  const degrees = Math.round(heading) % 360
  if (compass.dataset.heading === String(degrees)) return
  compass.dataset.heading = degrees
  compass.querySelector('use[href="#needle"]').setAttribute('transform', 'rotate(' + degrees + ' 36 36)')
  compass.querySelector('b').textContent = degrees + '°'
}
