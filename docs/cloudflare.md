# Nival compartilhado no Cloudflare

O mesmo núcleo de simulação atende o servidor local e o Worker. Cada ambiente cria seu próprio planeta. O teste local não modifica as missões do Windows nem provisiona serviços remotos.

O [endereço principal](https://orbe-vivo.rnahumaf.workers.dev/) e [o endereço de Nival](https://orbe-vivo.rnahumaf.workers.dev/?mundo=nival) abrem o mesmo Durable Object `nival-v1`. O navegador mantém esse destino nas reconexões. A [missão original](https://orbe-vivo.rnahumaf.workers.dev/?mundo=original) permanece em `aurora-v1`, acessível apenas a suas contas. Clientes antigos sem parâmetro no rádio continuam na sala da conta.

A migração `0006_passwords.sql` acrescenta um campo opcional e dois índices ao D1. Os nomes mantêm a unicidade global, inclusive para as contas anteriores. Nenhuma missão muda de objeto. A conta pública recebe o destino `nival-v1` no servidor. A seleção de mundo aceita somente os destinos previstos. Ensaios com prazo continuam isolados.

## Lago Espelhado em Three.js

O [acesso à expedição 3D](https://orbe-vivo.rnahumaf.workers.dev/?mundo=nival3d) usa o login da estação e segue para `/nival3d/` sem abrir o rádio do planeta. O Wrangler executa `cloud/build-nival.js` para gerar os arquivos em `public/nival3d/` a partir de `nival3d/`. As texturas de superfície e o áudio continuam no R2. A versão local da porta 48577 usa o IndexedDB e não envia dados para a conta.

A migração `0007_nival3d.sql` cria uma linha por conta no D1 quando o jogador confirma a primeira ação. A rota `/api/nival3d` recupera a sequência por GET e acrescenta uma ação por POST. A identidade vem da sessão. A gravação verifica também o vínculo da aba, a revisão esperada e a ordem dos cortes. Os registros antigos de coleta continuam disponíveis para reconstituir a partida. A câmera e o terreno são processados no navegador. Ao mudar o catálogo ou a rampa, preserve o significado dos identificadores já salvos.

Aplique `0009_nival3d_worlds.sql` antes de publicar o menu de mundos. A expedição existente passa a ser o Mundo 1. O GET também retorna o mundo ativo, a geração da partida, a posição de retomada e a lista de checkpoints da conta. O POST aceita salvar, carregar, excluir um ponto e iniciar outro mundo. O D1 registra as ações e as lembranças sem entregar a memória privada ao navegador. Cada troca muda a geração e invalida comandos antigos mesmo quando o número de ações é igual. O saldo e o intervalo entre consultas continuam vinculados à conta.

### Piloto autônomo do lago

O piloto usa `conectar` para ligar o lago ao cânion, `cavar` para traçados livres e `escavar` para avançar pela galeria original. A operação `excavate` de `POST /api/nival3d` valida o turno, a geometria autorizada com precisão de centímetros e a versão de `lab`. A gravação registra a posição de retomada e acrescenta a obra com o horário do servidor em `lab.works`. O campo é opcional nos mundos existentes e segue no mesmo checkpoint do inventário. A sequência `actions` mantém a numeração da galeria. A simulação da água roda no navegador, sem uma consulta de IA por passo.

Aplique as migrações até `0012_ai_credit.sql` antes de atualizar o Worker. A IA do lago requer o segredo `OPENROUTER_API_KEY_bichinho_virtual` e saldo para uma decisão. A autorização vale para qualquer conta com saldo e dispensa o antigo `NIVAL_AI_BINDING`. Abrir o lago inicia consultas pagas automaticamente quando disponíveis. A configuração do planeta compartilhado permanece independente.

A migração `0010_nival3d_lab.sql` guarda o percurso e a oficina em `lab`. A operação `trail` envia posições. O Worker registra as áreas visitadas, inclusive as que nada renderam. A operação `craft` verifica a receita e o estoque antes de registrar a fabricação ou a instalação. As duas usam a versão esperada do mundo com e sem IA. Com IA, a gravação também exige o turno e a ação autorizada. Os checkpoints preservam as áreas, os materiais e as peças. Amostras antigas já contam como materiais disponíveis.

O navegador consulta `POST /api/nival3d/agent` com a revisão da campanha, uma imagem do visor de 192 × 120 pixels, leituras, o resultado da ferramenta anterior, o perfil do Orbe, lembranças recentes, um trecho da conversa e até quatro mensagens de 320 caracteres. O servidor valida a conta e a revisão e consulta o [DeepSeek V4.1 Flash 1214](https://openrouter.ai/deepseek/deepseek-v4.1-flash-1214) com o [raciocínio desativado](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens) (`reasoning.effort = "none"`). Cada turno exige uma única [chamada de ferramenta em Responses](https://openrouter.ai/docs/api_reference/responses/tool-calling). Cada mensagem tem um identificador independente do texto. O cliente recebe a ordem validada, o número do turno, as respostas por mensagem e o andamento dos compromissos. O plano aparece no diário quando o Orbe retoma a partida ou muda de ideia.

O servidor libera a primeira manifestação espontânea após 45 segundos. A cada oportunidade o Orbe pode ficar em silêncio, falar ou registrar um pensamento de até 84 caracteres. O balão dura sete segundos e o diário conserva o pensamento. Cada oportunidade, recado ou resultado que exige resposta inicia uma pausa de dois minutos. O chat e os resultados pedidos continuam disponíveis durante a pausa. As decisões e a cobrança por consulta seguem o mesmo ritmo.

A ferramenta `inventario` revela os materiais, os objetos prontos e as receitas. O visor identifica o terreno e os minerais visíveis. A passagem do lago ao cânion usa o traçado calculado no jogo. A IA recebe o sentido da corrente e a confirmação de chegada.

Aplique `0011_nival3d_memory.sql` antes de publicar o piloto com memória de 32k. O D1 mantém por mundo o desejo, o horário da próxima oportunidade de falar, as condições de término dos pedidos ativos, a última chamada e um histórico de posições, resultados por trecho, lembranças e falas espontâneas do orbe. Os checkpoints guardam esse histórico sem a chamada pendente. O piloto incorpora as lembranças e falas dos salvamentos antigos na primeira decisão confirmada. O Worker descarta as imagens, os recados do rádio e os itens de raciocínio após a consulta. O navegador guarda o diário pessoal, as conversas e o vínculo no IndexedDB por conta e geração, com cópia apenas nos checkpoints solicitados. Esses dados pessoais não acompanham a partida entre dispositivos.

A janela de 32.768 tokens inclui as instruções, as ferramentas, a observação atual e até 900 tokens de resposta. O servidor estima o espaço restante pelo consumo de entrada do turno anterior, com margem de 1.536 tokens. Quando necessário, remove os registros mais antigos por inteiro. Confere o total no recibo antes de aceitar a decisão. Históricos maiores podem consumir o saldo em menos turnos.

O intervalo mínimo é de 4,2 s. Uma transação no D1 confere a geração, a revisão do terreno e o saldo e reserva US$ 0,005 por turno (R$ 0,035). A taxa é R$ 7 por dólar. Os valores usam inteiros em milionésimos e a taxa de cada turno fica registrada em `ai_usage`. O recibo válido liquida a reserva uma única vez, mesmo após troca de mundo ou resposta de jogo inválida. Sem recibo confiável, a reserva continua pendente (`cost_usd IS NULL`). O custo diário permanece como métrica. O acesso à IA do lago online depende do saldo da conta, sem limite diário.

As recargas usam [Checkout Pro do Mercado Pago](https://www.mercadopago.com.br/developers/pt/reference/preferences/_checkout_preferences/post). Configure no Worker os segredos `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` da aplicação do Orbe. Habilite [notificações de pagamentos](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications) para `/api/payment` na origem pública HTTPS. Sem os dois segredos, o botão de pagamento fica indisponível. A carteira continua aceitando créditos administrativos.

`POST /api/credit` vincula a sessão a uma recarga pendente de R$ 10, R$ 20 ou R$ 50. O retorno do navegador não credita a conta. O Worker verifica a assinatura da notificação e [consulta o pagamento](https://www.mercadopago.com.br/developers/pt/reference/payments/_payments_id/get) antes de confirmar a referência, o ambiente de produção, o valor e a moeda BRL. Uma notificação repetida não soma saldo. Estornos e contestações atualizam o lançamento original. Créditos administrativos usam uma referência exclusiva em `ai_credit`, com `source='grant'` e `amount=confirmed`. Um checkpoint nunca restaura o saldo.

Em falhas de rede ou do provedor, há uma tentativa automática por interrupção, sujeita ao saldo. A aba oculta, o menu de mundos e a carteira suspendem novas consultas.

**Reconectar** confere o vínculo, a geração, as ações e a versão do percurso e do inventário. Se a partida mudou, o jogo volta ao estado confirmado pelo servidor. Na mesma partida, o piloto preserva a fila da aba, sincroniza coletas pendentes e faz uma nova leitura antes de pedir uma decisão. Ao recarregar, mensagens ainda na fila aparecem como interrompidas e não são reenviadas automaticamente.

## Conta e acesso

O cadastro público usa nome de explorador e senha, sem convite. A estação cria a conta e a sessão na mesma transação. O servidor normaliza a senha em NFC, exige de 15 a 128 caracteres e usa scrypt com 16 bytes aleatórios de sal por senha, N = 32.768, r = 8 e p = 3. Veja os critérios de [comprimento do NIST](https://pages.nist.gov/800-63-4/sp800-63b.html) e o [perfil de 32 MiB da OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt). Verifique o [limite de CPU do Worker](https://developers.cloudflare.com/workers/platform/limits/) antes de mudar de plano.

Contas sem senha podem defini-la no navegador com sessão ativa ou após entrar com um link pessoal válido. A atualização exige o vínculo da conta, a sessão ainda válida e o campo vazio. O link antigo continua funcionando até uma recuperação. A página remove o fragmento da URL e envia a credencial por POST.

Para recuperar uma conta, o administrador confirma o titular e associa ao jogador o resumo SHA-256 de um segredo aleatório de 32 bytes codificado em base64url, com validade em milissegundos Unix na tabela `recovery`. Entregue o link com o fragmento `#recuperar=` em canal privado. A confirmação troca a chave pessoal, permite definir uma nova senha e revoga as sessões e os links de recuperação anteriores da conta em uma transação. O identificador do jogador permanece o mesmo. Nunca inclua esses links em logs ou capturas.

## Abrir localmente

Use Node.js 22.16 ou posterior e npm na raiz do projeto.

```powershell
npm ci
npm run init:cloud
npm run dev:cloud
```

A inicialização aplica as migrations locais do D1 e envia as texturas e o áudio para o R2 local. Repita-a quando mudar as migrations ou as mídias. O Wrangler guarda os dados em `.wrangler/state`. Apagar esse diretório perde o planeta e as contas locais.

1. Abra [a estação local](http://127.0.0.1:8787/) em dois perfis de navegador independentes. Duas abas no mesmo perfil compartilham a sessão.
2. Em **Criar conta**, escolha um nome diferente por perfil e uma senha de teste. Clique em **Criar conta e entrar**.
3. Aguarde o primeiro sinal. Em **Programar**, transmita um exemplo em um perfil. Recarregue a aba durante a transmissão. Em **A bordo**, confira se a versão muda apenas nesse perfil após a chegada da confirmação. O recibo registrado deve voltar com o mesmo número.
4. Feche os dois perfis. Com o processo do Wrangler ativo, o planeta deve continuar avançando. Ao reiniciá-lo no mesmo diretório, aguarde uma nova imagem. Confira o relógio, o número do orbe e o piloto em cada perfil.

O cadastro público não reserva uma vaga permanente. Entrar com a mesma conta em outro aparelho transfere a sessão. Sair encerra a sessão e preserva o orbe.

Para ensaios isolados, configure `TRIAL_SHA256` com o resumo de um convite independente e `TRIAL_UNTIL` com um prazo Unix em milissegundos de até três horas. O Worker deriva a sala de teste apenas da sessão verificada. O prazo não se renova nas reconexões. O administrador pode medir os contadores do objeto pela requisição de rádio `metrics` nessa sala. Ao terminar, remova as contas de ensaio pelo identificador exato da sala.

O parâmetro opcional `?medir=1` ativa até seis amostras de oito segundos. A tabela `measurements` guarda agregados, modo, classe de navegador, dimensões e orientação. Uma nova gravação expurga amostras de seis horas ou mais. Aplique as migrações em ordem, inclusive `0005_percentiles.sql`. As amostras anteriores mantêm p99 nulo. A estação mede p95 e p99 dos intervalos entre chamadas do navegador, desenhos e mudanças de pose, além do tempo síncrono de desenho. O aparelho não envia posições, imagens nem o relógio da missão. Compare as pausas de 100 ms ou mais durante movimento contínuo. A câmera parada economiza desenhos. Com menos de 100 intervalos, o p99 corresponde ao maior intervalo observado.

## Como a sala funciona

| Parte | Responsabilidade |
| --- | --- |
| Static Assets | Entrega HTML, CSS, módulos e o worker de geometria. A lista de exclusão separa os arquivos atendidos pelo R2. |
| Worker | Verifica origem e sessão antes de abrir o WebSocket. Encaminha ao planeta a identidade obtida do D1. A API pública não oferece comandos administrativos do Windows. |
| D1 | Guarda a identidade, o verificador de senha, resumos dos links antigos e das sessões. O cookie é HttpOnly, SameSite Strict, Secure em HTTPS e expira em sete dias. O limite é de 12 tentativas por minuto por IP e, no fluxo de senha, também por nome. |
| Durable Object | Uma instância SQLite por mundo mantém o relógio, a geração, a física e todas as expedições. Cada conexão recebe uma base completa seguida de diferenças de estado e cena. |
| R2 Standard | Guarda oito texturas e uma faixa de efeitos. O Worker aceita apenas os nomes previstos, com ETag e leitura parcial de áudio. O navegador pode reutilizar os arquivos por um dia. |

O planeta começa com a primeira conexão. A física avança em passos de 50 ms. O rádio captura a cena a cada 200 ms em boas condições, a cada 300 ms com sinal fraco e a cada segundo sem observador. O enlace é direto. Tempestades podem interromper a entrega.

O Durable Object associa ao pacote as poses intermediárias do próprio orbe. A conexão só recebe o trecho depois da chegada da captura final. A estação mostra a primeira imagem, reserva 550 ms de capturas já recebidas e interpola o movimento no relógio do navegador. A fila tem limite de 24 capturas. A tela, o áudio, o diário, os recibos do orbe e as consultas ao atlas e ao observatório seguem a reprodução. O registro local do envio e os controles de câmera continuam imediatos. Em uma reconexão a nova base substitui a fila. As poses intermediárias ficam na memória e não aumentam o tamanho do salvamento.

O Worker executa o piloto de fábrica e o [firmware do jogador](sdk.md) no próprio motor. O rádio aceita `firmware` e, na sala pública de Nival, `objective`. Ordens de pilotagem e de uso de ferramentas são recusadas, inclusive quando partem de abas antigas. O pedido de firmware admite um único campo em `args`. Use `source` para enviar até 4.096 bytes UTF-8, `version` para reativar uma versão relatada pelo orbe ou `factory: true` para restaurar o piloto. O servidor recusa erros de sintaxe antes de avançar a fila. O orbe instala o programa com sinal e na ordem de envio. A primeira captura após a instalação já inclui a versão ativa e o recibo. A fonte e a memória pertencem ao jogador. A estação só recebe a fonte do próprio programa ativo.

## Decisões de exploração no Nival público

O [JEV 1.16](https://openrouter.ai/typesafe/jev-1.16) escolhe entre alternativas do motor. O Worker usa a [API Decisions](https://openrouter.ai/docs/guides/features/decisions) do OpenRouter em `/api/v1/decisions`. O modelo publica a modalidade de saída `decisions`. A integração usa as questões de escolha dessa API, indisponíveis em Responses. O servidor exige o modelo previsto, uma resposta válida para cada questão e o custo informado pelo provedor. As decisões externas podem variar. O piloto local, o simulador de treino e a VM do jogador continuam independentes da rede.

Apenas o Worker precisa da chave. Na pasta do projeto, registre o segredo pelo campo oculto do Wrangler.

```powershell
& .\node_modules\.bin\wrangler.cmd secret put OPENROUTER_API_KEY_bichinho_virtual --name orbe-vivo
```

O servidor só consulta o JEV com conexão ativa, na superfície, com o piloto de fábrica e enquanto o orbe tem condições de explorar. O alarme sem jogadores continua usando a simulação local. Não há consultas durante a recuperação do relógio, na missão original ou com firmware próprio. Cada orbe tem no máximo uma consulta simultânea e a sala admite duas. O intervalo normal é de 18 s. A mudança de objetivo pode antecipar a próxima consulta, com mínimo de 6 s desde a anterior. O rádio admite um objetivo a cada 5 s.

A consulta inclui o objetivo, um PNG da memória local de 10 × 9 m, dados do equipamento, clima, rumos livres, até cinco medições e cinco sinais observados, além das três últimas decisões aplicadas. O Worker omite a identidade, o código, a memória do firmware, as mensagens de terceiros e os parâmetros de geração. A imagem vem dos instrumentos do próprio orbe. O navegador não envia imagens da tela. Evite dados pessoais no objetivo.

O JEV considera a rota, possíveis bloqueios, o próximo sinal e, com objetivo personalizado, o retorno à base. A simulação avança durante os 7 s de prazo da consulta. Cada alternativa só pode ser usada uma vez. O motor confere a passagem e as condições locais antes de agir. Descarta propostas de outra conexão, de um objetivo ou firmware substituído, de outro clima, com idade acima de 24 s de simulação ou deslocamento superior a 12 m. Na indisponibilidade, o piloto continua a bordo. O histórico registra apenas escolhas efetivadas.

### Limites de gasto

O Durable Object único de Nival guarda em SQLite o total da sala e o total de cada jogador em milionésimos de dólar por dia UTC. Uma transação reserva US$ 0,014 antes de cada pedido. A reserva cobre 262.144 tokens ao teto aceito de US$ 0,05 por milhão de tokens de entrada, com margem. O pedido exige preços zero por saída e por chamada. O motor arredonda o custo recebido para cima, libera a diferença e conserva a reserva quando não há recibo confiável. Consultas concorrentes e reinícios respeitam o saldo já comprometido.

O limite é de US$ 0,10 por jogador e US$ 1 para toda a fase por dia. O teto operacional da sala é de US$ 0,9999, com US$ 0,0001 de margem para o ensaio de publicação. Sem saldo para uma reserva inteira, o jogador continua com o piloto local. Os limites cobrem as consultas do jogo a esse modelo. Não incluem a infraestrutura do Cloudflare nem eventuais usos da mesma conta fora do jogo.

Em 26 de dezembro de 2026, uma prévia remota do Worker consultou o modelo com dados fictícios de uma missão. O OpenRouter respondeu HTTP 200 e informou US$ 0,000034566 pelas quatro escolhas em conjunto. Essa medição isolada não prevê o gasto de outras expedições.

## Recuperação

O SQLite agrupa até 8 × 8 regiões inativas por setor e utiliza linhas individuais em setores muito densos. O objeto salva as regiões, o tempo simulado, os orbes, os comandos pendentes e os recibos em uma transação. O estado ativo usa gzip em partes de até 512 KiB. O diário conserva os 512 eventos visíveis mais recentes do planeta e filtra o acesso por jogador. Cada orbe tem sua série de telemetria.

Nival admite 12 orbes em simulação simultânea. Ao precisar de espaço, o servidor suspende o piloto desconectado há mais tempo e guarda seus dados privados e pacotes na tabela `standby` na mesma transação do mundo. Corpo, carga e mapa regional continuam no planeta. Na volta, o servidor valida a identidade, recarrega o piloto e remove os blocos da tabela. Se todos estiverem conectados, o rádio fecha com o código 4013 e o navegador tenta novamente a cada dez segundos. A capacidade do mundo também depende das áreas de pouso disponíveis e do crescimento do estado persistente.

Com jogadores conectados, o servidor salva a cada 15 s simulados e também ao admitir um jogador, registrar ou executar uma transmissão e fechar a última conexão. O cliente tenta se reconectar com espera progressiva. Se perdeu a confirmação, a aba reenvia o mesmo número e identificador. O servidor recusa a reutilização do número por outro comando. Um envio que nunca chegou ao servidor pode se perder ao fechar a aba.

Sem clientes, o temporizador de alta frequência para. O primeiro [alarme do Durable Object](https://developers.cloudflare.com/durable-objects/api/alarms/) ainda segue o agendamento de 15 s. Cada alarme seguinte agrupa um minuto de simulação e grava uma vez. O motor mantém o passo de 50 ms, testa o rádio em cada passo e limita o lote a 1.220 passos sem clientes e 32 durante a sessão. Se houver atraso maior, a recuperação continua em lotes. Os comandos enviados durante a recuperação levam em conta esse atraso e uma nova expedição só desembarca quando a sala alcança o instante de entrada.

O servidor preserva a última amostra entregue por orbe. Na retomada de uma missão anterior, a estação remove a espera de propagação e mantém o instante de envio, a ordem da fila e os recibos. A migração de pacotes antigos remove informações do provedor descontinuado e conserva a textura pública e o instante original de cada imagem. O atlas consulta os dados pessoais do último sinal e as observações arquivadas até aquele instante. Consultar uma região antiga mantém a região inativa. Uma consulta lê no máximo oito regiões ainda fora do cache. O mapa envia as medições por célula junto das faixas observadas pelo próprio orbe, sob demanda.

## Validação local

```powershell
npm test
npm run test:cloud
```

O segundo comando monta o pacote com `wrangler deploy --dry-run` e o executa no workerd via Miniflare. Usa armazenamento temporário independente. Os testes cobrem cadastro aberto, acesso com a conta anterior, quatro orbes no mesmo Nival, persistência após reinício, separação da missão anterior e dos ensaios, troca de aparelho, revogação, latência e rejeição de origem indevida. Para observar contadores locais sem conteúdo das mensagens, use `npm run dev:cloud -- --var LOCAL_METRICS:1`. Veja as [medições e os limites do ensaio](validacao.md).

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

### Mapa e geologia 2

A consulta `chart` usa o mesmo limite de duas consultas por segundo do atlas. A estação entrega as faixas de células observadas e até 3.000 pontos do trajeto do titular, limitados à imagem recebida. Cada página lê no máximo oito regiões. Depois de carregar o arquivo inicial, a tela atualiza a memória recente enquanto o mapa está aberto. Regiões antigas sem o índice de observação podem ficar de fora caso já não estejam próximas do trajeto guardado. Abrir o mapa não reativa a física de um setor arquivado.

As leituras geológicas ocupam até 32 posições por orbe. Uma mudança de célula substitui uma posição por vez. Os coeficientes do planeta e o cache de sorteios permanecem no servidor e são recalculados na retomada. O formato das tabelas de armazenamento permanece o mesmo.

No ensaio com dois orbes, `ORBE_OFFLINE_MINUTE=1` e `npm run test:cloud`, o segundo alarme sem clientes avançou 60,05 s em 1.201 passos. O intervalo entre registros do alarme foi de 1.162 ms. O ensaio contou seis linhas gravadas incluindo o agendamento, 255.884 bytes no estado e 311.296 bytes no banco do objeto. O Worker ocupou 120,62 KiB com gzip na compilação local. Esses valores vêm do Miniflare. O intervalo inclui trabalho do emulador e não mede CPU faturada ou custo de produção.

Em uma sessão local com dois navegadores durante a partida, o WebKit para Windows em 390 × 844 registrou intervalos de quadro p95/p99 de 30/31 ms e custo de desenho de 1/1 ms na amostra com movimento. O Chromium em 1440 × 900 registrou 17,8/18,2 ms e 0,6/0,7 ms. As duas amostras registraram zero pausas de pose. A medição não cobre um iPhone físico.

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

O ensaio curto com 12 conexões ainda precisa de acompanhamento prolongado para estimar custo e crescimento do banco. Acompanhe CPU por invocação, memória, duração, leituras, gravações, tráfego de mídia e tempo para recuperar atraso. O teste local de iPhone usa WebKit para Windows.

## Publicar e atualizar

Use uma conta com D1, R2 e Durable Objects disponíveis. Use HTTPS para o Safari do iPhone. O endereço 127.0.0.1 do computador só funciona localmente.

A sala atual já tem banco, bucket e migration. Para outro ambiente, ajuste os nomes e crie apenas os recursos ausentes na conta de destino.

```powershell
npm exec -- wrangler login
npm exec -- wrangler d1 create orbe-contas
npm exec -- wrangler r2 bucket create orbe-midia
```

Em [wrangler.jsonc](../wrangler.jsonc), confira se `database_id` é o identificador do D1 de destino. Preserve os nomes dos objetos, a classe e a migração `v1` ao atualizar o mesmo planeta. O segredo existente `REGISTRATION_SHA256` protege apenas os convites antigos da sala original. Novos cadastros por senha em Nival independem dele. Não grave segredos no Git.

Confira a conta e os destinos antes de aplicar migrations e enviar mídia. Em atualizações, envie as mídias apenas quando mudarem. As etapas abaixo gravam no ambiente remoto, exceto a verificação do pacote.

```powershell
npm exec -- wrangler d1 migrations apply orbe-contas --remote
node cloud/media.js --remote
npm run check:cloud
npm exec -- wrangler deploy --keep-vars
```

Abra o endereço HTTPS nos dois aparelhos. Repita o ensaio de acesso e reconexão, incluindo a volta do Safari após bloquear a tela. Confira os contadores da conta antes de ampliar o acesso.
