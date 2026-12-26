import { UNIT } from './land.js'
import {
  PROTECAO_SEGUNDOS, RAIO_ESTUFA, RAIO_PROPAGACAO, UMIDADE_PLANTIO, UMIDADE_PROPAGACAO, VIGOR_MATRIZ,
} from './nature.js'

export const kitInicial = Object.freeze(['fio', 'circuito', 'chapa', 'peca', 'pilha', 'fio', 'circuito', 'chapa'])

const metros = (raio) => (raio / UNIT).toLocaleString('pt-BR') + ' m'
export const guiaCultivo = [
  'Escave e prepare um canteiro com água e substrato antes de retirar o broto.',
  `A cápsula protege as raízes por ${PROTECAO_SEGUNDOS / 60} minutos. Plante com pelo menos ${UMIDADE_PLANTIO * 100}% de umidade.`,
  'Mantenha luz e umidade. Evite encharcar o solo.',
  `Para a próxima geração, a matriz precisa de ${VIGOR_MATRIZ}% de vigor e de um segundo canteiro livre`,
  `a até ${metros(RAIO_PROPAGACAO)}, com pelo menos ${UMIDADE_PROPAGACAO * 100}% de umidade.`,
].join(' ')

export const receitas = {
  controlador: { insumos: ['circuito', 'fio'], portatil: true, uso: 'Circuito com rádio e conversor de 1,2 a 12 V' },
  explorador: { insumos: ['controlador', 'chapa', 'peca', 'pilha'], portatil: true, uso: 'Minirrobô com câmera e sensor de solo' },
  painel_solar: { insumos: ['chapa', 'fio', 'circuito'], uso: 'Acumula energia sob a luz do sol' },
  turbina_eolica: { insumos: ['chapa', 'chapa', 'fio', 'peca'], uso: 'Gera energia com o vento, inclusive à noite' },
  conteiner: { insumos: ['chapa', 'chapa', 'chapa', 'peca'], uso: 'Abrigo estanque e depósito' },
  condensador: { insumos: ['chapa', 'fio', 'fio', 'platina'], uso: 'Recolhe orvalho à noite e água nas tempestades' },
  estufa: { insumos: ['chapa', 'circuito', 'peca'], uso: `Protege o cultivo a até ${metros(RAIO_ESTUFA)} e reduz a evaporação` },
  capsula: { insumos: ['chapa', 'agua'], uso: `Protege as raízes de um broto por ${PROTECAO_SEGUNDOS / 60} minutos`, portatil: true },
  peca: { insumos: ['chapa', 'circuito'], uso: 'Recupera a integridade e remove oxidação', portatil: true },
}
