import { clamp, stream } from './land.js'
import { moisture, terrain } from './soil.js'

// Paisagem sonora espacial procedural 100% Web Audio API (sem arquivos externos).
// Reage em tempo real à distância do rio, vento, chuva, hora do dia, fauna e movimento do Orbe.

export function createSoundscape() {
  let ctx = null
  let master = null
  let enabled = false
  let ready = false

  // Nós contínuos de ambiente
  let riverGain, riverFilter, riverShimmerGain
  let windGain, windFilter
  let rainGain, rainHighGain
  let rollGain, rollFilter

  let nextBirdAt = 2.5
  let nextCricketAt = 1.8
  let nextFrogAt = 5.0
  let thunderCooldown = 0
  let lastWall = performance.now()

  function makeNoiseBuffer(type, seconds = 4) {
    const len = Math.floor(ctx.sampleRate * seconds)
    const buf = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const out = buf.getChannelData(ch)
      let b0 = 0,
        b1 = 0,
        b2 = 0,
        b3 = 0,
        b4 = 0,
        b5 = 0,
        b6 = 0
      let lastOut = 0
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1
        if (type === 'white') {
          out[i] = white * 0.45
        } else if (type === 'pink') {
          b0 = 0.99886 * b0 + white * 0.0555179
          b1 = 0.99332 * b1 + white * 0.0750759
          b2 = 0.969 * b2 + white * 0.153852
          b3 = 0.8665 * b3 + white * 0.3104856
          b4 = 0.55 * b4 + white * 0.5329522
          b5 = -0.7616 * b5 - white * 0.016898
          out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055
          b6 = white * 0.115926
        } else {
          // Brown noise suave
          lastOut = (lastOut + 0.02 * white) / 1.02
          out[i] = lastOut * 2.2
        }
      }
      // Crossfade nas extremidades para loop completamente imperceptível
      const fade = Math.min(2048, Math.floor(len * 0.05))
      for (let i = 0; i < fade; i++) {
        const t = i / fade
        out[i] = out[i] * t + out[len - fade + i] * (1 - t)
      }
    }
    return buf
  }

  function loopNoise(buffer) {
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.start()
    return src
  }

  function init() {
    if (ready) return
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    ctx = new AudioCtx()
    master = ctx.createGain()
    master.gain.value = 0.0001

    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 4
    master.connect(comp)
    comp.connect(ctx.destination)

    const pinkBuf = makeNoiseBuffer('pink', 5)
    const brownBuf = makeNoiseBuffer('brown', 5)
    const whiteBuf = makeNoiseBuffer('white', 4)

    // 1. Rio corrente (corpo grave + cintilação de corredeira)
    const rSrc1 = loopNoise(brownBuf)
    riverFilter = ctx.createBiquadFilter()
    riverFilter.type = 'bandpass'
    riverFilter.frequency.value = 420
    riverFilter.Q.value = 0.75
    riverGain = ctx.createGain()
    riverGain.gain.value = 0.0001
    rSrc1.connect(riverFilter)
    riverFilter.connect(riverGain)
    riverGain.connect(master)

    const rSrc2 = loopNoise(pinkBuf)
    const rShimF = ctx.createBiquadFilter()
    rShimF.type = 'bandpass'
    rShimF.frequency.value = 1850
    rShimF.Q.value = 1.4
    riverShimmerGain = ctx.createGain()
    riverShimmerGain.gain.value = 0.0001
    rSrc2.connect(rShimF)
    rShimF.connect(riverShimmerGain)
    riverShimmerGain.connect(master)

    // 2. Brisa nas copas das árvores
    const wSrc = loopNoise(pinkBuf)
    windFilter = ctx.createBiquadFilter()
    windFilter.type = 'bandpass'
    windFilter.frequency.value = 380
    windFilter.Q.value = 1.1
    windGain = ctx.createGain()
    windGain.gain.value = 0.0001
    wSrc.connect(windFilter)
    windFilter.connect(windGain)
    windGain.connect(master)

    // 3. Chuva (folhagem + névoa fina)
    const rnSrc1 = loopNoise(pinkBuf)
    const rnF1 = ctx.createBiquadFilter()
    rnF1.type = 'lowpass'
    rnF1.frequency.value = 1600
    rainGain = ctx.createGain()
    rainGain.gain.value = 0.0001
    rnSrc1.connect(rnF1)
    rnF1.connect(rainGain)
    rainGain.connect(master)

    const rnSrc2 = loopNoise(whiteBuf)
    const rnF2 = ctx.createBiquadFilter()
    rnF2.type = 'highpass'
    rnF2.frequency.value = 3400
    rainHighGain = ctx.createGain()
    rainHighGain.gain.value = 0.0001
    rnSrc2.connect(rnF2)
    rnF2.connect(rainHighGain)
    rainHighGain.connect(master)

    // 4. Atrito orgânico de rolamento do Orbe na grama/barro/ponte
    const rollSrc = loopNoise(pinkBuf)
    rollFilter = ctx.createBiquadFilter()
    rollFilter.type = 'bandpass'
    rollFilter.frequency.value = 720
    rollFilter.Q.value = 1.6
    rollGain = ctx.createGain()
    rollGain.gain.value = 0.0001
    rollSrc.connect(rollFilter)
    rollFilter.connect(rollGain)
    rollGain.connect(master)

    ready = true
  }

  function playBird(pan = 0) {
    if (!ready || !enabled) return
    const now = ctx.currentTime
    const notes = 2 + Math.floor(Math.random() * 2)
    const baseFreq = 2500 + Math.random() * 1400
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (panner) {
      panner.pan.value = clamp(pan, -0.85, 0.85)
      panner.connect(master)
    }
    const dest = panner || master
    for (let i = 0; i < notes; i++) {
      const t0 = now + i * (0.11 + Math.random() * 0.06)
      const dur = 0.075 + Math.random() * 0.05
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      const f0 = baseFreq * (0.9 + Math.random() * 0.25)
      osc.frequency.setValueAtTime(f0, t0)
      osc.frequency.exponentialRampToValueAtTime(f0 * (Math.random() > 0.5 ? 1.24 : 0.82), t0 + dur)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.linearRampToValueAtTime(0.022, t0 + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      osc.connect(g)
      g.connect(dest)
      osc.start(t0)
      osc.stop(t0 + dur + 0.02)
    }
  }

  function playCricket(pan = 0) {
    if (!ready || !enabled) return
    const now = ctx.currentTime
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (panner) {
      panner.pan.value = clamp(pan, -0.85, 0.85)
      panner.connect(master)
    }
    const dest = panner || master
    const freq = 4150 + Math.random() * 420
    for (let i = 0; i < 4; i++) {
      const t0 = now + i * 0.055
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t0)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.linearRampToValueAtTime(0.011, t0 + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.042)
      osc.connect(g)
      g.connect(dest)
      osc.start(t0)
      osc.stop(t0 + 0.05)
    }
  }

  function playFrog(pan = 0) {
    if (!ready || !enabled) return
    const now = ctx.currentTime
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (panner) {
      panner.pan.value = clamp(pan, -0.75, 0.75)
      panner.connect(master)
    }
    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const g = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(165 + Math.random() * 40, now)
    osc.frequency.exponentialRampToValueAtTime(240 + Math.random() * 30, now + 0.14)
    filter.type = 'bandpass'
    filter.frequency.value = 540
    filter.Q.value = 4.5
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.024, now + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19)
    osc.connect(filter)
    filter.connect(g)
    g.connect(panner || master)
    osc.start(now)
    osc.stop(now + 0.22)
  }

  function playThunder() {
    if (!ready || !enabled) return
    const delay = 0.65 + Math.random() * 0.9
    const now = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = makeNoiseBuffer('brown', 3.2)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(140, now)
    lp.frequency.exponentialRampToValueAtTime(52, now + 2.8)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.16, now + 0.28)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.0)
    src.connect(lp)
    lp.connect(g)
    g.connect(master)
    src.start(now)
    src.stop(now + 3.1)
  }

  function playPlace(kind) {
    if (!ready || !enabled) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    const f = kind === 'pedra' ? 140 : kind === 'tronco' ? 185 : 290
    osc.frequency.setValueAtTime(f, now)
    osc.frequency.exponentialRampToValueAtTime(f * 0.45, now + 0.09)
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.06, now + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11)
    osc.connect(g)
    g.connect(master)
    osc.start(now)
    osc.stop(now + 0.13)
  }

  function playSpeak() {
    if (!ready || !enabled) return
    const now = ctx.currentTime
    // Sussurro harmônico orgânico de gota/cristal quando o Orbe fala
    for (const [i, freq] of [523.25, 659.25].entries()) {
      const t0 = now + i * 0.07
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t0)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.linearRampToValueAtTime(0.022, t0 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34)
      osc.connect(g)
      g.connect(master)
      osc.start(t0)
      osc.stop(t0 + 0.38)
    }
  }

  function playCare(kind) {
    if (!ready || !enabled) return
    const now = ctx.currentTime
    const notes =
      kind === 'carinho'
        ? [
            [392.0, 0, 0.45, 0.024],
            [493.88, 0.06, 0.48, 0.022],
            [587.33, 0.13, 0.52, 0.02],
          ]
        : kind === 'cocegas'
          ? [
              [659.25, 0, 0.12, 0.025],
              [783.99, 0.07, 0.12, 0.025],
              [987.77, 0.14, 0.16, 0.024],
              [1174.66, 0.21, 0.2, 0.02],
            ]
          : [
              [349.23, 0, 0.14, 0.03],
              [523.25, 0.08, 0.28, 0.024],
            ]
    for (const [freq, delay, dur, vol] of notes) {
      const t0 = now + delay
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = kind === 'cocegas' ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(freq, t0)
      if (kind === 'carinho') osc.frequency.exponentialRampToValueAtTime(freq * 1.015, t0 + dur)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.linearRampToValueAtTime(vol, t0 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      osc.connect(g)
      g.connect(master)
      osc.start(t0)
      osc.stop(t0 + dur + 0.03)
    }
  }

  function setEnabled(on) {
    enabled = Boolean(on)
    if (enabled) {
      init()
      if (ctx?.state === 'suspended') ctx.resume().catch(() => {})
    }
    if (ready) {
      const now = ctx.currentTime
      master.gain.setTargetAtTime(enabled ? 0.65 : 0.0001, now, 0.14)
    }
  }

  function update(scene, state, focus, info) {
    if (!ready || !enabled || !scene || !state || !focus) return
    if (ctx.state === 'suspended') return
    const nowWall = performance.now()
    const dt = clamp((nowWall - lastWall) / 1000, 0.005, 0.2)
    lastWall = nowWall

    const t = ctx.currentTime
    const paused = Boolean(state.id && state.paused)
    const s = { ...scene, ...state }
    const atmo = info?.atmo
    const rain = state.weather === 'Chuva' ? 1 : 0
    const cloudy = state.weather === 'Nublado' ? 1 : 0
    const night = atmo ? atmo.nightAmt : 0

    // Distância espacial do ponto focal ao rio
    const ry = stream(focus.x, state.seed)
    const distRiver = Math.max(0, Math.abs(focus.y - ry) - state.level)
    const riverProx = Math.exp(-distRiver / 95) * (paused ? 0.35 : 1)
    riverGain.gain.setTargetAtTime(0.005 + riverProx * 0.18, t, 0.22)
    riverFilter.frequency.setTargetAtTime(310 + riverProx * 380 + Math.sin(t * 0.7) * 45, t, 0.25)
    riverShimmerGain.gain.setTargetAtTime(riverProx * 0.048, t, 0.22)

    // Brisa oscilando naturalmente nas folhas
    const gust = 0.55 + 0.45 * Math.sin(t * 0.31) * Math.cos(t * 0.19)
    const windAmt = (0.045 + cloudy * 0.035 + rain * 0.065) * gust * (paused ? 0.3 : 1)
    windGain.gain.setTargetAtTime(windAmt, t, 0.3)
    windFilter.frequency.setTargetAtTime(290 + gust * 420 + rain * 220, t, 0.3)

    // Chuva
    rainGain.gain.setTargetAtTime(rain * (paused ? 0.05 : 0.24), t, 0.35)
    rainHighGain.gain.setTargetAtTime(rain * (paused ? 0.01 : 0.052), t, 0.35)

    // Trovão suave sincronizado ao clarão distante
    thunderCooldown = Math.max(0, thunderCooldown - dt)
    if (info?.lightning > 0.65 && thunderCooldown <= 0) {
      thunderCooldown = 9
      playThunder()
    }

    // Foley de rolamento do Orbe adaptado à superfície (grama / barro / ponte)
    const speed = info?.speed ?? 0
    const rolling = !paused && !state.body.held && (state.body.height || 0) < 0.8 && speed > 1.2
    if (rolling) {
      const groundKind = terrain(s, state.body.x, state.body.y)
      const wet = moisture(s, state.body.x, state.body.y)
      const freq = groundKind === 'ponte' ? 280 : groundKind === 'barro' ? 420 : 840 - wet * 240
      rollFilter.frequency.setTargetAtTime(freq, t, 0.08)
      rollGain.gain.setTargetAtTime(clamp(speed / 28, 0, 1) * 0.065, t, 0.08)
    } else {
      rollGain.gain.setTargetAtTime(0.0001, t, 0.08)
    }

    if (paused) return

    // Fauna acústica: aves de dia, grilos à noite, pererecas junto ao rio
    nextBirdAt -= dt
    if (nextBirdAt <= 0) {
      nextBirdAt = 4.2 + Math.random() * 7.5
      if (night < 0.45 && rain < 0.5) playBird((Math.random() - 0.5) * 1.4)
    }
    nextCricketAt -= dt
    if (nextCricketAt <= 0) {
      nextCricketAt = 1.6 + Math.random() * 3.0
      if (night > 0.35 && rain < 0.5) playCricket((Math.random() - 0.5) * 1.5)
    }
    nextFrogAt -= dt
    if (nextFrogAt <= 0) {
      nextFrogAt = 5.0 + Math.random() * 9.0
      if (riverProx > 0.25 && (night > 0.25 || rain > 0.5)) playFrog((Math.random() - 0.5) * 1.1)
    }
  }

  return {
    get enabled() {
      return enabled
    },
    toggle() {
      setEnabled(!enabled)
      return enabled
    },
    setEnabled,
    update,
    playPlace,
    playSpeak,
    playCare,
  }
}
