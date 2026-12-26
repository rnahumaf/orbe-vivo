import { clamp, dist, noise, UNIT } from './land.js'

// Efeitos originais pré-renderizados, em segundos de expedicao.mp3.
const cues = {
  motor: [0,4.2],
  loaded: [4.2,7.05],
  sand: [11.25,4.9],
  gravel: [16.15,5.2],
  wet: [21.35,6.6],
  rain: [27.95,2.9],
  radio: [30.85,2.85],
  servo: [33.7,3.2],
  clamp: [36.9,1],
  hit: [37.9,1.85],
  wind: [39.75,8.65],
  drag: [48.4,4.5],
  thunder: [52.9,3.2],
  static: [56.1,3.9],
}

// A telemetria mede o centro em m/s. Os eixos usam unidades do mapa
// por segundo e continuam girando mesmo numa curva sobre o próprio eixo.
function wheelSpeed(p, acoustic) {
  const wheels = Math.max(Math.abs(p.left), Math.abs(p.right)) / UNIT
  return clamp(Math.max(Math.abs(acoustic.speed), wheels) / 3, 0, 1)
}

function sameRun(last, s) {
  return last && last.sceneId === s.sceneId && last.player === s.player && last.t <= s.t &&
    (!s.playback || s.t === last.t || last.playback?.next?.t === s.t)
}
function repeated(last, s) {
  // O primeiro trecho parte da foto mostrada ao preencher a reserva.
  // Quando ele começa, retome o motor e anote o próximo instante.
  return last?.t === s.t && (!s.playback?.next || last.playback?.next)
}

// WebKit de alguns ambientes oferece apenas o elemento de mídia. Nesse
// caso toque uma única faixa por vez, sem insistir em um contexto ausente.
function singleChannel() {
  const player = new Audio()
  player.preload = 'none'
  player.src = '/expedicao.mp3'
  let enabled = false, last, timer, source
  const stop = () => { clearTimeout(timer); player.pause(); source = null }
  const silence = () => { stop(); last = null }
  function play(key) {
    if (!enabled || source === key) return
    if (!key) return silence()
    source = key
    const [start] = cues[key]
    player.currentTime = start
    player.volume = 0.3
    player.play().catch(() => { if (source === key) stop() })
  }
  player.ontimeupdate = () => {
    if (!source) return
    const [start, length] = cues[source]
    if (player.currentTime > start + length - 0.22) {
      if (['hit', 'servo', 'radio'].includes(source)) stop()
      else player.currentTime = start
    }
  }
  return {
    toggle() {
      enabled = !enabled
      if (enabled) play('radio')
      else silence()
      return enabled
    },
    update(s) {
      if (!enabled || !s.acoustic || s.paused || s.ended || s.link.signal === 'Sinal interrompido') return silence()
      if (last && !sameRun(last, s)) silence()
      if (repeated(last, s)) return
      const p = s.body
      if (last && p.impactAt > last.t) play('hit')
      else if (last && p.servoAt > last.t) play('servo')
      else if (!['hit', 'servo', 'radio'].includes(source)) {
        const moving = wheelSpeed(p, s.acoustic) > 0.001
        play(moving ? p.tow ? 'drag' : 'motor' : s.weather.endsWith('água') ? 'rain' : 'wind')
      }
      last = s
      clearTimeout(timer)
      timer = setTimeout(stop, 2100)
    },
    silence, playSpeak: () => play('radio'), radio: () => play('radio'),
  }
}

export function createSoundscape() {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext
  if (!Context) return singleChannel()
  let audio, buffer, output, enabled = false, last, freeze, nextThunder = 0
  const loops = new Map()
  const playing = new Set()
  function start(name, volume, rate = 1, continuous = false, pan = 0) {
    if (!enabled || !buffer) return
    const [first, length] = cues[name]
    const node = audio.createBufferSource(), gain = audio.createGain()
    node.buffer = buffer
    const variation = noise(first * 100, Math.round((last?.t ?? 0) * 20), 7)
    node.playbackRate.value = rate * (0.96 + variation * 0.08)
    gain.gain.value = continuous ? 0 : volume
    node.connect(gain)
    if (pan && audio.createStereoPanner) {
      const stereo = audio.createStereoPanner()
      stereo.pan.value = clamp(pan, -1, 1)
      gain.connect(stereo).connect(output)
    } else gain.connect(output)
    playing.add(node)
    node.onended = () => playing.delete(node)
    const loop = { node, gain: gain.gain }
    if (continuous) {
      loops.set(name, loop)
      node.loop = true
      node.loopStart = first
      node.loopEnd = first + length
      node.start(0, first + variation * length * 0.65)
    } else node.start(0, first, length)
    return loop
  }
  function layer(name, amount, rate = 1) {
    if (!loops.has(name) && amount > 0.001) start(name, amount, rate, true)
    const track = loops.get(name)
    if (!track) return
    if (amount !== track.amount) track.gain.setTargetAtTime(amount, audio.currentTime, 0.12)
    if (rate !== track.rate) track.node.playbackRate.setTargetAtTime(rate, audio.currentTime, 0.18)
    track.amount = amount
    track.rate = rate
    if (amount === 0) {
      track.node.stop(audio.currentTime + 0.6)
      loops.delete(name)
    }
  }
  function silence() {
    clearTimeout(freeze)
    for (const node of playing) node.stop()
    playing.clear()
    loops.clear()
    last = null
  }
  // Os sinais sonoros usam os mesmos recortes originais do rádio e das
  // pinças. A direção vem do pacote exibido, nunca da posição futura.
  function instruments(s, heading, near) {
    if (!last || !s.expedition?.science || s.t - last.t > 2.5) return
    const signals = s.expedition.science.signals
    const previous = last.expedition?.science?.signals ?? []
    const found = signals.find((o) => !previous.some((p) => p.id === o.id))
    const plan = s.plan
    const scanning = plan?.kind === 'pesquisa' && plan.start > last.t
    if (!scanning && !found) return
    const point = scanning ? signals.find((o) => o.id === plan.signal) : found
    const ratio = point ? ((point.x - s.body.x) * Math.cos(heading) + (point.y - s.body.y) * Math.sin(heading)) / 36 : 0
    if (found) start('radio', 0.14 * near, 1.65, false, ratio)
    if (scanning) {
      if (plan.op === 'probe') start('gravel', 0.16 * near, 2.6, false, ratio)
      else if (plan.op === 'craft') start('loaded', 0.16 * near, 1.8)
      else start('servo', 0.2 * near, plan.op === 'measure' ? 1.7 : 1.1, false, ratio)
    }
  }
  function update(s, center, heading = 0) {
    if (!enabled || !buffer || !s.acoustic || s.paused || s.ended) return silence()
    if (s.link.signal === 'Sinal interrompido') {
      if (last) {
        silence()
        start('static', 0.14)
      }
      return
    }
    if (last && !sameRun(last, s)) {
      silence()
      nextThunder = 0
    }
    if (repeated(last, s)) return
    clearTimeout(freeze)
    // Um recibo repetido não pode religar o som de uma exposição vencida.
    freeze = setTimeout(() => {
      for (const key of loops.keys()) layer(key, 0)
    }, 2100)
    const p = s.body, a = s.acoustic
    const near = clamp(1 - dist(center, p) / 158, 0, 1)
    const load = clamp(p.esforco, 0, 1)
    const speed = wheelSpeed(p, a)
    const speedRate = 0.68 + speed * 0.46 + load * 0.26
    const outside = a.shelter ? 0.2 : 1
    const rain = s.weather.endsWith('água')
    const surface = a.wet > 22 ? 'wet' : a.soil === 'areia' ? 'sand' : 'gravel'
    layer('wind', (0.065 + clamp(a.gust / 260, 0, 0.33)) * outside, 0.8 + 0.006 * a.gust)
    layer('static', s.link.signal === 'Sinal fraco' ? 0.09 : 0)
    layer('rain', rain ? 0.24 * outside : 0, 0.97 + 0.08 * Math.cos(s.t))
    layer('motor', speed * near * (0.32 - load * 0.15), speedRate)
    layer('loaded', speed * load * near * 0.36, speedRate * 0.89)
    for (const key of ['wet', 'sand', 'gravel']) layer(key, surface === key ? speed * near * 0.34 : 0, speedRate)
    layer('drag', p.tow ? speed * near * clamp(0.1 + p.tow.kg / 12, 0, 0.4) : 0, speedRate)
    if (rain && s.t > nextThunder) {
      start('thunder', 0.3 * outside)
      nextThunder = s.t + 22 + noise(Math.floor(s.t), s.player, 57) * 40
    }
    instruments(s, heading, near)
    if (last && p.impactAt > last.t) start('hit', 0.5 * near)
    if (last && p.servoAt > last.t) start('servo', 0.25 * near, speedRate)
    if (last && p.items.length !== last.body.items.length) start('clamp', 0.38 * near)
    last = s
  }
  return {
    toggle() {
      if (!audio) {
        audio = new Context()
        output = audio.createDynamicsCompressor()
        output.connect(audio.destination)
        fetch('/expedicao.mp3').then((r) => r.arrayBuffer()).then((data) => audio.decodeAudioData(data))
          .then((result) => { buffer = result }).catch(() => console.warn('Efeitos de campo indisponíveis.'))
      }
      enabled = !enabled
      if (enabled) audio.resume()
      else { silence(); audio.suspend() }
      return enabled
    },
    update, silence, playSpeak: () => start('radio', 0.2), radio: () => start('static', 0.12),
  }
}
