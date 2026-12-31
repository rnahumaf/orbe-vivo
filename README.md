# Orbe Vivo

## Nival · Primeira expedição

Bilionários financiam expedições concorrentes para instalar as primeiras colônias humanas. Da nave Aurora, você programa um orbe solar enviado antes da tripulação. A primeira disputa em Nival é científica. Quem consegue medir uma propriedade inédita e quanto de energia a expedição gasta para isso?

Nival é um exoplaneta fictício inspirado em TRAPPIST-1e, Encélado e Titã. A primeira expedição começa dentro de um contêiner numa planície mineral sob uma estrela avermelhada. A superfície, os depósitos e os instrumentos são uma simulação de jogo. A presença de vida continua em aberto.

### Começar sem alterar uma missão salva

Use [Node.js 22.16 ou posterior](https://nodejs.org/). Na pasta do projeto, execute `node server.js --nival` e abra [a estação local](http://127.0.0.1:48576/). Esse modo cria uma partida em memória. Encerre o servidor com `Ctrl+C` para descartá-la. Para jogar com persistência, use `npm start` com a mesma porta livre.

1. Clique em **Iniciar missão**. Toque no armário para ver as peças. O piloto de fábrica retira os componentes, monta um controlador, instala-o no minirrobô e atravessa a porta. Toque no orbe para acompanhar a missão.
2. Abra **Menu → A bordo** para consultar o firmware ativo, a velocidade, o rumo e a atividade na última imagem recebida. Toque no cristal da cena ou em um sinal de **Descobertas** para acompanhar a medição da densidade e a leitura do espectro. A primeira sustenta a hipótese. A segunda confirma a composição.
3. Depois da coleta, acompanhe o retorno à base em **Mapa**. O orbe leva a amostra de 480 g até lá e fabrica uma microssonda. A dureza determina a vida da ponta. A condutividade altera o consumo por leitura.
4. Quando o orbe voltar à rocha com a ferramenta, consulte a resistência, a condutividade térmica, os instrumentos e os primeiros registros em **Descobertas**. Cada porção pode ser retirada uma única vez na sala.
5. Em **Programar → Editar código**, carregue um exemplo e use **Validar** e **Simular**. Compare as barras da fábrica e do rascunho. Volte a **Editar código** e toque em **Transmitir**. Acompanhe a confirmação e as decisões em **Transmissão**. O [SDK Orbe 1](docs/sdk.md) explica a linguagem, os ensaios, os limites e a restauração.

Cada nova expedição começa com um armário próprio no contêiner. Ele guarda dois fios, duas placas de circuito, duas chapas, uma peça de reposição e uma bateria. O orbe conhece os projetos do controlador, do minirrobô, do painel solar e da peça de reposição. Depois de montar o minirrobô, sobra material para um painel solar.

Em **Menu → Carga**, abra **Inventário** para comparar a mala com o armário. Toque em uma peça para ver seus detalhes. Em **Projetos**, toque no painel solar para conferir quantos componentes estão a bordo.

O firmware decide quando mover o orbe, usar as ferramentas e montar os projetos. Toque em **Ver laboratório** para mudar as regras. Por exemplo, `when available construir/painel_solar/L -> tool construir/painel_solar/L` pede a montagem a leste quando essa opção está disponível.

O depósito comum continua disponível para a equipe. Reconectar a conta preserva o que resta no armário. Expedições anteriores mantêm a posição e a carga, sem repetir o pouso.

**Exportar contexto** gera um arquivo local para revisão ou uso com uma ferramenta externa escolhida por você. O jogador não precisa fornecer chaves. Revise o programa antes de compartilhar o arquivo.

Após três composições com análise avançada, o piloto de fábrica retorna ao abrigo e aguarda instruções. Quando aparecer **3 de 3 análises**, toque em **Nova missão → Transmitir programa**. O orbe recebe o firmware de reconhecimento, busca percorrer 20 m e retorna sozinho. Para usar outras regras, envie um [programa de saída](docs/sdk.md#segunda-saída-e-subsolo). Se o chassi perder integridade, o piloto procura uma peça na carga ou no estoque físico do módulo. A base traz duas peças de reposição para a sala.

### Mapa e prospecção

Toque em **Mapa**, acima do zoom. O círculo verde marca o orbe, a casa marca a base e a linha tracejada mostra até 3.000 pontos do trajeto. Losangos vazios indicam sinais em estudo. Os preenchidos indicam composições confirmadas. As áreas escuras ainda não têm observações do seu orbe. Toque em **Câmera** ou no terreno para voltar ao orbe.

Na barra inferior, escolha **Visão geral**, **Fraturas**, **Temperatura**, **Hidratação** ou **Potencial mineral**. Cada ponto colorido marca uma leitura da superfície. A escala térmica acompanha os valores medidos em °C. As outras escalas vão de 0 a 100. O potencial indica onde investigar. Só uma análise confirma a composição.

O mapa conserva a última medição de cada célula. Em missões antigas, ele aproveita os perfis e laudos disponíveis. A temperatura aparece onde o orbe já registrou o valor em graus.

Use **Programar → Editar código → Exportar contexto** para comparar as leituras do solo com as composições confirmadas. Por exemplo, se suspeitar que uma rocha aparece perto de fraturas úmidas, compare os índices de fratura e hidratação nos pontos medidos. Programe uma rota em outra área para testar a hipótese. O [exemplo do SDK](docs/sdk.md#prospecção-por-gradiente) segue o gradiente local. O [ensaio de prospecção](docs/prospeccao.md) compara três estratégias.

A geologia 2 vale para regiões novas de Nival. O pouso e as regiões que já existiam na partida conservam a geologia anterior. Uma rocha pode continuar visível depois da coleta. A porção retirada continua esgotada para todos.

### Entender o rádio

A estação exibe a primeira imagem assim que ela chega. O navegador reserva 550 ms para suavizar o movimento. Com sinal, o motor valida o firmware, processa a fila a cada passo da simulação e confirma a ativação. Se uma tempestade cortar o sinal, a estação conserva a última imagem e o piloto continua a bordo. Abra o indicador do rádio para ver a idade da imagem e as transmissões pendentes.

## Jogar no iPhone ou no navegador

Abra [Nival](https://orbe-vivo.rnahumaf.workers.dev/) no Safari ou em outro navegador. Em **Criar conta**, escolha um nome de explorador e uma senha de 15 a 128 caracteres. Toque em **Criar conta e entrar**. Para voltar em outro aparelho, use a aba **Entrar** com o mesmo nome e senha. Guarde a senha no gerenciador do aparelho.

**Já tinha conta?** Abra Nival no navegador em que ainda está conectado. A estação mostra o nome da conta e oferece **Definir minha senha**. Se estiver desconectado, escolha **Já tenho um link pessoal** e cole o link completo. Sem sessão nem link, peça uma recuperação ao administrador. Criar outra conta inicia outra expedição. A [missão original](https://orbe-vivo.rnahumaf.workers.dev/?mundo=original) continua disponível para as contas anteriores.

No mundo compartilhado, o **JEV 1.16** ajuda o piloto de fábrica assim que o orbe sai do módulo. Toque no indicador superior para abrir **Objetivo do orbe** e escrever uma prioridade de até 240 caracteres, como “Investigue fraturas úmidas a leste e volte se houver risco”. Com o JEV ativo, toque em **Enviar objetivo**. Apague o texto e confirme para voltar à prospecção padrão.

Se o indicador mostrar **Piloto local** após o reconhecimento ou com um firmware próprio, abra o mesmo painel. **Ativar JEV e enviar** devolve a condução ao piloto de fábrica e aplica o objetivo em uma única transmissão. O programa anterior fica disponível em **Programar → Transmissão**. **Só guardar** grava o texto e mantém o programa atual no controle.

Na tela da missão, acompanhe a ação ou o motivo da espera. O recibo **recebido** no rádio confirma a entrega. Após três análises, o envio ao piloto de fábrica inicia outra saída. O percurso começa fora do contêiner. O orbe inicia o retorno ao atingir 40 m ou 150 s, ou antes por decisão do piloto.

O Worker envia ao JEV, via OpenRouter, o objetivo e observações do orbe, incluindo uma imagem da memória local. Evite informações pessoais. O programa que você instalar tem prioridade e desativa as consultas. Sem conexão, serviço ou cota, o piloto local continua a missão. A fase tem [limites diários de uso](docs/cloudflare.md#limites-de-gasto).

Todos em Nival compartilham o terreno, o relógio, os objetos e os recursos. Abra **Menu da estação → Equipe** para ver os orbes ativos. Cada jogador programa seu próprio orbe, com memória, inventário e programa individuais. Ao entrar em outro aparelho, a sessão passa para ele. Sair encerra a sessão nesse navegador.

Há espaço para 12 orbes ativos ao mesmo tempo. O piloto continua trabalhando após a desconexão até que outra expedição precise da vaga. Nesse caso, o orbe desconectado há mais tempo entra em espera e retoma seu estado na volta. Se todos estiverem conectados, a estação tenta de novo automaticamente.

## Testar o planeta compartilhado no Worker local

Com Node.js e npm, execute no diretório do projeto

```powershell
npm ci
npm run init:cloud
npm run dev:cloud
```

Abra [Nival local](http://127.0.0.1:8787/) em perfis de navegador diferentes. Crie uma conta em cada perfil. Duas abas do mesmo perfil compartilham a sessão.

Toque no menu do canto inferior esquerdo para abrir **Missão**, **Descobertas**, **Carga**, **Programar**, **A bordo** ou o **Observatório**. O botão no canto inferior direito alterna entre **Padrão**, **Próximo** e **Distante**. O orbe ganha detalhes no enquadramento próximo. De longe, rochas, equipamentos e orbes aparecem como silhuetas. O mapa e as medições continuam limitados ao que os sensores observaram.

Toque no **olho** acima do menu para ver a paisagem a partir do orbe. O visor acompanha o chassi em oito direções e mostra o rumo em graus. Toque outra vez para voltar à câmera externa. As três distâncias e o mapa funcionam nas duas vistas.

Em celulares compatíveis, toque no ícone de celular acima do menu e permita o acesso ao movimento. Segure o aparelho na posição inicial. Na superfície, vire para os lados para mudar de direção ou incline para ver mais céu ou solo. Na câmera externa, o orbe permanece no centro. No visor, o movimento do aparelho muda a direção do olhar. Toque no mesmo ícone para voltar à câmera fixa. As leituras de orientação ficam no aparelho.

O endereço 127.0.0.1 só atende o computador local. Veja [publicação, limites e custos da sala](docs/cloudflare.md). Os mundos do Worker e as missões do servidor Windows usam bancos independentes.

## Abrir no Windows

Use [Node.js 22.16 ou posterior](https://nodejs.org/). O servidor usa os módulos do próprio Node.js.

- Para jogar no navegador, execute `npm start` e abra [127.0.0.1:48576](http://127.0.0.1:48576/).
- Para usar a versão instalada, abra **Orbe Vivo** no menu Iniciar. A janela requer o .NET Desktop Runtime 8 e o Microsoft Edge WebView2. As duas formas de acesso compartilham a porta e o banco. Use uma de cada vez.

Clique em **Iniciar missão**. O orbe sai do módulo com o firmware de fábrica. A aderência, a inclinação e a carga influenciam o trajeto. Abra **A bordo** para consultar a última imagem e **Rádio** para conferir a idade da imagem e os recibos.

Ao recuperar uma missão salva com o freio manual acionado, o jogo retoma o firmware que já estava instalado. A atualização conserva o inventário, os programas e o histórico. O rádio recusa ordens manuais pendentes e mantém as transmissões de firmware.

## Explorar o Lago Espelhado em 3D

**[Jogar online com minha conta de Nival](https://orbe-vivo.rnahumaf.workers.dev/?mundo=nival3d)**. Entre com o nome e a senha da estação. O lago é uma expedição individual. A conta conserva as escavações, os materiais, os objetos e as construções entre aparelhos. A missão compartilhada continua no endereço principal. As duas partidas têm progressos independentes.

Você acompanha a vida do Orbe. Ele decide quando sair, o que explorar e quando voltar. Uma mensagem pode mudar seus planos se ele quiser. O Orbe cresce, envelhece e troca as rodas gastas na cápsula. Os dias de vida avançam com a partida aberta e visível.

**Créditos de IA online.** Toque no saldo no alto da tela para conferir o valor exato e adicionar R$ 10, R$ 20 ou R$ 50 pelo Mercado Pago quando a recarga estiver habilitada. Toda conta com saldo suficiente pode usar IA. Ao abrir o lago, o Orbe inicia decisões pagas automaticamente. A conversão é de R$ 7 por US$ 1. Cada consulta reserva R$ 0,035 e libera a diferença quando chega o recibo. Sem recibo, a reserva fica pendente. Não há teto diário por conta no lago online. Todos os mundos usam a mesma carteira.

Na raiz do projeto, instale as dependências com `npm install` e execute `node nival3d/serve.mjs`. Abra o [Lago Espelhado](http://127.0.0.1:48577/) em um navegador com WebGL 2 e armazenamento local habilitado. O protótipo usa Three.js e funciona sem chave de IA. Feche o servidor com `Ctrl+C`.

**Mundos e checkpoints.** Toque em **☰ Nival**, no canto superior esquerdo. O orbe pausa e não inicia consultas enquanto o menu está aberto. Uma consulta já enviada pode terminar.

- **Salvar progresso** cria um checkpoint com o nome escolhido, a posição do orbe, o terreno, o inventário, as construções e as lembranças. Cada salvamento cria um ponto independente.
- **Carregar** retoma aquele ponto. O orbe observa o entorno de novo antes de agir. A lixeira exclui apenas o checkpoint escolhido, após confirmação.
- **Iniciar um novo mundo** começa outra história na mesma região, com o terreno intacto. Salve antes de trocar de mundo ou carregar um ponto antigo se quiser voltar à partida atual. As ações confirmadas são gravadas automaticamente na partida ativa, mas só os checkpoints sobrevivem à troca.

**IA com chave própria no servidor local.** Com `OPENROUTER_API_KEY` disponível no servidor, `node nival3d/serve.mjs --ia` habilita consultas pagas automáticas ao abrir o vale. O orçamento local é de US$ 0,10 por dia UTC, compartilhado entre mundos. O modelo recebe imagens do visor do jogo, leituras, lembranças e mensagens do rádio. Evite dados pessoais. O caderno e o terreno continuam no navegador. As lembranças do piloto ficam em `data/nival-orbe.sqlite`, compartilhadas pelos navegadores dessa instalação local.

**Exploração.** Os atalhos na base abrem painéis enquanto o orbe continua andando. Toque outra vez no atalho ou use **Esc** para fechar.

- **Diário** mostra o plano atual, os pensamentos e os lugares visitados. Os registros da visita ficam neste navegador, separados por conta e mundo. Um checkpoint guardado aqui também conserva a conversa e os vínculos daquela vida.
- **Mapa** mostra o trajeto do Orbe, a cápsula e os lugares onde ele deixou uma construção. Um dia de Nival dura 20 minutos reais.
- **Inventário** tem duas abas. Em **Matérias-primas** você vê o que o Orbe tem e para que serve. **Objetos** guarda as peças prontas para usar. Abra **Sobre o Orbe** para ver o vínculo, as rodas e as visitas.
- **Chat** permite reler mensagens anteriores e enviar recados de até 320 caracteres. Com IA, o Orbe recebe também lembranças e um trecho da conversa recente. Ele pode aceitar ou recusar até um pedido possível. O chat mostra o andamento dos compromissos aceitos. Evite enviar dados pessoais.

**Canais e túneis.** Experimente pedir no chat “Abra um canal entre o lago e o cânion e me avise quando a água chegar”. Se aceitar, o orbe procura um posto com apoio e rota seca de volta à cápsula. No mapa, a água aparece em azul e a seta indica para onde ela corre. O pedido de ligação só é concluído quando a água chega ao cânion. O fluxo diminui à medida que os níveis se aproximam.

Você também pode propor uma vala ou um túnel em outra direção. Cada trecho pode ter até 6,5 m. A região comporta até 256 cortes livres por mundo. Os cortes ficam no terreno e o jogo considera o tempo decorrido ao reabrir a partida. Para voltar à paisagem anterior, salve um checkpoint antes da obra.

O orbe pode escolher até quatro destinos por viagem. Se chegar uma mensagem pelo rádio, ele termina a ação em andamento antes de decidir se quer mudar de rumo. Ao passar por uma área nova, ele pode recolher material sem interromper o passeio. A chance é maior perto dos veios minerais. Voltar pelo mesmo chão não rende outra coleta. Escavar pode revelar uma camada nova.

O Orbe reconhece minerais pelo visor. Para descobrir o que tem consigo e o que pode construir, ele abre o próprio inventário. A pinça serve para fazer peças e instalá-las no vale. Dois tijolos e uma porção de barro viram uma mureta. Experimente perguntar “O que você gostaria de fazer com o que encontrou?”

Se houver uma interrupção, toque em **Reconectar**. O jogo também tenta uma vez por conta própria em falhas de rede ou da IA. Ocultar a aba, abrir a carteira ou abrir o menu de mundos suspende novas consultas. Se o saldo acabar, você pode recarregar ou **Continuar sem IA**.

**Campanha sem IA.** O Orbe passeia até a margem, observa o lago, volta para descansar e faz suas próprias expedições. Também faz peças e deixa lembranças pelo caminho. O chat registra seus recados. As respostas locais reagem à sua presença, à visita e ao que ele está fazendo. A interpretação de texto livre depende da IA.

Na versão local, o progresso fica no IndexedDB do mesmo navegador e perfil, separado do modo Vida. Limpar os dados locais remove essa partida. A versão online começa com uma partida própria e precisa de conexão para confirmar cada ação. Se abrir a mesma expedição em duas abas, recarregue a aba desatualizada para retomar o último registro da conta.

- **C** ou um clique no nome do local alterna o visor e a câmera externa. Em espaços apertados, o visor pode entrar automaticamente. Arraste para girar, use a roda do mouse para aproximar ou afastar e dê dois cliques para restaurar o ângulo. Esses ajustes não mudam o que a câmera do orbe detecta.
- **S** liga ou desliga o som. **F** alterna a tela cheia.
- **P** mostra o [painel de desempenho](http://127.0.0.1:48577/?medir=1). Ele informa a resolução interna, a GPU, os intervalos entre desenhos, o tempo de JavaScript e, quando disponível, uma amostra do tempo da GPU. O p95 indica o valor que abrange 95% das medições. A janela cobre até 600 intervalos e reinicia quando a resolução, a visibilidade ou o repouso muda.

A cena busca 60 quadros por segundo e ajusta a resolução à carga. Com o orbe parado e sem interação por 20 segundos, o limite passa a 30. Mova o mouse ou use os controles para retomar. Uma aba oculta suspende o percurso e o som.

## Experimentar a encosta

Com a porta livre, execute `node server.js --demonstracao` e abra o [aplicativo local](http://127.0.0.1:48576/). Essa missão usa uma amostra fixa em memória. Fechar o servidor descarta o ensaio e mantém intactas as missões do disco.

1. Inicie a missão de demonstração. O orbe começa parado. Toque em **Padrão** para aproximar a cena.
2. Em **Programar → Editar código**, escreva `orbe 1` na primeira linha e `else -> explore 0` na segunda. Valide e transmita o programa.
3. Confira a versão em **A bordo** e o deslocamento no **Observatório**. O rumo 0 do SDK aponta para leste.
4. A primeira frente de areia chega pouco depois das 8h02. Acompanhe o aviso e a busca por abrigo no diário do **Observatório**. A segurança depende da potência disponível e do caminho até a porta.

Com `node server.js --estacao`, a instalação de ensaio oferece um eixo, uma plataforma vertical e uma guia horizontal interligados. Consulte as leituras e o gráfico de deslocamento no **Observatório**.

## Explorar em equipe no servidor Windows

O anfitrião abre **Equipe** e gera um convite individual. O link vale cinco minutos e permite uma entrada. Cada aba convidada guarda a credencial da missão na sessão. Recarregar a aba mantém o orbe. Fechá-la pode perder o acesso. A equipe comporta oito orbes, incluindo o anfitrião. O painel mostra a distância de cada membro e os sinais raros transmitidos por rádio.

Por padrão o acesso fica neste computador. Para receber outros computadores em uma rede privada de confiança, informe o IPv4 da interface do anfitrião antes de iniciar o servidor. Substitua o endereço de exemplo pelo seu.

```powershell
$env:ORBE_LAN = '192.168.1.20'
npm start
```

O anfitrião abre o endereço local. Os convidados usam os links do painel. O modo em rede usa HTTP sem criptografia. Evite redes públicas, encaminhamento de portas e chaves de serviço nesse modo.

## Observar e construir

- Toque no cristal para abrir a investigação, no contêiner para consultar a base e no orbe para ver a tarefa atual. Os painéis abrem sob demanda. O indicador no alto à direita mostra a idade da imagem e abre o histórico do rádio.
- As fichas são de consulta. Use **Programar** para definir como o orbe age. O motor confere alcance, material e energia a cada decisão.
- O sensor distingue até dez objetos por leitura e estima a composição do restante. A regra `when available examinar -> tool examinar` permite ler outros sinais da área. Para escavar e recolher a sonda, veja o [programa de exploração subterrânea](docs/sdk.md#segunda-saída-e-subsolo).
- No **Observatório**, clique em **Mala** ou **Pinças** para consultar a carga. Peso, inclinação, vento, atrito e apoio alteram o resultado das operações. Um objeto pode tombar quando outro orbe retira a base.
- O orbe monta o controlador com circuito e fio. O minirrobô usa o controlador, uma chapa, uma peça de reposição e uma bateria. O [programa de lançamento](docs/sdk.md#minirrobô) define rumo, distância, intervalo e trajetória. As fotos e leituras aparecem no diário enquanto houver energia e alcance de rádio.
- O orbe principal depende da luz. A poeira reduz a potência e o alcance visual. A instrução `clean` limpa o painel e os sensores. Sem luz suficiente, o robô aguarda o sol. Os contêineres têm painel externo e depósito. Uma peça de reposição permite reparar o chassi.

## Cultivo nas missões originais

Cave terra livre, recolha água e obtenha substrato antes de preparar um canteiro. O condensador recolhe orvalho à noite e chuva durante tempestades. A estufa reduz a evaporação. Uma cápsula protege as raízes por três minutos após a extração. Plante em canteiro livre com pelo menos 24% de umidade.

Para proliferar, a matriz precisa amadurecer, completar o ciclo de crescimento, ter pelo menos 70% de vigor e encontrar outro canteiro livre a até 1,125 m, com pelo menos 30% de umidade. O diário registra o descendente quando o robô o avista.

## Pausar, retomar e exportar

As missões existentes mantêm o terreno e as regras da sua geração. O marcador de Nival só entra em mundos novos. Para experimentar a expedição sem encerrar o mundo atual, use o modo em memória descrito acima. O servidor preserva o histórico de conversas e despesas antigas. Os códigos do jogador ficam no estado da missão.

A missão continua mesmo com todas as abas fechadas enquanto o servidor estiver ativo. **Pausar** interrompe o mundo para todos. Use `Ctrl+C` para encerrar o servidor. A janela instalada encerra seu próprio servidor ao fechar. Uma missão recuperada reabre pausada. **Histórico → Novo mundo** encerra a missão após confirmação.

O banco `orbe.sqlite` e os relatórios finais `run-*.json` ficam em `%LOCALAPPDATA%\OrbeVivo`. **Exportar JSON** fica disponível depois do encerramento da missão. Conversas, leituras e imagens ficam em texto aberto. Para conferir a sequência e os hashes de um relatório original, execute

```powershell
node .\src\audit.js "$env:LOCALAPPDATA\OrbeVivo\run-000001.json"
```

Missões da versão 2 conservam o mapa, os recursos, o inventário e o histórico. A migração troca o sistema de energia, atualiza o piloto e materializa as camadas restantes das pilhas. Para registros anteriores sem versão de superfície, o evento `transicao_mundo` guarda o estado antigo e a exploração recomeça com novo corpo e mapa. As lembranças, mensagens, contadores e despesas permanecem.

## Desenvolvimento

`npm test` executa os testes com dados temporários. Use também o ensaio local de duas sessões com `npm run test:cloud` e as [simulações de disputa](docs/equilibrio.md). O Node.js pode exibir um aviso experimental sobre `node:sqlite`.

Com o SDK do .NET 8 ou superior e o Inno Setup 6, gere o instalador por usuário para Windows x64 com o comando abaixo.

```powershell
.\windows\build.ps1 -Build "$env:TEMP\OrbeVivo-build"
```

O resultado é `Instalar-OrbeVivo.exe` nessa pasta. A desinstalação preserva os dados das missões.

Consulte [simulação e memória](docs/concepcao.md), [validação de campo](docs/validacao.md) e [lista de correções](docs/correcoes.md).

Os sons de campo estão em `public/expedicao.mp3`. As gravações de motores, superfícies, pinças, impactos, vento e rádio foram geradas com Sound e preparadas para reprodução local. O jogo sintetiza os sinais de instrumentos com Web Audio.

## Licença

Código sob licença [MIT](LICENSE) © 2026 Rodrigo Nahum. Texturas [Brown Mud Rocks 01](https://polyhaven.com/a/brown_mud_rocks_01) e [Aerial Asphalt 01](https://polyhaven.com/a/aerial_asphalt_01), de Rob Tuytel, sob [CC0 no Poly Haven](https://polyhaven.com/license).

A superfície e as estruturas também usam os materiais [Sandy Gravel](https://polyhaven.com/a/sandy_gravel), de Charlotte Baglioni, e [Rusty Metal Sheet](https://polyhaven.com/a/rusty_metal_sheet), de Amal Kumar. A malha de cascalho deriva de [Rock 07](https://polyhaven.com/a/rock_07), de Jenelle van Heerden, com redução de vértices para instanciamento. Esses três assets têm [licença CC0](https://polyhaven.com/license).

O Lago Espelhado usa [Rock Face 03](https://polyhaven.com/a/rock_face_03), de Dario Barresi e Rico Cilliers, sob [CC0](https://polyhaven.com/license). A lua de Nival usa o mapa de cor do [CGI Moon Kit](https://science.nasa.gov/svs/cgi-moon-kit/), de Ernie Wright, NASA Scientific Visualization Studio, com dados LROC.
