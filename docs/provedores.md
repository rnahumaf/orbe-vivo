# Modelos, custos e privacidade

O servidor local usa o OpenRouter. A prévia e os testes automatizados dispensam chamadas externas. Iniciar ou retomar uma missão exige uma chave verificada.

| Função | Modelo | Contexto |
| --- | --- | --- |
| Decisão | [Jev 1.16](https://openrouter.ai/typesafe/jev-1.16) | Sensores, carga, objetivos, lembranças, voz da pessoa, rádio e imagem sensorial |
| Linguagem | [GPT-6 Luna](https://openrouter.ai/openai/gpt-6-luna) ou [DeepSeek V4.1 Flash](https://openrouter.ai/deepseek/deepseek-v4.1-flash) | Escolha do Jev e percepções daquele turno para falar, refletir, planejar ou transmitir |
| Descrições industriais | Modelo de linguagem selecionado | Clima, identificadores de regiões novas e contagem de vestígios por tipo |

## Decisões e transmissões

A [API Decisions](https://openrouter.ai/docs/guides/features/decisions) recebe opções de ação e perguntas condicionais. O motor aproveita as respostas do ramo escolhido. Se o piloto decidir alcançar um objeto distante e interagir no mesmo turno, o robô verifica novamente a identidade, a visibilidade e o alcance na chegada. Uma interrupção ou um desvio cancela a continuação.

Para respeitar as [dimensões de entrada do Jev](https://docs.typesafe.ai/images#limits), o app amplia a leitura de 160 × 144 para 320 × 288 duplicando pixels. O percurso de 256 × 240 recebe margens opacas até 280 × 280. O processo preserva o campo conhecido. Ao consultar uma memória, o app pode anexar o registro sensorial anterior.

A [API Responses](https://openrouter.ai/docs/api_reference/responses/overview) recebe texto, com `store: false`, esforço `low` e até 600 tokens de saída. O modelo não recebe ferramentas de terminal, arquivos ou navegação. A transmissão do Orbe usa uma chamada de linguagem. O motor local produz as mensagens de Aurora e calcula as sugestões.

## Expansão

O motor pode reunir até 12 regiões de mesmo clima por chamada. A resposta, limitada a 800 tokens, propõe forma e material de sucata, carcaças, chapas, fios e circuitos. `src/expansion.js` valida os textos antes de aplicá-los. Posições, massa, energia, raridade, componentes e crescimento vegetal são definidos localmente.

Áreas iniciais e revisitas dispensam geração. Sem vestígios elegíveis, o diário registra `expansao_vazia`. Uma falha registra `expansao_incompleta` e a exploração continua com as descrições locais. O app evita repetir uma chamada já cobrada.

## Orçamento

A meta inicial é **US$ 5 por mês UTC**, compartilhada pelas missões do banco local. O painel mostra gasto por dia, projeção, reservas e chamadas agrupadas por modelo e motivo.

- O app reserva US$ 0,006 por decisão e US$ 0,004 por chamada de linguagem ou expansão. A expansão aguarda se faltar margem para uma decisão.
- Se o ritmo de gasto ultrapassar a meta projetada, o Jev pode avaliar reconhecimento e risco em conjunto para sinais semelhantes. As ações, os alvos e as posições permanecem individuais.
- Ao receber `usage.cost`, o app substitui a reserva pelo [custo informado pelo provedor](https://openrouter.ai/docs/cookbook/administration/usage-accounting). Um custo desconhecido mantém a reserva pendente. Confira a fatura do OpenRouter.
- Falta de margem para decidir ou falar, falhas de rede nessas chamadas e respostas incompatíveis pausam a missão. Uma chamada em andamento pode terminar após a pausa.

As reservas são estimativas. Preços, outros usos da chave e chamadas mais caras podem fazer a fatura ultrapassar a meta. Para limitar os gastos no provedor, configure também o [limite da chave](https://openrouter.ai/settings/keys).

## Credenciais e dados

O servidor lê `OPENROUTER_API_KEY_bichinho_virtual` e, se ela estiver ausente ou vazia, `OPENROUTER_API_KEY`. Uma chave digitada em **Orçamento** vale para a sessão. A credencial segue no cabeçalho de autenticação e fica fora do diário.

O OpenRouter e os provedores recebem as mensagens e percepções selecionadas. O banco e os JSONs locais incluem os contextos enviados, imagens sensoriais, conversas, escolhas e custos. Evite dados privados na conversa e mantenha esses arquivos fora do Git.
