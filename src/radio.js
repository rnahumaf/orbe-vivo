const abertura = 'Aqui é a estação orbital Aurora. Encontrou algum sinal de vida? Que área pretende investigar?'

export function novoRadio(t) {
  return { mensagem: abertura, pendente: true, proximo: t + 300, relatorios: 0, ultimoRelato: '' }
}
function sugestao(s) {
  if (s.body.bateria < 25) return 'Pouca carga. Procure pilhas ou conecte o robô a um gerador.'
  if (s.weather.startsWith('Tempestade') || s.weather === 'Vento forte')
    return 'Há rajadas na superfície. Procure um contêiner e feche a porta.'
  if (s.body.items.some((o) => o.type === 'broto')) return 'Proteja as raízes e plante antes que o broto seque.'
  if (s.body.oxidacao > 20) return 'Use uma peça de reposição para recuperar a vedação.'
  if (s.missao.plantios) return 'Mantenha um segundo canteiro úmido perto da matriz para a próxima geração.'
  if (s.missao.descobertas.length) return 'Prepare o canteiro antes de retirar o broto. Uma cápsula prolonga o transporte.'
  return 'Procure brotos nas fendas e escave os morros. Guarde água e substrato.'
}
export function contatoOrbital(s, emit) {
  if (s.t < s.radio.proximo || s.body.desligado || s.pending?.decision.ato === 'transmitir') return false
  const mensagem = `Aurora para Orbe. O que descobriu desde o último contato? Qual é o plano? ${sugestao(s)}`
  Object.assign(s.radio, { mensagem, pendente: true, proximo: s.t + 360 })
  emit('orbita', { texto: mensagem })
  return true
}
export function confirmarRelato(s, relato, emit) {
  const mensagem = `Recebemos seu relato. ${sugestao(s)}`
  Object.assign(s.radio, {
    mensagem, ultimoRelato: relato, pendente: false, proximo: s.t + 300, relatorios: s.radio.relatorios + 1,
  })
  emit('orbita', { texto: mensagem })
}
