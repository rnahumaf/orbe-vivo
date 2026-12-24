// Mapas difusos CC0 do Poly Haven, em JPEG de 1024 px.
// Grass Ground, de Charlotte Baglioni, Brown Mud Rocks 01 e Aerial Asphalt 01, de Rob Tuytel.
export const groundMaterials = [
  { uniform: 'u_turf', file: 'materials/grass_ground.jpg', base: [111, 96, 67] },
  { uniform: 'u_gravel', file: 'materials/brown_mud_rocks_01.jpg', base: [98, 86, 72] },
  { uniform: 'u_asphalt', file: 'materials/aerial_asphalt_01.jpg', base: [110, 104, 108] },
]

export function loadGroundMaterials(gl) {
  return groundMaterials.map(({ uniform, file, base }) => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    // A cor média mantém o material disponível durante a decodificação ou em caso de falha.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...base, 255]))
    const image = new Image()
    image.src = new URL(file, import.meta.url).href
    image.decode()
      .then(() => {
        if (gl.isContextLost()) return
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
        gl.generateMipmap(gl.TEXTURE_2D)
      })
      .catch(() => console.warn('Material indisponível', file))
    return { uniform, texture }
  })
}
