import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

// Perfil scrypt de 32 MiB. Os parâmetros pertencem ao servidor, inclusive
// ao conferir um verificador persistido. O cliente não escolhe o custo.
const params = { N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 }
const profile = ['scrypt', params.N, params.r, params.p].join(':')
const salt = () => randomBytes(16).toString('base64url')
const derive = (password, value) => scryptSync(password, value, 32, params)

export function passwordHash(password) {
  const value = salt()
  return [profile, value, derive(password, value).toString('base64url')].join('$')
}

export function matchesPassword(password, stored) {
  const [algorithm, value, expected] = (stored ?? '').split('$')
  // Mesmo custo de derivação para um usuário desconhecido ou ainda sem senha.
  const actual = derive(password, value || salt())
  const bytes = Buffer.from(expected ?? '', 'base64url')
  return algorithm === profile && bytes.length === actual.length &&
    timingSafeEqual(actual, bytes)
}
