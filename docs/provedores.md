# Modelos e custos

O Orbe Vivo usa apenas o OpenRouter. Uma chave pessoal dá acesso ao modelo de decisão e à LLM escolhida em **Orçamento**.

| Função | Modelo | Quando o app consulta |
| --- | --- | --- |
| Decisão | [Jev 1.16](https://openrouter.ai/typesafe/jev-1.16) | Ao despertar, quando há uma nova percepção que exige atenção ou ao terminar uma ação |
| Linguagem | [GPT-6 Luna](https://openrouter.ai/openai/gpt-6-luna) ou [DeepSeek V4.1 Flash](https://openrouter.ai/deepseek/deepseek-v4.1-flash) | Quando o Jev escolhe falar, refletir ou planejar |
| Expansão do mundo | LLM selecionada no orçamento, em consulta independente | Uma vez por lote de regiões novas com objetos, após o início da exploração |

O Jev usa a [API Decisions](https://openrouter.ai/docs/guides/features/decisions). O contexto inclui os sentidos, a voz, a intenção atual, as lembranças recentes e as que ele destacou. A imagem segue o [formato multimodal](https://openrouter.ai/docs/guides/community/multimodal-decisions). Ao fim de um trajeto, o app envia uma imagem consolidada. Consultar uma memória visual pode incluir a imagem original da experiência solicitada.

O [Jev exige pelo menos 280 pixels de cada lado](https://docs.typesafe.ai/images#limits). O app duplica cada pixel da visão de 160 × 144 em ambos os eixos para transmitir 320 × 288. O mapa de percurso de 256 × 240 recebe margens até atingir 280 × 280. As duas operações preservam o campo de visão. A recuperação de imagens antigas aplica a mesma adaptação apenas na saída e conserva o registro original.

As perguntas especulativas cobrem ações alternativas, alvos, direção, esforço e condições de despertar. A lista de ações reflete o alcance, o que é portátil, a capacidade da bolsa e os materiais à vista. O Jev escolhe alvos diferentes por ação. Um alvo único aparece na própria opção de ação. Há uma condição compartilhada para alvos distantes. Se o Jev decidir chegar ao alcance e agir, o corpo confirma a presença, a identidade, o alcance e o estado de conservação do alvo antes de executar a ação no mesmo turno. Um desvio ou uma interrupção cancela a continuação.

Explorar permite entrar em hibernação por até 12 m, com ajustes locais de direção. O tato e a visão continuam limitados ao corpo. O despertar por cheiro considera o mesmo aroma descrito na percepção. O corpo registra as variações no percurso, mas não interrompe a cada cruzamento do limite de um aroma familiar. Um cheiro imprevisto pode interromper o plano.

A LLM recebe a escolha e as percepções em texto pela [API Responses](https://openrouter.ai/docs/api_reference/responses/overview), com esforço `low` e saída limitada a 600 tokens. O app envia a cada chamada o contexto necessário. O modelo não dispõe de ferramentas de navegação, arquivos, terminal ou controle externo. O mapa global, as regras de geração e o orçamento ficam fora dos sinais enviados aos modelos.

## Objetos de uma expansão

A posição dos objetos e as regras físicas ficam no motor local. Uma chamada separada à API Responses recebe apenas o clima, os identificadores das novas regiões e a contagem por tipo, espécie e composição. A LLM propõe aparência, material, massa, firmeza, possibilidade de transporte e uso na construção. O motor valida a resposta e aplica variações individuais estáveis de massa e firmeza. A criação inicial, a revisita e o movimento dos animais não exigem essa consulta.

O motor pode reunir até 12 regiões que já aguardam geração sob o mesmo clima. Se todos os objetos da fila já desapareceram, o motor registra `expansao_vazia` e dispensa a chamada.

A expansão usa até 1.600 tokens de saída e reserva US$ 0,004, mantendo margem para uma decisão do Jev. Sem margem suficiente, o pedido aguarda. Se a resposta falhar na validação ou o provedor recusar a chamada, a área continua acessível com propriedades locais. O histórico registra `expansao_incompleta` e o motor evita repetir a cobrança. Consulte **Orçamento** para acompanhar o motivo **Expansão do mundo**.

## Contabilidade local

A meta inicial é **US$ 5 por mês**, configurável no painel. O período começa no primeiro dia do mês em UTC e reúne todas as vidas no computador. A projeção extrapola o gasto acumulado pela fração de dias do mês já iniciados.

1. Antes da consulta, o app reserva US$ 0,006 para uma decisão ou US$ 0,004 para uma chamada de linguagem. Esses valores são margens locais de planejamento.
2. O app também estima quanto custaria manter a frequência de decisões do run por um mês inteiro de atividade, a partir da sexta decisão e do custo médio mensal por consulta do Jev. Se essa estimativa ou a projeção de calendário exceder a meta, o Jev avalia a identificação e o risco em conjunto para sinais com as mesmas características percebidas. As posições e os alvos continuam individuais. A adaptação preserva as ações, a memória e a fisiologia.
3. Quando a resposta chega, o app registra os tokens e substitui a reserva pelo [custo informado pelo OpenRouter](https://openrouter.ai/docs/cookbook/administration/usage-accounting) em `usage.cost`. Uma falha de autenticação identificada libera a reserva. Em caso de custo desconhecido, a reserva fica pendente. Confira esses casos no painel do provedor.
4. Se faltar saldo para a próxima reserva, o mundo pausa. Uma falha de rede ou uma resposta incompatível também pausa o mundo. A retomada depende de uma ação da pessoa.

A redução na quantidade de perguntas não equivale à mesma porcentagem de economia em dinheiro. O cálculo cobre as chamadas desta instalação. Outros usos da chave, créditos, alterações de preço e chamadas com custo superior à reserva podem causar diferenças em relação à fatura. Para impor um limite no provedor, ajuste também o limite da chave no [OpenRouter](https://openrouter.ai/settings/keys).

## Privacidade

Ao iniciar, o servidor local lê `OPENROUTER_API_KEY_bichinho_virtual`. Usa `OPENROUTER_API_KEY` apenas se a primeira variável estiver ausente ou vazia. Se o OpenRouter recusar a chave específica, o servidor informa a recusa e não tenta outra chave por conta própria. Uma chave validada pelo campo **Orçamento** vale apenas para a sessão atual.

A chave vai ao OpenRouter no cabeçalho de autenticação. O diário guarda o corpo da requisição, o modelo, o motivo, o resultado escolhido e o uso. A credencial fica fora do diário.

As percepções e mensagens selecionadas chegam ao OpenRouter e ao provedor do modelo. Considere isso antes de conversar com o bichinho. Os arquivos de cada run ficam no computador e podem conter o texto das conversas. Não os publique como parte de uma contribuição.
