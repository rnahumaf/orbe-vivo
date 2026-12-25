import { clamp, dist } from './land.js'

// O áudio começa somente após o clique em Som. A vedação abafa as rajadas.
export function createSoundscape() {
  let audio, vento, filtro, motor, ganhoMotor, ativo = false, ultima = 0
  function iniciar() {
    audio = new AudioContext()
    const amostras = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate)
    const dados = amostras.getChannelData(0)
    for (let i = 0; i < dados.length; i++) dados[i] = Math.random() * 2 - 1
    const ruido = audio.createBufferSource()
    ruido.loop = true
    ruido.buffer = amostras
    filtro = audio.createBiquadFilter()
    filtro.type = 'lowpass'
    vento = audio.createGain()
    vento.gain.value = 0
    ruido.connect(filtro).connect(vento).connect(audio.destination)
    ruido.start()
    motor = audio.createOscillator()
    motor.type = 'triangle'
    ganhoMotor = audio.createGain()
    ganhoMotor.gain.value = 0
    motor.connect(ganhoMotor).connect(audio.destination)
    motor.start()
  }
  function notas(valores) {
    if (!ativo) return
    for (const [i, valor] of valores.entries()) {
      const oscilador = audio.createOscillator(), ganho = audio.createGain()
      const t = audio.currentTime + i * 0.095
      oscilador.frequency.value = valor
      ganho.gain.setValueAtTime(0, t)
      ganho.gain.linearRampToValueAtTime(0.052, t + 0.017)
      ganho.gain.exponentialRampToValueAtTime(0.0001, t + 0.32)
      oscilador.connect(ganho).connect(audio.destination)
      oscilador.start(t)
      oscilador.stop(t + 0.35)
    }
  }
  return {
    toggle() {
      if (!audio) iniciar()
      ativo = !ativo
      if (ativo) audio.resume()
      else audio.suspend()
      notas([392, 587])
      return ativo
    },
    update(s, centro) {
      if (!ativo || audio.currentTime - ultima < 0.095) return
      ultima = audio.currentTime
      const distancia = clamp(1 - dist(centro, s.body) / 160, 0, 1)
      const r = s.vento / 83
      const volume = s.ended || s.paused ? 0 : s.inside ? 0.22 : 1
      vento.gain.setTargetAtTime((0.11 + 0.21 * r) * volume, ultima, 0.28)
      filtro.frequency.setTargetAtTime(220 + 1300 * r + Math.sin(s.t) * 110, ultima, 0.2)
      motor.frequency.setTargetAtTime(52 + s.body.esforco * 120, ultima, 0.1)
      ganhoMotor.gain.setTargetAtTime(s.body.esforco * 0.052 * distancia * volume, ultima, 0.1)
    },
    playCare: (tipo) => notas(tipo === 'pilha' ? [440, 660, 880] : tipo === 'cocegas' ? [740, 990, 740] : [523, 660]),
    playPlace: () => notas([245, 165]),
    playSpeak: () => notas([659, 587, 784]),
    radio: () => notas([440, 554, 440]),
  }
}
