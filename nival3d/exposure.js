export const sensorWidth = 192
export const sensorHeight = 120
export const rawPrefix = 'rgb24:'
const rgbBytes = sensorWidth * sensorHeight * 3

// A leitura reserva usa os mesmos pixels do visor, de cima para baixo,
// sem depender do codificador de imagem do navegador.
export function rawExposure(rgb) {
  if (rgb.length !== rgbBytes) throw new RangeError('Dimensões incorretas do visor.')
  let data = ''
  for (let i = 0; i < rgb.length; i += 4096) data += String.fromCharCode(...rgb.subarray(i, i + 4096))
  return rawPrefix + btoa(data)
}

export function validRaw(image) {
  return (
    typeof image === 'string' &&
    image.length === rawPrefix.length + (rgbBytes * 4) / 3 &&
    image.startsWith(rawPrefix) &&
    /^[a-zA-Z0-9+/]+$/.test(image.slice(rawPrefix.length))
  )
}

// Aceitar somente a pequena exposição JPEG do instrumento. Não encaminhar
// URLs externas nem anexos vindos do rádio para o provedor.
export function validJpeg(image) {
  const prefix = 'data:image/jpeg;base64,'
  if (typeof image !== 'string' || image.length > 32768 || !image.startsWith(prefix)) return false
  let data
  try {
    data = atob(image.slice(prefix.length))
  } catch {
    return false
  }
  const byte = i => data.charCodeAt(i),
    word = i => (byte(i) << 8) | byte(i + 1)
  if (word(0) !== 0xffd8 || word(data.length - 2) !== 0xffd9) return false
  for (let i = 2; i + 9 < data.length && byte(i) === 255;) {
    if (byte(i + 1) === 0xc0 || byte(i + 1) === 0xc2)
      return word(i + 5) === sensorHeight && word(i + 7) === sensorWidth
    const length = word(i + 2)
    if (length < 2) break
    i += length + 2
  }
  return false
}
