# Uma sala para dois exploradores

O mesmo núcleo de simulação atende o servidor local e o Worker. Cada ambiente cria seu próprio planeta. O teste local não modifica as missões do Windows nem provisiona serviços remotos.

A versão 0.4.0 separa [Nival](https://orbe-vivo.rnahumaf.workers.dev/?mundo=nival) da [missão original](https://orbe-vivo.rnahumaf.workers.dev/). Abra o endereço do mundo desejado e use o mesmo link pessoal da conta permanente. A estação usa o parâmetro `mundo=nival` também nas reconexões do rádio. O endereço sem o parâmetro continua abrindo a sala original.

O D1 mantém as duas vagas permanentes em `aurora-v1`. Para essas contas, o Worker encaminha o rádio de Nival ao Durable Object `nival-v1`, com armazenamento e alarmes próprios. O primeiro acesso autenticado pelo rádio cria o mundo. Nenhum personagem é transferido e nenhum estado é copiado. As contas temporárias permanecem no seu próprio ensaio. Sair encerra os dois rádios da sessão. A recuperação de conta revoga as sessões anteriores nos dois mundos.

## Estação de teste

A [estação publicada](https://orbe-vivo.rnahumaf.workers.dev/) exige um link de convite para criar cada uma das duas contas. O Worker compara o resumo SHA-256 do convite com o segredo de implantação `REGISTRATION_SHA256`. O link pessoal dá controle do orbe e deve ser guardado como uma senha. A página remove o fragmento da barra de endereço e envia o segredo por POST. O D1 guarda apenas o resumo. A estação reconhece o mesmo navegador por sete dias.

Para recuperar uma conta, o administrador associa ao jogador o resumo SHA-256 de um segredo aleatório de 32 bytes codificado em base64url, com validade em milissegundos Unix na tabela `recovery`. Entregue o link com o fragmento `#recuperar=` em canal privado. A confirmação troca a chave pessoal, invalida as sessões anteriores e consome o link em uma transação. O identificador do jogador permanece o mesmo. Nunca inclua esses links em logs ou capturas.

## Abrir localmente

Use Node.js 22.16 ou posterior e npm na raiz do projeto.

```powershell
npm ci
npm run init:cloud
npm run dev:cloud
```

A inicialização aplica as migrations locais do D1 e envia as texturas e o áudio para o R2 local. Repita-a quando mudar as migrations ou as mídias. O Wrangler guarda os dados em `.wrangler/state`. Apagar esse diretório perde o planeta e as contas locais.

1. Abra [o convite local](http://127.0.0.1:8787/#convite=local) em dois perfis de navegador independentes. Duas abas no mesmo perfil compartilham a sessão.
2. Em cada perfil, escolha um nome e clique em **Criar conta**. Guarde o link pessoal mostrado uma vez. Use **Abrir meu orbe** ao trocar de aparelho.
3. Aguarde o primeiro sinal. Envie **Frear** em um perfil e observe o outro piloto continuar em automático. Durante a viagem do comando, recarregue a aba. O recibo registrado deve voltar com o mesmo número.
4. Feche os dois perfis. Com o processo do Wrangler ativo, o planeta deve continuar avançando. Ao reiniciá-lo no mesmo diretório, aguarde uma nova imagem. Confira o relógio, o número do orbe e o piloto em cada perfil.

Os dois primeiros cadastros ocupam as vagas de forma permanente. Sair encerra a sessão e preserva o orbe. Entrar com a mesma conta em outra janela transfere a pilotagem.

Para ensaios isolados, configure `TRIAL_SHA256` com o resumo de um convite independente e `TRIAL_UNTIL` com um prazo Unix em milissegundos de até três horas. O Worker deriva a sala de teste apenas da sessão verificada. O prazo não se renova nas reconexões. O administrador pode medir os contadores do objeto pela requisição de rádio `metrics` nessa sala. Ao terminar, remova as contas de ensaio pelo identificador exato da sala.

O parâmetro opcional `?medir=1` ativa até seis amostras de oito segundos. A tabela `measurements` guarda agregados, modo, classe de navegador, dimensões e orientação. Uma nova gravação expurga amostras de seis horas ou mais. Aplique as migrações em ordem, inclusive `0005_percentiles.sql`. As amostras anteriores mantêm p99 nulo. A estação mede p95 e p99 dos intervalos entre chamadas do navegador, desenhos e mudanças de pose, além do tempo síncrono de desenho. O aparelho não envia posições, imagens nem o relógio da missão. Compare as pausas de 100 ms ou mais durante movimento contínuo. A câmera parada economiza desenhos. Com menos de 100 intervalos, o p99 corresponde ao maior intervalo observado.

## Como a sala funciona

| Parte | Responsabilidade |
| --- | --- |
| Static Assets | Entrega HTML, CSS, módulos e o worker de geometria. A lista de exclusão separa os arquivos atendidos pelo R2. |
| Worker | Verifica origem e sessão antes de abrir o WebSocket. Encaminha ao planeta a identidade obtida do D1. A API pública não oferece comandos administrativos do Windows. |
| D1 | Guarda nome, identificador, resumo do código aleatório de 144 bits e resumos das sessões. O cookie é HttpOnly, SameSite Strict, Secure em HTTPS e expira em sete dias. O limite de entrada é de 12 tentativas por minuto por IP. |
| Durable Object | Uma instância SQLite chamada `aurora-v1` mantém relógio, geração, física, inventários, observações e filas. Cada conexão recebe uma base completa seguida de diferenças de estado e cena. |
| R2 Standard | Guarda oito texturas e uma faixa de efeitos. O Worker aceita apenas os nomes previstos, com ETag e leitura parcial de áudio. O navegador pode reutilizar os arquivos por um dia. |

O planeta começa com a primeira conexão. A física avança em passos de 50 ms. O rádio captura a cena a cada 200 ms em boas condições, a cada segundo sem observador e a cada 1,25 s sob sinal fraco. Tempestades podem interromper a entrega. A distância de 4,5 milhões de km impõe 15,01 s por sentido.

O Durable Object associa ao pacote as poses intermediárias do próprio orbe. A conexão só recebe o trecho depois da chegada da captura final. A estação mostra a primeira imagem, guarda dois segundos de capturas já recebidas e interpola o movimento no relógio do navegador. A fila tem limite de 24 capturas. A tela, o áudio, o diário, os recibos do orbe e as consultas ao atlas e ao observatório seguem a reprodução. O registro local do envio e os controles de câmera continuam imediatos. Em uma reconexão a nova base substitui a fila. As poses intermediárias ficam na memória e não aumentam o tamanho do salvamento.

O Worker executa o piloto de fábrica e o [firmware do jogador](sdk.md) no próprio motor. O comando `firmware` admite um único campo em `args`. Use `source` para enviar até 4.096 bytes UTF-8, `version` para reativar uma versão relatada pelo orbe ou `factory: true` para restaurar o piloto. O servidor recusa erros de sintaxe antes de avançar a fila. Uma transmissão aceita só altera o controlador quando chega ao orbe. A versão ativa e o recibo chegam à estação na viagem de volta. A fonte e a memória pertencem ao jogador. A estação só recebe a fonte do próprio programa ativo.

## Recuperação

O SQLite agrupa até 8 × 8 regiões inativas por setor e utiliza linhas individuais em setores muito densos. A leitura aceita o formato anterior. O objeto salva em uma transação as regiões descarregadas, a chave do mundo, o instante simulado, os dois orbes, os comandos pendentes e os recibos. O estado ativo usa gzip em partes de até 512 KiB. O diário conserva os 512 eventos visíveis mais recentes da sala e filtra o acesso por jogador. Cada orbe tem sua série de telemetria.

Com jogadores conectados, o servidor salva a cada 15 s simulados e também ao admitir um jogador, registrar ou executar uma transmissão e fechar a última conexão. O cliente tenta se reconectar com espera progressiva. Se perdeu a confirmação, a aba reenvia o mesmo número e identificador. O servidor recusa a reutilização do número por outro comando. Um envio que nunca chegou ao servidor pode se perder ao fechar a aba.

Sem clientes, o temporizador de alta frequência para. O primeiro [alarme do Durable Object](https://developers.cloudflare.com/durable-objects/api/alarms/) ainda segue o agendamento de 15 s. Cada alarme seguinte agrupa um minuto de simulação e grava uma vez. O motor mantém o passo de 50 ms, testa o rádio em cada passo e limita o lote a 1.220 passos sem clientes e 32 durante a sessão. Se houver atraso maior, a recuperação continua em lotes. Os comandos enviados durante a recuperação levam em conta esse atraso e uma nova expedição só desembarca quando a sala alcança o instante de entrada.

O servidor preserva a última amostra entregue e a próxima em trânsito por orbe. Ao reiniciar, só entrega o que já completou a viagem. As amostras intermediárias podem se perder. A migração de pacotes antigos remove informações do provedor descontinuado e conserva a textura pública e o instante original de cada imagem. O atlas consulta os dados pessoais do último sinal e as observações arquivadas até aquele instante. Consultar uma região antiga mantém a região inativa. Uma consulta lê no máximo oito regiões ainda fora do cache.

## Validação local

```powershell
npm test
npm run test:cloud
```

O segundo comando monta o pacote com `wrangler deploy --dry-run` e o executa no workerd via Miniflare. Usa armazenamento temporário independente. O teste abre dois WebSockets, recusa uma terceira conta e uma origem indevida, interrompe o processo de simulação com ações em trânsito, reabre os bancos, repete um envio e verifica recibos, isolamento, revogação e atraso. Para observar contadores locais sem conteúdo das mensagens, use `npm run dev:cloud -- --var LOCAL_METRICS:1`. Compare duas linhas para calcular diferenças de passos, bytes e gravações. Veja [as medições de interface e os limites do ensaio](validacao.md).

Para incluir um minuto completo sem clientes, ative a medição opcional no processo de teste.

```powershell
$env:ORBE_OFFLINE_MINUTE = '1'
try {
  node --test test/qa-expedition.test.js
  npm run test:cloud
} finally {
  Remove-Item Env:ORBE_OFFLINE_MINUTE
}
```

O primeiro teste usa banco em memória, relógio controlado e dois orbes em uma superfície fixa. Compara o resultado do alarme com 1.200 passos individuais, incluindo posição, energia, desgaste, leituras, memória do controlador e recibos. A CPU local é a soma dos tempos de usuário e sistema do processo Node durante o alarme. O Miniflare usa outro mundo e tempo real. Ele mede o intervalo entre a entrada no alarme e o fim da gravação pelos dois registros recebidos no processo de teste. Essa medida inclui a execução do emulador e pode variar com a carga da máquina.

## Capacidade e custos

### Expedição mineral em ambiente local

Em 26 de dezembro de 2026, o teste com Miniflare 4.20260710.0 abriu dois WebSockets e reiniciou a estação com o freio de um orbe e um programa de 4.096 bytes do outro em trânsito. O orbe ativou o programa aos 15,70 s da missão. Só o titular recebeu a fonte na viagem de volta. Até a confirmação e as consultas de isolamento, os clientes reabertos receberam respectivamente 330.331 e 303.414 bytes, com 122 quadros de estado cada. Esses totais incluem respostas de consultas e excluem os cabeçalhos de rede.

Após os comandos de retorno ao automático e ao firmware de fábrica, ambos os clientes saíram. O primeiro alarme recuperou 218 passos. O seguinte avançou **60 s em 1.200 passos**, sem conexões e sem enviar nenhum quadro.

| Medição local do minuto completo | Resultado |
| --- | ---: |
| Tempo entre registros do alarme | 1.268 ms |
| Linhas SQLite gravadas pelo jogo | 1 de estado e 4 de regiões |
| Estado ativo compactado | 246.416 bytes |
| Setores gravados, antes e depois de gzip | 131.155 e 33.840 bytes |
| Banco SQLite, antes e depois do minuto | 147.456 e 307.200 bytes |

Uma segunda rodada com dois clientes e novo mundo recuperou primeiro 217 passos. No minuto completo sem clientes, o alarme levou 934 ms para 1.200 passos e voltou a gravar cinco linhas. Somar o agendamento dá seis linhas nas duas rodadas. O pacote final do Worker no ensaio local ocupou 111,85 KiB com gzip. Essas durações são medições locais de tempo decorrido, sujeitas à carga da máquina.

### Duas horas simuladas e retomada

O teste abaixo reproduz o mundo 52 em SQLite em memória com o núcleo do Durable Object. O relógio avança em lotes de 60 s. O teste recria a sala a cada 30 minutos, sem anexar clientes. O primeiro orbe usa o piloto de fábrica. O segundo recebe o programa Reserva solar por rádio.

```powershell
$env:ORBE_OFFLINE_HOURS = '1'
try {
  node --test --test-name-pattern 'duas horas' test/qa-expedition.test.js
} finally {
  Remove-Item Env:ORBE_OFFLINE_HOURS
}
```

O motor completou 144.000 passos e quatro retomadas em 83,44 s de tempo decorrido e 85,97 s de CPU do processo Node. O último estado compactado ocupou 580.542 bytes. Foram 345 linhas de estado e regiões. Com os 120 agendamentos, o total projetado é 465 linhas. O adaptador de teste registra os agendamentos em memória. A [tabela de preços do Cloudflare](https://developers.cloudflare.com/durable-objects/platform/pricing/) contabiliza uma linha por chamada a `setAlarm()`.

| Orbe | Percurso | Espera acumulada | Integridade final | Descobertas |
| --- | ---: | ---: | ---: | ---: |
| Fábrica | 1.093,70 m | 6.137,20 s | 87% | 6 |
| Reserva solar | 460,43 m | 6.746,15 s | 95% | 6 |

Na primeira simulação, o piloto repetia leituras até a falha de ambos os chassis entre 90 e 100 min. As 1.056 linhas gravadas nessa rodada incluíam deslocamentos desnecessários. Na segunda, os dois orbes concluíram a campanha e aguardaram sob cobertura. Esse resultado depende das rotas, do clima e do programa escolhido. Uma expedição que siga em movimento pode exigir mais gravações.

### Interpretação das medições

O processo local do workerd usou cerca de 1,36 s de CPU na janela final de 50 s que incluiu o alarme, a infraestrutura do emulador e o encerramento. No ensaio independente com Node.js 25, um piloto de fábrica e um programa de espera, os mesmos 1.200 passos levaram 835 ms corridos e 1.000 ms de CPU do processo. O estado ocupou 192.976 bytes. Os dois ensaios usaram mundos e trajetos distintos.

Um alarme por minuto corresponde a 1.440 invocações por dia ou 43.200 em 30 dias de uma sala sem jogadores. A cadência anterior de 15 s correspondia a 172.800 invocações em 30 dias. Cada novo agendamento também conta como uma linha escrita, além das gravações do estado e dos setores. A [tabela de preços dos Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) considera o consumo agregado da conta. Uma conexão WebSocket convencional mantém a duração faturável enquanto estiver aberta. O intervalo sem clientes permite hibernação entre alarmes. O [limite padrão de CPU](https://developers.cloudflare.com/durable-objects/platform/limits/) é 30 s por invocação. Uma sala com mais regiões ativas ou trajetos mais longos precisa de nova medição.

Se todos os minutos repetissem as cinco linhas do ensaio mais o agendamento, seriam 8.640 linhas por dia de sala vazia. O volume varia com o percurso e com as regiões carregadas. A projeção é por mundo iniciado. A duração faturável, o consumo remoto desta versão e o custo efetivo na conta ainda precisam ser apurados.

### Ensaio publicado com dois orbes

Na versão `671baa7`, a sala temporária manteve dois jogadores, caiu para um durante a interrupção de rede e voltou a dois. Em 64,6 s de simulação o objeto registrou 1.292 passos físicos, 4.701.822 bytes enviados e 425.984 bytes de banco SQLite. Um perfil novo voltou com o mesmo recibo aos 69,15 s. A reconexão não consumiu uma vaga extra.

Na janela de 26 de dezembro de 2026 entre 11:08:00 e 11:09:59 UTC, a [API de métricas dos Durable Objects](https://developers.cloudflare.com/durable-objects/observability/graphql-analytics/) atribuiu ao objeto com tráfego WebSocket 139 mensagens de entrada, 763 de saída, 8,39 s de CPU, 8,565 GB·s de duração, 86 linhas lidas e 36 gravadas. Não houve erro de limite de memória ou CPU. A memória p95 de 51,68 MiB é a do ambiente de execução, que pode ser compartilhado por mais de um objeto.

Na mesma janela, o Worker registrou 34 requisições, 4 subrequisições e zero erros. O [D1](https://developers.cloudflare.com/d1/observability/metrics-analytics/) registrou 6 consultas de leitura e 4 de escrita, com 15 linhas lidas e 14 gravadas. O [R2](https://developers.cloudflare.com/r2/platform/metrics-analytics/) registrou 16 operações GetObject e 14.108.139 bytes de resposta. Os totais desses serviços abrangem a janela inteira e podem incluir outras verificações. Parte do cadastro começou antes do intervalo. Os números medem consumo e não estabelecem um custo mensal.

Em 26 de dezembro de 2026, entre 02:49:00 e 02:50:59 UTC, duas contas temporárias usaram um objeto separado, no mesmo Worker da estação. A leitura abaixo veio da API de Analytics da Cloudflare, com filtro por serviço e intervalo. A linha do objeto de teste corresponde ao objeto com tráfego WebSocket. O restante mede o serviço inteiro no intervalo e pode incluir verificações administrativas.

| Serviço | Consumo observado |
| --- | --- |
| [Worker](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/) | 47 requisições, 5 subrequisições e zero erros. CPU p95 de 4,294 ms. |
| [Objeto da sala](https://developers.cloudflare.com/durable-objects/observability/graphql-analytics/) | 98 mensagens de entrada e 573 de saída. CPU acumulada de 6,95 s, duração de 6,486 GB·s, memória do isolate p95 de 47,51 MiB, 38 linhas lidas e 29 gravadas. |
| [D1](https://developers.cloudflare.com/d1/observability/metrics-analytics/) | 13 consultas de leitura e 5 de escrita, com 27 linhas lidas e 17 gravadas. |
| [R2](https://developers.cloudflare.com/r2/platform/metrics-analytics/) | 18 operações GetObject. |

No conjunto de objetos da estação, a Cloudflare classificou 13 invocações como bem-sucedidas e quatro como `clientDisconnected` durante o teste com interrupções de rede e fechamento de páginas. A memória do isolate pode incluir mais de uma instância. A amostra não apura a fatura. O crescimento do banco e os custos de uma sessão prolongada continuam em avaliação.

### Referências da versão 0.3.0

A publicação enviou 32 arquivos estáticos e nove mídias. O pacote do Worker ocupou 104,87 KiB com gzip e o Wrangler registrou 7 ms de inicialização. A consulta de conferência do D1 remoto leu uma linha e não gravou nenhuma. O banco ocupava 49.152 bytes. As duas vagas ficaram disponíveis. A verificação HTTPS cobriu a tela de entrada, o bloqueio de cadastro sem convite e a leitura das mídias. As sessões multiplayer e medições abaixo usaram o Worker local. Não houve apuração da fatura.

- A versão 0.3.0 registrou 26 gravações regionais e cinco de estado em 75,1 s de piloto com dois orbes, após o último cliente sair. Somando cinco agendamentos, foram 36 linhas estimadas em 1.502 passos. Nesse ritmo seriam cerca de 41,4 mil por dia ou 1,24 milhão por mês. O gzip reduziu 1.512.551 bytes regravados em setores para 436.312 bytes. O último estado ocupou 131.501 bytes. O banco passou de 167.936 para 417.792 bytes na janela. São trajetos e condições de uso diferentes dos da medição anterior. Comandos, recargas, regiões densas e crescimento do banco podem mudar o resultado.
- Na sessão com oito ações por cliente, o navegador recebeu 32,7 KiB/s no Chrome e 26,7 KiB/s no WebKit. Cada ação nova exige salvar a fila e a entrega. A uma ação por segundo por pessoa por quatro horas diárias, só a gravação de um bloco por entrada e outro por entrega já pode acrescentar 57.600 linhas por dia. Vários blocos, índices ou novas regiões podem elevar esse total.

- Antes do agrupamento por setores, em 75,1 s de simulação com dois orbes e sem novos comandos, 1.502 passos geraram 194 gravações de linhas regionais, incluindo índices, e cinco de estado. Com mais cinco agendamentos estimados, são cerca de 235 mil gravações por dia ou 7,04 milhões em 30 dias se o ritmo se mantiver. A [franquia do SQLite de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) é de 100 mil por dia no plano gratuito e 50 milhões por mês no pago. **O plano gratuito pode interromper a sala**. A quantidade depende do trajeto, dos envios e das regiões revisitadas.
- Na mesma amostra, 403.204 bytes regionais passaram a 133.011 bytes com gzip, redução de 67%. A última gravação de estado ocupou 265.609 bytes. O banco local acumulado ocupava 8.364.032 bytes e incluía dados anteriores à compactação. A taxa de gravação não mede o crescimento líquido do banco.
- Uma sala continuamente ativa por 30 dias consumiria até 331.776 GB·s de duração, calculados com 0,128 GB. Um alarme a cada 15 s somaria 172.800 chamadas. Com dois clientes enviando uma mensagem de protocolo por segundo durante quatro horas por dia, seriam mais 43.200 requisições equivalentes, além das conexões. O [plano pago de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) inclui 400 mil GB·s, 1 milhão de requisições e 5 GB-mês de armazenamento.
- O D1 participa da autenticação, sem consultas por quadro. Verifique as [cotas do D1](https://developers.cloudflare.com/d1/platform/pricing/) ao medir entradas e reconexões. Uma carga das nove mídias envia 6.907.448 bytes com nove operações de classe A. Uma leitura completa sem cache usa nove operações de classe B, mais eventuais leituras parciais. Veja as [franquias do R2 Standard](https://developers.cloudflare.com/r2/pricing/).
- A referência de orçamento para a sala é o [mínimo de US$ 5 mensais do Workers Paid](https://developers.cloudflare.com/workers/platform/pricing/) se o consumo agregado da conta ficar nas franquias. Não é teto de custo. A projeção exclui serviços externos de IA, impostos, outros projetos e excedentes.
- No emulador, o processo workerd mais ocupado usou 2,80 s de CPU em 25,01 s e entre 258 e 271 MiB residentes, incluindo a infraestrutura local. Em 27 leituras, o pico de heap usado foi 35,8 MiB e o de memória de buffers foi 13,7 MiB. Esses valores não garantem o cumprimento dos [limites do ambiente remoto](https://developers.cloudflare.com/durable-objects/platform/limits/). A compactação e o SQLite local ao objeto ainda consomem tempo na mesma execução da física.

Antes de aumentar o limite, acompanhe uma sessão de pelo menos um dia no ambiente de teste. Compare CPU por invocação, memória, duração, leituras, gravações, crescimento do banco, tráfego de mídia e tempo para recuperar atraso. Meça também o Safari em aparelho físico. O teste local usa WebKit para Windows.

## Publicar e atualizar

Use uma conta com D1, R2 e Durable Objects disponíveis. Restrinja o acesso aos dois participantes antes de abrir o cadastro, por exemplo com Cloudflare Access no endereço de teste. Não exponha uma segunda URL desprotegida. Use HTTPS para o Safari do iPhone. O endereço 127.0.0.1 do computador não funciona no telefone.

A sala atual já tem banco, bucket e migration. Para outro ambiente, ajuste os nomes e crie apenas os recursos ausentes na conta de destino.

```powershell
npm exec -- wrangler login
npm exec -- wrangler d1 create orbe-contas
npm exec -- wrangler r2 bucket create orbe-midia
```

Em [wrangler.jsonc](../wrangler.jsonc), confira se `database_id` é o identificador do D1 de destino. Preserve o nome do objeto, a classe e a migration `v1` ao atualizar o mesmo planeta. Antes da primeira publicação, prepare fora da árvore um arquivo de segredos com a linha `REGISTRATION_SHA256=<resumo hexadecimal SHA-256 do convite>`. Use um convite aleatório de alta entropia, sem espaços nem quebra de linha, e passe o caminho absoluto do arquivo em `$env:ORBE_SECRETS`. Sem essa configuração inicial o cadastro ficará aberto. A implantação existente já contém o segredo. O Wrangler o preserva em atualizações sem `--secrets-file`. Não grave o convite no Git.

Confira a conta e os destinos antes de aplicar migrations e enviar mídia. Em atualizações, envie as mídias apenas quando mudarem. As etapas abaixo gravam no ambiente remoto, exceto a verificação do pacote.

```powershell
npm exec -- wrangler d1 migrations apply orbe-contas --remote
node cloud/media.js --remote
npm run check:cloud
npm exec -- wrangler deploy --secrets-file "$env:ORBE_SECRETS"
```

Abra o endereço HTTPS nos dois aparelhos. Repita o ensaio de acesso e reconexão, incluindo a volta do Safari após bloquear a tela. Confira os contadores da conta antes de ampliar o acesso.
