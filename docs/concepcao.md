# Corpo, mundo e memória

Que ideia de si e do mundo uma IA formaria se conhecesse o ambiente apenas pelos sentidos de um corpo que controla?

Este documento descreve o comportamento pretendido. O [percurso no pomar](../README.md#três-voltas-pelo-pomar) ilustra uma das decisões do projeto.

## O que a IA sabe ao despertar

O modelo de linguagem sabe que está integrado ao sistema nervoso central de um organismo. Recebe os sinais como traduções das condições reais desse corpo e do ambiente que o cerca. Cabe ao modelo formar sua própria ideia de identidade, de propósito e da relação com o organismo.

Uma voz pode falar com ele em português brasileiro. A origem da voz, a identidade de quem fala e a autoridade que essa pessoa teria sobre ele são questões em aberto para a própria IA.

Na explicação que o modelo recebe, outras inteligências artificiais existem e uma delas traduz as percepções. Na implementação prevista, o programa reúne os dados sensoriais durante a hibernação sem executar outro modelo.

## Um corpo que aprende

O bichinho é esférico, sem membros. Ele rola sob a ação da gravidade, dá saltos baixos e se deforma quando alguém o aperta ou levanta. Pode mover objetos próximos por telecinese e guardar itens e dinheiro em uma bolsa.

O corpo fornece sinais internos, entre eles um equivalente da glicemia e variações associadas a prazer, desejo e bem-estar. O organismo aprende preferências e aversões com a experiência. A IA pode interpretar mal a origem de uma sensação e decide se vai seguir um impulso. Uma lembrança, verdadeira ou distorcida, também pode alterar o estado do corpo.

Cada leitura do estado do organismo consome energia, assim como o movimento. Esgotar a energia disponível provoca um desmaio de quatro horas. O repouso recupera essa capacidade à custa de reservas calóricas. Sem alimento, o corpo emagrece e enfraquece mesmo que passe o tempo dormindo.

## O que acontece enquanto o modelo hiberna

1. A IA escolhe uma trajetória e condições para despertar. Pode, por exemplo, contornar um pomar e acordar ao voltar ao ponto de partida ou se algo bloquear o caminho.
2. O programa executa o movimento em tempo real. O terreno, o clima e as colisões podem mudar a velocidade ou desviar o corpo da rota planejada. A pessoa acompanha o movimento mesmo quando o modelo está inativo.
3. O programa registra o caminho efetivamente percorrido e as percepções acessíveis ao longo dele. A cada passagem, guarda o instante da observação e sua posição. Trechos sem novidades também preservam o tempo de deslocamento.
4. Ao despertar, a IA recebe uma imagem estática do percurso com as anotações por lugar e um texto datado. O registro preserva todas as visitas, inclusive quando duas voltas coincidem. A ordem de captura desempata horários iguais.

No [exemplo do pomar](percurso-no-pomar.json), a posição de cada lugar usa uma grade local de 320 × 200. O ponto C identifica a margem. O registro permite descobrir que a pedra estava molhada às 8h57 e submersa às 9h11. A hora exata em que a água cobriu a pedra permanece desconhecida.

## Percepção e lembrança

A visão inicial é uma imagem 2D limpa, em pixel art, vista de cima e limitada ao campo visual do bichinho. Texto estruturado complementa a imagem com sons, odores, contato, posição relativa e sinais corporais. Um som pode vir de fora do campo visual sem revelar a aparência da fonte.

O sistema perceptivo aprende a reconhecer objetos e pode errar. O programa mantém separadas as observações, as identificações e as hipóteses. Descobrir hoje que uma forma vermelha era um fruto acrescenta uma interpretação ao registro de ontem.

O histórico guarda os registros originais por acréscimo. A cada turno, o sistema atualiza o índice e compacta o contexto de trabalho sem reescrever o histórico. Uma evocação espontânea pode trazer uma lembrança incômoda ou imprecisa. A IA pode consultar deliberadamente o registro original e perceber detalhes que antes ignorou. Durante a hibernação, esse original é o mapa consolidado com os dados sensoriais registrados. Não há um vídeo oculto do trajeto.

O chat apresenta as falas, reflexões e decisões que o modelo expressa. A consulta à memória dá acesso apenas ao que o organismo pôde registrar.

## Um mundo que continua mudando

A exploração amplia progressivamente o território gerado. O relevo e o leito de um rio mantêm sua posição. A chuva, a seca e o tempo alteram as condições de travessia. O programa determina essas mudanças sem expor ao modelo as regras, os sorteios ou o estado oculto do mundo.

Plantas e árvores crescem, frutificam e morrem. Alimentos estragam. Doenças são raras e dependem de riscos acumulados, como o contato com superfícies úmidas após a chuva. O mundo inclui farmácias, bulas e plantas com propriedades medicinais próprias desse universo.

O bichinho é o único personagem autônomo. Robôs de comportamento fixo operam lojas e oferecem remuneração por tarefas. O organismo pode trabalhar, gastar o que ganhou, plantar e mover materiais para construir uma casa ou uma piscina. Ele descobre pela experiência como os robôs respondem.

## O que a pessoa controla

A pessoa pode alternar entre a visão global do território gerado e o mapa que o bichinho reconhece. Pode inserir objetos, pegar o organismo e levá-lo a outro lugar. Ele sente a pressão, o deslocamento e a soltura e vê o que passa pelo seu campo visual. A câmera da pessoa, o mapa global e o [painel de custos](provedores.md) ficam fora das percepções do organismo.

## Questões em aberto

- Um estímulo inesperado pode acordar a IA por reflexo? A resposta pode se modificar com a experiência?
- Como o tempo do mundo deve avançar quando o computador está desligado ou o provedor fica indisponível?
- O que deve acontecer com o corpo e o mundo quando o orçamento de inferência se esgota?
