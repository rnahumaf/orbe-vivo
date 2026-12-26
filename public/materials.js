// Mapas CC0 do Poly Haven em 1024 px. As fontes ficam no README.
export const groundMaterials = [
  { uniform: 'u_gravel', file: 'materials/brown_mud_rocks_01.jpg', base: [98, 86, 72] },
  { uniform: 'u_asphalt', file: 'materials/aerial_asphalt_01.jpg', base: [110, 104, 108] },
  { uniform: 'sandAlbedo', file: 'materials/sandy_gravel_Diffuse.jpg', base: [155, 130, 99] },
  { uniform: 'sandNormal', file: 'materials/sandy_gravel_nor_gl.jpg', base: [128, 128, 255] },
  { uniform: 'sandArm', file: 'materials/sandy_gravel_arm.jpg', base: [255, 204, 0] },
  { uniform: 'rustAlbedo', file: 'materials/rusty_metal_sheet_Diffuse.jpg', base: [128, 95, 64] },
  { uniform: 'rustNormal', file: 'materials/rusty_metal_sheet_nor_gl.jpg', base: [128, 128, 255] },
  { uniform: 'rustArm', file: 'materials/rusty_metal_sheet_arm.jpg', base: [255, 151, 128] },
]

export function loadGroundMaterials(gl, ready) {
  const pending = []
  const materials = groundMaterials.map(({ uniform, file, base }) => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    // A cor média mantém o material disponível durante a decodificação ou em caso de falha.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...base, 255]))
    const image = new Image()
    image.src = new URL(file, import.meta.url).href
    pending.push(image.decode()
      .then(() => {
        if (gl.isContextLost()) return
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
        gl.generateMipmap(gl.TEXTURE_2D)
      })
      .catch(() => console.warn('Material indisponível', file)))
    return { uniform, texture }
  })
  // Uma foto parada também precisa receber as texturas decodificadas.
  // Agrupe os oito envios em um único pedido de desenho.
  if (ready) Promise.all(pending).then(() => { if (!gl.isContextLost()) ready() })
  return materials
}
