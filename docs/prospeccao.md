# Prospecção em Nival

Em 384 mundos fictícios, a rota guiada pelo instrumento encontrou **30% mais afloramentos** do que a rota aleatória e 34,5% mais do que a rota em linha reta. O ensaio mede quantos pontos distintos ficaram a até 2,5 m do orbe nas paradas. A visibilidade, a aproximação a 1,1 m e a análise da amostra ainda podem limitar as descobertas no jogo.

## Comparação por mundo

Cada trio saiu de (500 m, 500 m) com o mesmo rumo inicial, alternado entre oito direções a cada 45°. Cada orbe percorreu 60 passos de 3 m, com uma leitura no início e outra após cada passo. A primeira rota seguiu em frente. A segunda sorteou, a cada passo, um desvio uniforme de −1 a +1 radiano em relação ao rumo inicial, com o gerador reproduzível `noise(semente, passo, 8617)`. Os dois controles ignoraram as leituras. A terceira rota usou o instrumento de superfície no centro da célula ocupada. O instrumento estima o gradiente com amostras a meio metro nos dois sentidos de cada eixo.

O explorador atualiza a média de potencial da própria viagem. Em pontos até a média, tenta subir o gradiente. Quanto maior o excesso, mais se aproxima da tangente à curva de potencial constante, até seguir a tangente a partir de 15 pontos acima da média. O desvio máximo em relação ao rumo inicial é de um radiano. Na ausência de gradiente, o orbe volta ao rumo inicial. A decisão só recebe a leitura atual e conserva a soma e a quantidade de leituras. O avaliador calcula os contatos separadamente, sem informar posições, composição ou pontuação à rota.

O piloto usou as sementes 101 a 196 e encontrou 319 pontos em linha reta, 309 na caminhada aleatória e 402 com o instrumento. A validação abaixo usou todas as sementes de 1001 a 1384, sem ajustes posteriores da estratégia.

| Rota | Contatos distintos somados | Média por 180 m | Taxa por 100 m | Percentil 95 por 180 m | Máximo por 180 m | Potencial médio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Linha reta | 1.179 | 3,0703 | 1,7057 | 6 | 9 | 43,21 |
| Aleatória | 1.220 | 3,1771 | 1,7650 | 6 | 10 | 43,33 |
| Guiada | 1.586 | 4,1302 | 2,2946 | 8 | 12 | 56,57 |

Frente à caminhada aleatória, a rota guiada venceu em 219 mundos, empatou em 61 e perdeu em 104. O ganho médio foi de 0,9531 contato por viagem, com intervalo de 95% de 0,6918 a 1,2145. Frente à reta, foram 227 vitórias, 61 empates e 96 derrotas. O ganho médio foi de 1,0599, com intervalo de 0,8262 a 1,2936. Cada intervalo é uma aproximação pela média das diferenças por mundo mais ou menos 1,96 erro padrão amostral, sem ajuste para comparações múltiplas. Acima de oito contatos em 180 m, a rota guiada superou o percentil 95 da amostra. As taxas por 100 m são proporcionais à distância total, sem janelas independentes de 100 m.

O ensaio ignora contatos entre paradas, obstáculos, horizonte, custo de curvas, tempo, energia, extração e outros jogadores. A comparação avalia o conjunto da estratégia frente aos dois controles. Ela não isola o ganho de cada decisão nem garante vantagem em cada partida.

## Frequência e continuidade

Em cada mundo de 1 a 32, a grade inclui todas as regiões com índices de 50 a 81 nos dois eixos, fora do pouso. Cada região mede 6 × 6 m. Das 32.768 regiões, 4.229 continham um afloramento (12,91%). A pirita foi o mineral menos frequente neste recorte.

| Mineral | Afloramentos | Entre os afloramentos | Em todas as regiões |
| --- | ---: | ---: | ---: |
| Magnetita | 1.893 | 44,76% | 5,78% |
| Calcopirita | 1.432 | 33,86% | 4,37% |
| Pirita | 904 | 21,38% | 2,76% |

A tabela mostra a média e a correlação de Pearson entre regiões do mesmo mundo, reunindo pares horizontais e verticais a cada distância. Os cinco índices de superfície vão de 0 a 100 e foram medidos no centro das regiões. A presença vale zero ou um para a região inteira.

| Variável | Média | 6 m | 24 m | 96 m |
| --- | ---: | ---: | ---: | ---: |
| Fratura | 41,53 | 0,5899 | 0,0271 | 0,0013 |
| Hidratação | 44,99 | 0,7297 | 0,3016 | 0,0942 |
| Calor | 40,84 | 0,7387 | 0,2367 | −0,0167 |
| Anomalia | 42,04 | 0,5921 | 0,0471 | −0,0043 |
| Potencial | 43,02 | 0,6145 | 0,0778 | 0,0077 |
| Presença | 0,1291 | 0,0397 | 0,0055 | 0,0004 |

O potencial varia de forma contínua em distâncias curtas. Já a presença tem correlação baixa mesmo entre vizinhos. O relevo compartilhado e a pequena área de cada grade limitam a extrapolação para outras latitudes, profundidades e escalas.

## Como o planeta mantém suas leis

O servidor conserva a chave privada de 32 bytes de cada mundo de produção. A geologia 2 usa HMAC-SHA-256 com a versão, o domínio, as coordenadas e a profundidade em centímetros. Os cálculos de um bloco aproveitam até oito palavras do mesmo resumo. O cache privado de até 4.096 blocos por planeta fica fora do salvamento. A textura pública participa do relevo, mas não determina os coeficientes, as posições dos afloramentos ou a composição de uma amostra.

Cada mundo tem seis bandas de ondas com comprimentos de referência de 23 a 640 m. As posições usam a direção radial na esfera. A trajetória de Lorenz deforma as bandas menores conforme as maiores. O integrador tem passo fixo de 0,005, descarta os primeiros 1.200 passos e arredonda cada estado a nove casas decimais. O servidor calcula os coeficientes uma vez por mundo em memória. Os campos finais da dinâmica têm seis casas decimais.

Fraturas e terrenos baixos favorecem a água. O gradiente térmico depende também da rocha e da profundidade. Na camada da sonda, a 1,5 m, esses campos controlam cavidades inundadas, pressão da água, temperatura e resistência à escavação. Na superfície, a assinatura de prospecção depende de fraturas, basalto, anomalia e calor. Uma assinatura favorável aumenta a chance de encontrar um afloramento. O instrumento mede a assinatura mesmo quando não há rocha exposta. Só o espectro identifica a composição.

O índice da migração fixa a versão antiga no pouso e nas regiões existentes, inclusive as arquivadas. Os campos da versão 2 atravessam as fronteiras entre regiões dessa versão. Pode haver uma mudança abrupta no contato com a geologia anterior. O servidor guarda as extrações, galerias e alterações do solo à parte. Ao revisitar uma rocha, o orbe pode repetir observações, mas ninguém retira uma segunda porção.

## Escolha da dinâmica

Execute `node scripts/dynamics.js` para comparar 49.152 posições por modelo, em 12 mundos fictícios. A tabela mostra o número de entradas em áreas com índice de fratura de pelo menos 0,9 por 100 m. As diferenças são médias absolutas do campo normalizado de 0 a 1. O tempo local em Node 25 corresponde à primeira amostra por mundo e às consultas com os coeficientes já preparados.

| Modelo | Entradas | Diferença a 1 m | Diferença a 50 m | Primeira consulta | Consultas seguintes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ondas sem deformação | 2,28 | 0,0380 | 0,4101 | 157 µs | 0,670 µs |
| Lorenz | 2,66 | 0,0452 | 0,4149 | 230 µs | 0,664 µs |
| Três corpos, experimental | 2,87 | 0,0477 | 0,4190 | 473 µs | 0,673 µs |

Lorenz acrescentou 16,6% de entradas sobre o controle e manteve a semelhança entre pontos próximos. O experimento gravitacional usa três massas iguais, atração suavizada e integração por Euler simplético. Ele produziu mais entradas e teve o maior custo inicial. O jogo usa Lorenz. A chave privada e o HMAC protegem a configuração nos três modelos.

## Reprodução local

Execute `node scripts/prospeccao.js` na raiz. O diagnóstico gera mundos de geologia 2 em memória, com chaves fictícias formadas por `amostra/qa` e o número da semente. Ele encerra com erro se o limite inferior de algum intervalo da validação não for positivo.

No Node 25.0.0 local, a mediana do custo médio por chamada foi de 4,81 µs para `instrument` e 4,43 µs para `outcropV2`. O script descarta um lote de aquecimento e cronometra dez lotes de mil posições sucessivas no mundo 42. O tempo depende da máquina e da carga. A medição cobre apenas essas funções.

Para gerar o mapa, use `node scripts/prospeccao.js --mapa PASTA` com uma pasta existente fora do projeto. O comando cria `geologia-sintetica.svg` sem substituir arquivos. Os seis quadros cobrem o mesmo quadrado de 144 m de lado do mundo fictício 1, a partir de (300 m, 300 m). O último sobrepõe 87 afloramentos ao potencial. O mapa serve apenas para inspeção local e não participa da escolha das rotas.
