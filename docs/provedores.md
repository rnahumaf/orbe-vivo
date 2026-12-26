# Modelos, custos e privacidade

A missão começa e continua sem chave. O piloto, a geração regional, as manobras das rodas, os alertas e os minirrobôs rodam no servidor local. A configuração inicial mantém ambas as autorizações autônomas desativadas. **Conversa** pede uma resposta sem controlar o piloto. **Planejamento** pode propor uma estratégia. O Worker da sala de dois jogadores mantém os modelos externos desativados. A descrição a seguir se aplica ao servidor Node.

A hipótese do JEV vale por até 120 segundos para o mesmo orbe e a mesma leitura. O pedido de linguagem pode incluir até 14 episódios, oito trocas de mensagens e 24 medições. Só uma interpretação que cite episódios disponíveis naquele pedido pode atualizar o perfil narrativo. O servidor distingue falas, hipóteses e medições. Os sensores desligados e o solo externo sob vedação ficam fora do contexto instrumental. Erros de autorização, saldo, frequência ou custo não confirmado interrompem a sequência de consultas e preservam o piloto.

## O que o servidor envia

| Etapa | Quando ocorre | Dados |
| --- | --- | --- |
| [Decisions](https://openrouter.ai/docs/guides/features/decisions) com `typesafe/jev-1.16` | Ambiguidade observada, pedido de avaliação do planejador, três tentativas frustradas, três falhas do piloto ou integridade abaixo de 15% | Perguntas condicionais, leitura sensorial ou percurso observado. A resposta serve de sugestão ao planejador. |
| [Responses](https://openrouter.ai/docs/api_reference/responses/overview) com `openai/gpt-6-luna` ou `deepseek/deepseek-v4.1-flash` | Mensagem que chega ao orbe ou consulta autônoma autorizada | Texto da mensagem, instrumentos, sinais de equipe, observações, lembranças e eventual sugestão. O pedido usa `store: false`, esforço `low` e até 600 tokens de saída. |

O contexto do orbe inclui no máximo dez alvos detalhados por leitura, os sinais difusos, a carga e os depósitos ao alcance. A câmera livre, os componentes ocultos de uma pilha, o arquivo SQLite, as chaves, as instruções dos outros jogadores e as regiões inexploradas ficam fora da solicitação. O quadro de 160 × 144 é ampliado para 320 × 288 por duplicação de pixels. A imagem de percurso de 256 × 240 recebe margens opacas até 280 × 280.

O modelo recebe episódios vividos, as últimas trocas de mensagens, uma amostra das medições e uma eventual hipótese do JEV. Pode pedir uma nova leitura. O motor restringe os planos a cinco ações oferecidas pelos sensores e verifica as condições de execução no momento de agir. A resposta em conversa não altera parâmetros ou objetivos.

O planejador devolve um texto de até 600 caracteres e a opção de manter, ajustar ou restaurar o perfil. Cada ajuste passa pelos limites de `src/pilot.js`. Restaurar limpa também o rumo acumulado, as falhas do piloto e o alarme. O modelo não tem acesso aos atuadores nem a ferramentas de sistema. Um formato inválido, falta de saldo ou falha de conexão gera um aviso. O relógio e o piloto continuam independentes.

## Orçamento

A meta inicial de US$ 5 por mês UTC é compartilhada por todas as missões e chaves do mesmo banco. O aplicativo reserva US$ 0,006 para uma decisão e US$ 0,004 para um planejamento. Com `usage.cost`, substitui a reserva pelo custo informado. Sem confirmação, a reserva permanece pendente. Uma solicitação já enviada pode gerar cobrança mesmo durante uma pausa ou após uma desconexão.

Quando autorizado, cada orbe pode avaliar uma situação nova a cada cinco minutos, com checagens locais sem custo entre avaliações. O gerador regional é independente e tem autorização separada. Há uma reserva de US$ 0,01 por pedido regional, com intervalo mínimo de dez minutos. As duas opções dependem de chave verificada, saldo e configuração explícita. Um pedido pode resultar em mais de uma consulta, por exemplo se o modelo solicitar outra observação.

A meta é uma estimativa. Confira os gastos e o limite da chave no [OpenRouter](https://openrouter.ai/settings/keys). Os testes usam respostas simuladas. Os identificadores listados acima refletem a configuração do projeto.

## Credenciais e arquivos

O servidor procura primeiro `OPENROUTER_API_KEY_bichinho_virtual` e depois `OPENROUTER_API_KEY` para o anfitrião. Cada convidado conecta sua própria chave se quiser planejar. O processo mantém a chave em memória e a envia por cabeçalho ao OpenRouter. O anfitrião define o modelo e a meta. Em rede, a chave de um convidado passa pelo servidor do anfitrião via HTTP. Use a exploração local sem chave em redes que não sejam de confiança.

O diário de cada jogador mostra suas leituras e os sinais públicos da equipe. O anfitrião administra o banco e os relatórios de toda a missão. Esses arquivos incluem conversas, fotografias, pedidos enviados aos modelos e custos, em texto aberto. Mantenha-os fora do Git e evite informações privadas em mensagens.
