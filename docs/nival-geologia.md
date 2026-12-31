# Geologia do Lago Espelhado

Nival é fictício. A região usa análogos terrestres para manter coerência entre rocha, sedimento e amostra. A história geológica, as proporções locais, as posições e as cores exatas são escolhas do jogo. Este documento descreve o modelo de simulação em `nival3d/`.

## O que existe sob a superfície

O maciço é basáltico. A matriz fresca tende ao cinza-escuro, com plagioclásio, piroxênio, olivina e minerais acessórios. O [USGS descreve a composição típica do basalto](https://volcanoes.usgs.gov/volcanic_ash/glossary/basalt.html). A gruta tem como análogo um [tubo de lava drenado](https://www.nps.gov/labe/learn/nature/geology.htm). A origem vulcânica é parte da história do cenário. A simulação não calcula o escoamento e o resfriamento da lava.

Quartzo e calcita podem preencher cavidades depois do resfriamento, como explicam a [Universidade de Pittsburgh](https://sites.pitt.edu/~cejones/GeoImages/2IgneousRocks/IgneousTextures/7VesicularAmygdaloidal.html) e o [Serviço Geológico do Novo México](https://geoinfo.nmt.edu/publications/periodicals/litegeology/42/lg_v42.pdf#page=8). Os exemplares maiores na gruta representam crescimento em espaços abertos. O cenário não presume que grandes cristais sejam comuns em todo basalto.

A referência de profundidade é o relevo original. O fundo de um corte profundo expõe rocha, mesmo depois de fechar e reabrir o mundo. Encostas íngremes retêm menos sedimento no modelo. A inclinação é um dos [fatores de formação do solo](https://extension.umn.edu/natural-resources/conservation/agricultural-soil-and-water/soil-formation).

Hematita e goethita contribuem com tons avermelhados e amarelo-acastanhados. O [manual de solos do USDA](https://www.nrcs.usda.gov/sites/default/files/2022-10/SSIR45.pdf#page=314) descreve esses revestimentos. A umidade escurece o material na margem. A composição por si só não determina a forma de um seixo. O jogo usa a faixa lacustre como aproximação do retrabalho por água, inspirado em [estudos de transporte e arredondamento do USGS](https://pubs.usgs.gov/bul/0730c/report.pdf#page=15). A cobertura, a drenagem e os pigmentos são índices locais, sem pretensão de análise quantitativa.

## Relevo e clima local

A fenda varia de direção, profundidade e largura. O perfil transversal combina paredões, taludes e uma ravina lateral, inspirado na [incisão fluvial e na erosão por afluentes](https://www.nps.gov/grca/learn/nature/grca-geology.htm). O jogo constrói essa forma ao carregar o vale. A [drenagem D8](https://pro.arcgis.com/en/pro-app/2.6/tool-reference/spatial-analyst/how-flow-direction-works.htm) estima quantas células contribuem para cada ponto da superfície original. A concentração de escoamento, a inclinação e a distância do lago influenciam a cobertura de sedimento, a umidade e a distribuição das gramíneas.

O escoamento usa o relevo escavado. Cada coluna de 20 cm pode conter vários intervalos de ar separados por rocha. A cada 1/30 s, o jogo transfere água pelas faces abertas entre vizinhos segundo a diferença de nível, a altura da soleira, o teto e o volume disponível. A área efetiva da parte profunda do lago fora da grade é estimada em 1.600 m². O sinal da transferência líquida na margem indica a direção da corrente. O mapa mostra o sentido do escoamento. O cânion precisa receber pelo menos cinco litros com lâmina local superior a 2 mm para confirmar a chegada.

O modelo aproxima o nível da água e o avanço da frente molhada. Não inclui erosão, infiltração, chuva, circulação sob pressão nem transporte de sedimentos. Ao carregar uma partida, o jogo reaplica os cortes por ordem de gravação. Para intervalos de duas horas reais ou mais, estima o equilíbrio dos volumes comunicantes e conserva a água dos bolsões isolados.

O cenário assume um equinócio a 35° N, com pressão de referência de 101,3 kPa, 20,9% de oxigênio e água líquida. A posição do sol orienta a luz e o aquecimento das encostas. O lago varia menos que o ar ao longo do dia e o interior da gruta fica perto de 13 °C. Os valores são parâmetros fictícios de um modelo local simplificado. Uma avaliação de [habitabilidade planetária](https://science.nasa.gov/exoplanets/habitable-zone/) exigiria outras informações, como a evolução da atmosfera e da órbita.

## O que uma amostra permite concluir

| Espécie e fonte | Fórmula | Forma idealizada | Massa específica | Dureza de Mohs |
| --- | --- | --- | ---: | ---: |
| [Quartzo](https://www.handbookofmineralogy.org/wp-content/uploads/2022/07/quartz.pdf) | SiO₂ | Prisma de seção hexagonal com terminação | 2.650 kg/m³ | 7 |
| [Calcita](https://handbookofmineralogy.org/wp-content/uploads/2022/07/calcite.pdf) | CaCO₃ | Fragmento romboédrico de clivagem | 2.710 kg/m³ | 3 |
| [Magnetita](https://handbookofmineralogy.org/pdfs/magnetite.pdf) | Fe₃O₄ | Octaedro | 5.175 kg/m³ | 5,5 a 6,5 |

A geometria da calcita aproxima os ângulos entre planos de clivagem por [75° e 105°](https://sites.tufts.edu/fellsgeology/files/2021/08/Chap3-Minerals.pdf#page=15). O diâmetro é a maior distância entre vértices. A massa é o volume do sólido fechado multiplicado pela massa específica da fase pura. Poros e impurezas podem mudar a massa de exemplares reais. A dureza de Mohs é ordinal e não mede energia de corte.

A pinça monta e instala as peças do Orbe. Uma inclusão presa permanece na matriz, mesmo se for pequena. Os fragmentos estão definidos antes do corte. A escavação revela exemplares conforme a abertura alcança suas posições, sem simular propagação de fraturas.

A câmera produz cor aparente e silhueta. O rastreamento usa uma máscara de objetos conhecidos com o mesmo teste de profundidade da cena. Uma peça escura, oculta ou fora de quadro pode deixar de ser observada. O enquadramento do jogador não orienta o sensor.

A leitura de partidas antigas preserva os dados da sonda, que simulava bandas Raman em cm⁻¹. A comparação usa 206 e 464 para quartzo, 282 e 1085 para calcita e 306, 538 e 668 para magnetita. São assinaturas reduzidas, inspiradas em [medições no Atacama](https://pmc.ncbi.nlm.nih.gov/articles/PMC7809400/) e [espectros de óxidos de ferro](https://www.sciencedirect.com/science/article/pii/S2352507X25001787). A tolerância de 3 cm⁻¹ é do jogo. Uma identificação só tem validade dentro desta biblioteca e requer uma correspondência única. Apenas a magnetita tem resposta magnética forte entre as três espécies. Nenhuma emite luz por ser observada.

O visor identifica as espécies visíveis e o substrato sob o Orbe. A coleta usa a posição da caminhada e os veios próximos, preservando os cristais na paisagem. Cada área recebe uma única tentativa, mesmo quando nada entra na mochila. Uma escavação pode render material de uma camada ainda intacta. O Orbe descobre o conteúdo da mochila ao consultar o inventário. As quantidades são unidades de fabricação do jogo.

## Limites da química

Para a reação CaCO₃(s) ⇌ Ca²⁺ + CO₃²⁻, a referência do [PHREEQC do USGS](https://water.usgs.gov/water-resources/software/PHREEQC/Phreeqc_3_2013_manual.pdf#page=313) dá log₁₀ K próximo de −8,48 a 25 °C e 1 atm. Nessa condição, o índice de saturação é log₁₀(aCa²⁺ × aCO₃²⁻) + 8,48. O cálculo requer atividades dos íons livres. Concentração total, cor ou simples contato com água não bastam.

Um índice negativo indica subsaturação. Um positivo indica supersaturação. O sinal por si só não prevê uma transformação imediata ou sua velocidade. A água de Nival ainda não tem esses dados. Sem eles, o resultado permanece indeterminado e nenhuma massa é criada ou consumida. O laser de escavação e a fabricação pelo orbe continuam no domínio da ficção.
