import { sampler } from './mineralogy.js'
import { smooth, mix } from './valley.js'

// Curso normalizado do braço e distância livre entre as sapatas em metros.
export function gripMotion(progress, diameter, release = false) {
  const t = release ? 1 - progress : progress
  const closing = release ? 'abrindo' : 'fechando'
  return {
    t,
    reach: smooth(0, 0.42, t) * (1 - smooth(0.6, 1, t)),
    gap: mix(sampler.aperture, diameter * 0.64, smooth(0.42, 0.57, t)),
    stage:
      progress <= 0 || progress >= 1
        ? 'recolhida'
        : t >= 0.42 && t < 0.6
          ? closing
          : progress < 0.5
            ? 'estendendo'
            : 'retraindo',
  }
}

export function gripState(pose) {
  const { stage } = gripMotion(pose.grip, 0.064, pose.release)
  return { livre: !pose.grip, estado: stage }
}
