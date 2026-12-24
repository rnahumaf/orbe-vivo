# Provedores e custos

O aplicativo para Windows usará uma chave pessoal do provedor escolhido. A configuração inicial prevista é o GPT-6 Luna com `reasoning.effort` definido explicitamente como `none`. A comunicação usará a API Responses.

| Provedor | Modelo | Origem do custo mostrado |
| --- | --- | --- |
| [OpenAI](https://developers.openai.com/api/docs/models/gpt-6-luna) | `gpt-6-luna` | Estimativa por chamada com os tokens informados em `usage` e a tarifa aplicável |
| [OpenRouter](https://openrouter.ai/openai/gpt-6-luna) | `openai/gpt-6-luna` | Valor que o provedor devolver em [`usage.cost`](https://openrouter.ai/docs/cookbook/administration/usage-accounting), quando disponível |

A aplicação deverá verificar se a rota aceita imagens e o [nível de raciocínio solicitado](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens). Uma incompatibilidade precisa ficar visível para a pessoa. A troca de modelo ou de provedor dependerá de escolha explícita.

## Limites de acesso

- A chave ficará no armazenamento de credenciais do Windows, fora do repositório, do histórico e das mensagens enviadas ao modelo. Cada provedor terá sua própria credencial.
- O aplicativo enviará ao provedor o contexto necessário para cada decisão. O bichinho usará apenas ações do corpo e consultas à própria memória. O acesso do aplicativo à API não dará ao bichinho uma ferramenta de navegação na internet.
- A memória persistente ficará no computador. O registro de custo guardará metadados de uso separados das imagens, das falas e das lembranças.
- Não publique chaves, arquivos de configuração pessoal ou mundos salvos em contribuições ao projeto.

## O que medir

Um despertar pode exigir mais de uma chamada. Para saber quanto custou chegar ao rio, o painel precisa reunir todas as chamadas daquele despertar, inclusive eventuais tentativas cobradas. Uma consulta sem dados de cobrança fica pendente de confirmação. Um identificador de resposta já contabilizado não gera uma segunda cobrança local.

O painel mostrará a despesa de hoje e do mês, o orçamento configurado, a projeção para o fechamento e o custo médio por despertar. A pessoa poderá distinguir as chamadas por provedor, modelo e motivo do despertar. Os totais precisam indicar quais valores vêm do provedor e quais são estimativas locais.

Na OpenAI, [uso e faturamento](https://developers.openai.com/cookbook/examples/completions_usage_api) têm escopos distintos. O projeto poderá estimar o consumo com a chave de inferência. A conferência de cobranças e créditos fica no painel do provedor. A aplicação não exigirá uma chave administrativa.

## Quanto custa um despertar?

Considere uma chamada hipotética ao GPT-6 Luna na modalidade padrão da OpenAI, com 16 mil tokens de entrada no total e 500 de saída. A [tabela do modelo](https://developers.openai.com/api/docs/models/gpt-6-luna) e as [regras de cache](https://developers.openai.com/api/docs/guides/prompt-caching) consultadas em 24 de dezembro de 2026 levam ao seguinte cálculo.

| Categoria | Tokens | US$ por milhão | Custo em US$ |
| --- | ---: | ---: | ---: |
| Entrada comum | 4.000 | 0,10 | 0,00040 |
| Leitura do cache | 10.000 | 0,01 | 0,00010 |
| Gravação no cache por 30 minutos | 2.000 | 0,125 | 0,00025 |
| Saída | 500 | 0,50 | 0,00025 |
| **Total** | **16.500** | | **0,00100** |

As leituras e gravações de cache já fazem parte da entrada total. Somá-las novamente aos 16 mil tokens inflaria o custo. O painel deverá conservar a precisão de cada parcela e arredondar só para exibição.

Com **uma chamada por despertar**, a esse custo constante, um despertar por minuto durante 30 dias custaria **US$ 43,20**. Um a cada cinco minutos custaria **US$ 8,64**. A frequência real, a imagem, o tamanho das lembranças recuperadas, o reaproveitamento de contexto e a tarifa vigente mudam a conta.

O orçamento pertence à pessoa. O gasto de energia pertence ao organismo. Enquanto a IA hiberna, o motor local mantém o movimento e registra as percepções sem fazer chamadas ao provedor. A política de pausa por orçamento continua em discussão.
