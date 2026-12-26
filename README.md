# Orbe Vivo

## Nival · Primeira expedição

Bilionários financiam expedições concorrentes para instalar as primeiras colônias humanas. Da nave Aurora, você programa um orbe solar enviado antes da tripulação. A primeira disputa em Nival é científica. Quem consegue medir uma propriedade inédita e quanto de energia a expedição gasta para isso?

Nival é um exoplaneta fictício inspirado em TRAPPIST-1e, Encélado e Titã. A primeira expedição começa dentro de um contêiner numa planície mineral sob uma estrela avermelhada. A superfície, os depósitos e os instrumentos são uma simulação de jogo. A presença de vida continua em aberto.

### Começar sem alterar uma missão salva

Use [Node.js 22.16 ou posterior](https://nodejs.org/). Na pasta do projeto, execute `node server.js --nival` e abra [a estação local](http://127.0.0.1:48576/). Esse modo cria uma partida em memória. Encerre o servidor com `Ctrl+C` para descartá-la. Para jogar com persistência, use `npm start` com a mesma porta livre.

1. Clique em **Iniciar missão**. Toque no armário para ver as peças. O piloto de fábrica retira os componentes, monta um controlador, instala-o no minirrobô e atravessa a porta. Toque no orbe para acompanhar a missão.
2. Em **Investigar**, acompanhe a passagem de suspeita a hipótese pela densidade. O espectro confirma a composição. Você pode deixar o piloto trabalhar ou usar **Frear** e os comandos da ficha.
3. Depois da coleta, **Base** mostra a distância até a bancada. **Construir** transforma os 480 g de amostra em uma microssonda. A dureza determina a vida da ponta. A condutividade altera o consumo por leitura.
4. Volte à rocha com a ferramenta. Consulte a resistência, a condutividade térmica, os instrumentos e os primeiros registros em **Descobertas**. Cada porção pode ser retirada uma única vez na sala.
5. Em **Programar → Editar código**, carregue um exemplo e use **Validar** e **Simular**. Compare as barras da fábrica e do rascunho. Volte a **Editar código** e toque em **Transmitir**. Acompanhe a confirmação e as decisões em **Transmissão**. O [SDK Orbe 1](docs/sdk.md) explica a linguagem, os ensaios, os limites e a restauração.

Cada nova expedição começa com um armário próprio no contêiner. Ele guarda dois fios, duas placas de circuito, duas chapas, uma peça de reposição e uma bateria. O orbe conhece os projetos do controlador, do minirrobô, do painel solar e da peça de reposição. Depois de montar o minirrobô, sobra material para um painel solar.

Em **Menu → Construir**, abra **Inventário** para comparar a mala com o armário. Toque em uma peça para ver os detalhes e as ações disponíveis. Na superfície, você também pode programar e lançar o minirrobô por ali.

Em **Projetos**, toque no painel solar para conferir os componentes e montá-lo. Se o piloto mudar de direção enquanto a ordem viaja pelo rádio, o orbe pode recusá-la. Para manter o rumo, toque em **Frear primeiro** e espere a confirmação na própria receita.

O depósito comum continua disponível para a equipe. Reconectar a conta preserva o que resta no armário. Expedições anteriores mantêm a posição e a carga, sem repetir o pouso.

**Exportar contexto** gera um arquivo local para revisão ou uso com uma ferramenta externa escolhida por você. O jogo não pede uma chave de API nem chama serviços de IA. Revise o programa antes de compartilhar o arquivo.

Após três composições com análise avançada, o piloto de fábrica retorna ao abrigo e aguarda instruções. Para sair de novo, abra **Comandos do orbe → Ferramentas → Base** e toque em **Sair do contêiner** ou envie um [programa de saída](docs/sdk.md#segunda-saída-e-subsolo). Se o chassi perder integridade, o piloto procura uma peça na carga ou no estoque físico do módulo. A base traz duas peças de reposição para a sala.

### Entender o rádio

A estação fica a 4.500.000 km. O sinal leva cerca de 15 s por trecho. A imagem e os relatórios mostram o passado. O motor valida o código na estação, ativa a versão quando ela chega ao orbe e devolve o recibo pelo rádio. Tempestades podem interromper o enlace. O piloto continua a bordo. Abra o indicador do rádio para ver a idade da imagem e os comandos pendentes.

## Jogar no iPhone ou no navegador

Abra [Nival](https://orbe-vivo.rnahumaf.workers.dev/) no Safari ou em outro navegador. Em **Criar conta**, escolha um nome de explorador e uma senha de 15 a 128 caracteres. Toque em **Criar conta e entrar**. Para voltar em outro aparelho, use a aba **Entrar** com o mesmo nome e senha. Guarde a senha no gerenciador do aparelho.

**Já tinha conta?** Abra Nival no navegador em que ainda está conectado. A estação mostra o nome da conta e oferece **Definir minha senha**. Se estiver desconectado, escolha **Já tenho um link pessoal** e cole o link completo. Sem sessão nem link, peça uma recuperação ao administrador. Criar outra conta inicia outra expedição. A [missão original](https://orbe-vivo.rnahumaf.workers.dev/?mundo=original) continua disponível para as contas anteriores.

Todos em Nival compartilham o terreno, o relógio, os objetos e os recursos. Abra **Menu da estação → Equipe** para ver os orbes ativos. Cada jogador controla seu próprio orbe, com memória, inventário e programa individuais. A mesma conta em outro aparelho transfere o controle. Sair encerra a sessão nesse navegador.

Há espaço para 12 orbes ativos ao mesmo tempo. O piloto continua trabalhando após a desconexão até que outra expedição precise da vaga. Nesse caso, o orbe desconectado há mais tempo entra em espera e retoma seu estado na volta. Se todos estiverem conectados, a estação tenta de novo automaticamente.

## Testar o planeta compartilhado no Worker local

Com Node.js e npm, execute no diretório do projeto

```powershell
npm ci
npm run init:cloud
npm run dev:cloud
```

Abra [Nival local](http://127.0.0.1:8787/) em perfis de navegador diferentes. Crie uma conta em cada perfil. Duas abas do mesmo perfil compartilham a sessão.

Toque no menu do canto inferior esquerdo para abrir **Comandos**, **Construir**, **Programar** ou o **Observatório**. O botão no canto inferior direito alterna entre **Padrão**, **Próximo** e **Distante**. A câmera acompanha o orbe em perspectiva fixa.

Os comandos e programas levam cerca de 15 s para alcançar o orbe. O retorno leva mais 15 s. A estação web mostra a primeira foto assim que chega e acumula cerca de 2 s de movimento para suavizar oscilações da rede. Em boas condições, espere cerca de 32 s entre o envio e a confirmação do orbe. A idade da imagem inclui essa reserva. Se o sinal cair, a estação para na última pose recebida e o piloto continua trabalhando.

O endereço 127.0.0.1 só atende o computador local. Veja [publicação, limites e custos da sala](docs/cloudflare.md). Os mundos do Worker e as missões do servidor Windows usam bancos independentes.

## Abrir no Windows

Use [Node.js 22.16 ou posterior](https://nodejs.org/). O servidor usa os módulos do próprio Node.js.

- Para jogar no navegador, execute `npm start` e abra [127.0.0.1:48576](http://127.0.0.1:48576/).
- Para usar a versão instalada, abra **Orbe Vivo** no menu Iniciar. A janela requer o .NET Desktop Runtime 8 e o Microsoft Edge WebView2. As duas formas de acesso compartilham a porta e o banco. Use uma de cada vez.

Clique em **Iniciar missão** para sair do módulo com o piloto ativo. Em **Comandos do orbe → Pilotar**, escolha **Frente**, **Ré**, uma curva ou um giro no lugar. Toque em **Enviar pulso** para transmitir a manobra de um segundo. A aderência, a inclinação e a carga influenciam o trajeto. **Frear** interrompe a navegação e **Automático** devolve o controle ao piloto.

A bússola e a velocidade vêm da imagem recebida. Toque em **Rádio** para ver a idade da imagem, o tempo de ida e volta e os recibos. Em **Ferramentas**, toque em um grupo para ver as ações ao alcance. A escolha de uma ação envia a ordem, exceto no lançamento do minirrobô, que abre a programação do trajeto.

## Experimentar a encosta

Com a porta livre, execute `node server.js --demonstracao` e abra o [aplicativo local](http://127.0.0.1:48576/). Essa missão usa uma amostra fixa em memória. Fechar o servidor descarta o ensaio e mantém intactas as missões do disco.

1. Inicie a missão. O orbe começa freado. Toque uma vez em **Padrão** para aproximar a cena.
2. Em **Ferramentas → Pinças e carga**, segure o **Sensor de pressão** e engate a chapa **Dissipador** (0,64 kg). Cada seleção já envia um comando.
3. Em **Pilotar**, selecione **Frente** e toque em **Enviar pulso**. Confira o deslocamento no **Observatório**. Desengate.
4. Empilhe o sensor sobre a **Biela**. Consulte as referências das peças em **Pinças e carga**. Experimente o apoio central ou a borda.
5. A primeira frente de areia chega pouco depois das 8h02. O piloto tenta voltar ao abrigo antes da rajada, inclusive sob freio. A segurança depende da potência disponível e do caminho até a porta. Acompanhe o aviso, a mudança de rumo e a entrada no diário do **Observatório**.

Com `node server.js --estacao`, a instalação de ensaio oferece um eixo, uma plataforma vertical e uma guia horizontal interligados. Use **Mover junta** em **Ferramentas → Pinças e carga**. Observe a leitura de deslocamento e consulte o gráfico em **Observatório**.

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
- Para operar manualmente, toque em **Frear** e confira o recibo antes de agir. Um comando em trânsito ainda pode ser recusado se o piloto mudar de posição ou consumir o material. Veja a justificativa no rádio.
- O sensor distingue até dez objetos por leitura e estima a composição do restante. Use **Ler próximos sinais da área** ou examine de novo uma pilha. Vasculhar retira uma peça física por vez. Para abrir galerias, escave terra livre e insira a sonda no poço. Recolha a sonda antes de mover o chassi.
- No **Observatório**, clique em **Mala** ou **Pinças** para consultar a carga. Solte, arraste, una ou fixe peças próximas. Peso, inclinação, vento, atrito e apoio alteram o resultado. Um objeto pode tombar quando outro orbe retira a base.
- Monte um controlador com circuito e fio. Combine o controlador com chapa, peça de reposição e bateria recuperada para montar um minirrobô. Programe rumo, distância, intervalo e trajetória. As fotos e leituras aparecem no diário enquanto houver energia e alcance de rádio.
- O orbe principal depende da luz. A poeira reduz potência e alcance visual. Limpe o painel e os sensores quando puder. Sem luz suficiente, o robô aguarda o sol. Os contêineres têm painel externo e depósito. Uma peça de reposição permite reparar o chassi.

## Cultivo nas missões originais

Cave terra livre, recolha água e obtenha substrato antes de preparar um canteiro. O condensador recolhe orvalho à noite e chuva durante tempestades. A estufa reduz a evaporação. Uma cápsula protege as raízes por três minutos após a extração. Plante em canteiro livre com pelo menos 24% de umidade.

Para proliferar, a matriz precisa amadurecer, completar o ciclo de crescimento, ter pelo menos 70% de vigor e encontrar outro canteiro livre a até 1,125 m, com pelo menos 30% de umidade. O diário registra o descendente quando o robô o avista.

## Pausar, retomar e exportar

As missões existentes mantêm o terreno e as regras da sua geração. O marcador de Nival só entra em mundos novos. Para experimentar a expedição sem encerrar o mundo atual, use o modo em memória descrito acima. O servidor preserva o histórico de conversas e despesas antigas. Os códigos do jogador ficam no estado da missão.

A missão continua mesmo com todas as abas fechadas enquanto o servidor estiver ativo. **Pausar** interrompe o mundo para todos. Use `Ctrl+C` para encerrar o servidor. A janela instalada encerra seu próprio servidor ao fechar. Uma missão recuperada reabre pausada. **Histórico → Novo mundo** encerra a missão após confirmação.

O banco `orbe.sqlite` e os relatórios finais `run-*.json` ficam em `%LOCALAPPDATA%\OrbeVivo`. **Exportar JSON** fica disponível depois do encerramento e do tempo de transmissão final. Conversas, leituras e imagens ficam em texto aberto. Para conferir a sequência e os hashes de um relatório original, execute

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
