import { pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto'

const rounds = 600000
const salt = () => randomBytes(16).toString('base64url')
const derive = (password, value) => pbkdf2Sync(password, value, rounds, 32, 'sha256')

export function passwordHash(password) {
  const value = salt()
  return ['pbkdf2-sha256', rounds, value, derive(password, value).toString('base64url')].join('$')
}

export function matchesPassword(password, stored) {
  const [algorithm, cost, value, expected] = (stored ?? '').split('$')
  // Mesmo custo de derivação para um usuário desconhecido ou ainda sem senha.
  const actual = derive(password, value || salt())
  const bytes = Buffer.from(expected ?? '', 'base64url')
  return algorithm === 'pbkdf2-sha256' && cost === String(rounds) && bytes.length === actual.length &&
    timingSafeEqual(actual, bytes)
}
