import { cues } from '../public/cues.js'

// Velocidade, cortes de entrada e saída e duração da sobreposição (segundos).
// Os efeitos do arquivo compartilhado têm ataques e caudas diferentes.
const loops = [
  ['wind', 0.79, 1.2, 0.12, 1.55],
  ['wet', 0.69, 0.38, 0.4, 1.1],
  ['motor', 0.77, 0.85, 0.1, 0.65],
  ['gravel', 0.76, 0.08, 0.09, 0.65],
  ['servo', 1.52, 0.63, 0.39, 0.62],
  ['drag', 1.17, 0.9, 0.12, 0.92],
]

// Preparar uma vez na frequência do dispositivo. A cauda se mistura ao
// início com potência constante, terminando na amostra anterior à primeira
// do ciclo. O próprio Web Audio faz todas as voltas, inclusive sob carga.
function cycle(audio, buffer, key, head, tail, fade) {
  const [start, duration] = cues[key]
  const rate = buffer.sampleRate
  const first = Math.round((start + head) * rate)
  const end = Math.round((start + duration - tail) * rate)
  const overlap = Math.round(fade * rate)
  const length = end - first - overlap
  const loop = audio.createBuffer(buffer.numberOfChannels, length, rate)
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const input = buffer.getChannelData(channel)
    const output = loop.getChannelData(channel)
    // Remover a componente contínua, especialmente forte no motor.
    let mean = 0
    for (let i = first; i < end; i++) mean += input[i]
    mean /= end - first
    for (let i = 0; i < length; i++) output[i] = input[first + overlap + i] - mean
    for (let i = 0; i < overlap; i++) {
      const angle = (i / (overlap - 1)) * (Math.PI / 2)
      const j = length - overlap + i
      output[j] = output[j] * Math.cos(angle) + (input[first + i] - mean) * Math.sin(angle)
    }
  }
  return loop
}

// A amostra da expedição só é decodificada ao ligar o som.
export function sounds(button) {
  let audio,
    enabled = false,
    decoding = false,
    last = 0
  const tracks = new Map()
  function loop(buffer, key, rate, head, tail, fade) {
    const source = audio.createBufferSource(),
      gain = audio.createGain(),
      pan = audio.createStereoPanner()
    source.buffer = cycle(audio, buffer, key, head, tail, fade)
    source.loop = true
    gain.gain.value = 0
    source.playbackRate.value = rate
    source.connect(gain).connect(pan).connect(audio.destination)
    source.start()
    tracks.set(key, { source, volume: gain.gain, pan: pan.pan })
  }
  const menu = document.getElementById('world-menu')
  function visibility() {
    if (!audio) return
    if (!enabled || document.hidden || menu.open) audio.suspend()
    else audio.resume()
  }
  document.addEventListener('visibilitychange', visibility)
  menu.addEventListener('toggle', visibility)
  async function toggle() {
    if (decoding) return
    try {
      if (!tracks.size) {
        decoding = button.disabled = true
        audio ??= new AudioContext()
        await audio.resume()
        const response = await fetch('/expedicao.mp3')
        if (!response.ok) throw new Error('Efeitos indisponíveis.')
        const buffer = await audio.decodeAudioData(await response.arrayBuffer())
        for (const settings of loops) loop(buffer, ...settings)
      }
      enabled = !enabled
      visibility()
      button.setAttribute('aria-pressed', String(enabled))
      button.title = enabled ? 'Silenciar (S)' : 'Ligar som (S)'
    } catch {
      for (const { source } of tracks.values()) source.stop()
      tracks.clear()
      button.title = 'Áudio indisponível. Tentar novamente (S)'
    } finally {
      decoding = button.disabled = false
    }
  }
  button.disabled = false
  button.addEventListener('click', toggle)
  function mix(pose, camera) {
    if (!enabled || audio.currentTime - last < 0.065) return
    last = audio.currentTime
    const side = camera.matrixWorld.elements[0]
    const level = Math.min(1, 2.6 / camera.position.distanceTo(pose.center))
    const wind = 0.6 + 0.4 * Math.sin(last * 0.65)
    function set(key, volume, position) {
      const track = tracks.get(key)
      track.volume.setTargetAtTime(volume, last, 0.09)
      track.pan.setTargetAtTime(side * position, last, 0.1)
    }
    set('wind', (0.04 + 0.043 * wind) * (1 - 0.92 * pose.shelter), 0.16)
    set('wet', 0.093 * Math.max(0, 1 - pose.center.x / 7), -0.72)
    set('drag', pose.drilling * 0.19 * level, 0.2)
    set('motor', pose.speed * 0.23 * level, -0.13)
    set('gravel', pose.speed * 0.29 * level, -0.13)
    set('servo', pose.scan * 0.12 * level, 0.35)
  }
  return { toggle, mix }
}
