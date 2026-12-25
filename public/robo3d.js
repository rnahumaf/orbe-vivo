import { bagLoad, clamp } from './land.js'
import { Montagem, material, medidasConteiner } from './geometria.js'

const grafite = 0x243237, junta = 0x536361, esmalte = 0x29bfa9, claro = 0xfff3cf, cobre = 0xf89a42

export function mala3D(m, itens, noChao = false) {
  const altura = 3.4 + 2.2 * bagLoad(itens).fillRatio
  const k = noChao ? 0 : 0.3
  m.caixa(0, 0, altura / 2, 5.4, 2.65, altura, 0x965a32)
  m.caixa(0, 0, altura - 0.25, 5.65, 2.85, 0.65, cobre)
  for (const x of [-1.65, 1.65]) m.caixa(x, 0, altura / 2, 0.45, 2.98, altura + k, grafite)
  m.caixa(0, -1.48, altura / 2, 1.6, 0.1, 0.7, claro)
}

// Eixo Y local para a frente; o visor se move independentemente das esteiras.
export function robo3D(lote, s, corpo, fase = 0) {
  const p = s.body
  const desligado = p.desligado || s.ended
  const acao = s.plan?.kind, proximo = s.plan?.points?.[s.plan.cursor] ?? s.plan?.ponto
  const tempo = s.t
  const gesto = !desligado && s.care?.kind, duracao = tempo - (s.care?.at ?? tempo)
  const pirueta = gesto && s.care.gesture === 'pirueta' ? 2 * Math.PI * duracao / 3.5 : 0
  const vibracao = gesto === 'cocegas' ? 0.28 * Math.sin(duracao * 18) : 0
  const olhar = (o) => Math.atan2(p.x - o.x, o.y - p.y)
  const giro = p.inside ? medidasConteiner.giro : (proximo ? olhar(proximo) : -0.22) + pirueta + vibracao
  const vertical = p.held ? 10 : p.inside ? medidasConteiner.piso : corpo.z ?? p.z
  const base = new Montagem(lote, corpo.x, corpo.y, vertical, giro)
  const tinta = p.oxidacao > 55 ? 0x967058 : esmalte
  const pulsando = s.care?.gesture === 'luzes' && Math.sin(tempo * 12) > 0
  const sinal = desligado ? 0x444847 : p.bateria < 20 ? 0xff5329 : pulsando ? 0xffc448 : 0x75ffef
  const led = desligado ? material.vidro : material.luz
  const cavando = acao === 'escavação' || acao === 'desmontagem'
  const alavanca = cavando ? 0.8 + 0.72 * Math.sin(tempo * 5) : 0.1
  const carroceria = base.junta(0, 0, 0.06 * Math.sin(fase * 2))
  carroceria.caixa(0, 0, 2, 8.8, 7.6, 2.35, grafite)
  carroceria.caixa(0, 0, 3.9, 7.9, 7.5, 2.1, tinta)
  carroceria.caixa(0, 0, 4.92, 8.2, 7.8, 0.44, claro)
  carroceria.caixa(0, 3.88, 3.9, 4.4, 0.35, 1.15, grafite)
  for (let i = 0; i < 5; i++) {
    const ativo = !desligado && p.bateria > 20 * i
    carroceria.caixa(-1.55 + 0.78 * i, 4.08, 3.9, 0.54, 0.14, 0.62,
      ativo ? sinal : junta, ativo ? material.luz : material.vidro)
  }
  if (p.bagWorn) mala3D(carroceria.junta(0, -4.7, 2.8), p.items)
  for (const lado of [-1, 1]) {
    const x = 4.9 * lado
    const esteira = base.junta(x, 0, 0)
    esteira.caixa(0, 0, 1.96, 2.9, 8.6, 3.42, grafite, material.borracha)
    for (const y of [-3.7, 0, 3.7]) {
      esteira.tubo([-1.5, y, 1.97], [1.5, y, 1.97], 1.95, grafite, 12, material.borracha)
      esteira.tubo([1.49 * lado, y, 1.97], [1.58 * lado, y, 1.97], 1.32, junta, 10)
      esteira.tubo([1.58 * lado, y, 1.97], [1.69 * lado, y, 1.97], 0.64, cobre)
    }
    for (let i = 0; i < 8; i++) {
      const y = -4.2 + ((i * 1.05 + fase) % 8.4)
      esteira.caixa(0, y, 3.87, 3.1, 0.62, 0.31, 0x435052, material.borracha)
    }
    carroceria.caixa(x, 0, 4.33, 2.98, 7.9, 0.55, tinta)
    carroceria.caixa(x, 2.57, 4.64, 3.04, 0.73, 0.11, claro)
    // No abrigo, recolha as pinças e a antena para não atravessar a porta e o teto.
    const braco = carroceria.junta(lado * 4.6, p.inside ? 0.65 : 2.4, 5.25)
    braco.tubo([0, 0, 0], [lado, 1.7, 0.85], 0.6, junta)
    braco.tubo([lado, 1.7, 0.85], [lado, 4.3, -1 - alavanca], 0.54, cobre)
    braco.tubo([lado - 0.72, 1.7, 0.85], [lado + 0.72, 1.7, 0.85], 0.89, grafite)
    braco.caixa(lado, 4.32, -1.3 - alavanca, 2.1, 1.16, 0.83, claro)
    for (const pinça of [-0.8, 0.8]) {
      braco.caixa(lado + pinça, 4.85, -2.1 - alavanca, 0.52, 1.2, 1.46, junta, material.metal, 0.2)
    }
  }

  const atencao = s.attention && !desligado ? olhar(s.attention) - giro : 0
  const angulo = clamp(Math.atan2(Math.sin(atencao), Math.cos(atencao)), -1.4, 1.4)
  const aceno = gesto === 'carinho' ? 0.5 * Math.sin(duracao * 4) : 0
  const altura = desligado ? 8 : (p.inside ? 8.35 : 9.75) + 0.14 * Math.sin(tempo * 2) + aceno - 0.32 * alavanca
  carroceria.cilindro(0, 0, 5.1, 2.25, 1.85, junta, 12)
  const cabeca = carroceria.junta(0, 0.26, altura, angulo)
  cabeca.esfera(0, 0, 0, 5.62, 4.28, 4.08, claro, material.metal, 18, 12)
  cabeca.esfera(0, 2.05, 0.97, 5.14, 3.04, 3.32, grafite, material.vidro, 18, 12)
  cabeca.esfera(0, 2.47, 1.24, 4.77, 2.92, 3.06, 0x092432, material.vidro, 18, 12)
  const piscar = tempo % 6.7 > 6.53 || gesto === 'carinho' || desligado
  for (const lado of [-1, 1]) {
    cabeca.tubo([4.96 * lado, 0, 0], [5.78 * lado, 0, 0], 1.67, tinta, 10)
    cabeca.tubo([5.78 * lado, 0, 0], [5.89 * lado, 0, 0], 0.84, grafite, 10)
    cabeca.esfera(lado * 1.87, 4.75, 2.64, piscar ? 0.88 : 0.65, piscar ? 0.25 : 0.63,
      piscar ? 0.21 : 1.22, sinal, led, 10, 6)
  }
  cabeca.esfera(0, 5.28, 1.61, 0.56, 0.2, 0.17, sinal, led, 8, 4)
  const antena = [-4.57, -1.24, p.inside ? 3.45 : 5.8]
  cabeca.tubo([-3.4, -1, 1.6], antena, 0.16, junta, 6)
  cabeca.esfera(...antena, 0.69, 0.69, 0.69, desligado ? cobre : 0xffbc45, led, 8, 5)
}
