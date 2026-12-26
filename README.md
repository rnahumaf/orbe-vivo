# Orbe Vivo

O Orbe Vivo simula um planeta seco explorado por robôs solares. Cada jogador controla um orbe por rádio. O piloto local explora a superfície, reage a obstáculos e tenta se abrigar antes de chuvas e tempestades de areia. A exploração funciona sem chave de API.

## Jogar online

Na primeira visita, abra o link de convite no computador ou no Safari do iPhone, escolha um nome e use **Criar conta**. Copie o link pessoal e guarde-o em um gerenciador de senhas. Quem tiver esse link poderá controlar seu orbe. A sala comporta dois jogadores, cada um com seu próprio orbe.

Para voltar, abra [a estação de teste](https://orbe-vivo.rnahumaf.workers.dev/) no mesmo navegador. Em outro aparelho, abra o link pessoal e toque em **Abrir meu orbe**. Se perder o link, peça ao responsável pela estação um link de recuperação. Ao confirmar a recuperação, guarde o novo link pessoal. O anterior deixa de funcionar e o orbe mantém seu progresso.

Em **Superfície**, a área iluminada acompanha a visão do orbe. A região escurecida mostra a última observação recebida. Em **Memória**, arraste o mapa para consultar regiões antigas. Volte ao centro para acompanhar o orbe.

A primeira imagem leva cerca de 15 segundos. O recibo do orbe leva pelo menos 30 segundos a partir do envio. Se o sinal cair, mantenha a aba aberta para que a estação recupere os envios pendentes. O piloto continua no planeta.

## Testar o planeta compartilhado localmente

Com Node.js e npm, execute no diretório do projeto

```powershell
npm ci
npm run init:cloud
npm run dev:cloud
```

Abra [o convite local](http://127.0.0.1:8787/#convite=local) em dois perfis de navegador. Escolha um nome, clique em **Criar conta** e guarde o link pessoal de cada jogador. A sala comporta duas contas permanentes. Abrir a mesma conta em outra aba transfere o controle. Sair encerra a sessão e deixa o piloto no planeta.

No computador, abra **Comandos do orbe** no rádio lateral. Em telas estreitas, alterne **Rádio** e **Comandos** abaixo da cena. Arraste o terreno com um dedo e use dois para ampliar e girar. O **Observatório** compara as últimas leituras recebidas. O Worker funciona com o piloto de fábrica, sem chaves de IA. O rádio informa quando não há modelo para responder.

Os comandos e mensagens levam cerca de 15 s para alcançar o orbe. O retorno leva mais 15 s. A estação web mostra a primeira foto assim que chega e acumula cerca de 2 s de movimento para suavizar oscilações da rede. Em boas condições, espere cerca de 32 s entre o envio e a confirmação do orbe. A idade da imagem inclui essa reserva. Se o sinal cair, a estação para na última pose recebida e o piloto continua trabalhando.

O endereço 127.0.0.1 só atende o computador local. No iPhone, use o endereço HTTPS da estação online. Veja [publicação, limites e custos da sala](docs/cloudflare.md). O planeta do Worker e as missões do servidor Windows usam bancos independentes.

## Abrir no Windows

Use [Node.js 22.16 ou posterior](https://nodejs.org/). O servidor usa os módulos do próprio Node.js.

- Para jogar no navegador, execute `npm start` e abra [127.0.0.1:48576](http://127.0.0.1:48576/).
- Para usar a versão instalada, abra **Orbe Vivo** no menu Iniciar. A janela requer o .NET Desktop Runtime 8 e o Microsoft Edge WebView2. As duas formas de acesso compartilham a porta e o banco. Use uma de cada vez.

Clique em **Iniciar missão** para sair do pátio com o piloto ativo. **Frear** interrompe a navegação. Abra **Comandos do orbe**, ajuste as duas rodas na lateral e envie um **Pulso** de um segundo. Potências iguais fazem o orbe seguir em frente. Potências opostas de mesmo módulo fazem o chassi girar no lugar. **Automático** devolve o controle ao piloto.

## Experimentar a encosta

Com a porta livre, execute `node server.js --demonstracao` e abra o [aplicativo local](http://127.0.0.1:48576/). Essa missão usa uma amostra fixa em memória. Fechar o servidor descarta o ensaio e mantém intactas as missões do disco.

1. Inicie a missão. O orbe começa freado. Aumente o zoom duas vezes para observar a carga e as rodas.
2. Em **Pinças e carga**, segure o **Sensor de pressão** e engate a chapa **Dissipador** (0,64 kg). Cada seleção já envia um comando.
3. Com as duas rodas a 80%, envie um pulso. Observe o rastro da chapa entre os sulcos dos pneus. Desengate.
4. Empilhe o sensor sobre a **Biela**. As referências das peças aparecem no menu e na inspeção pelo ponteiro. Experimente o apoio central ou a borda.
5. A primeira frente de areia chega pouco depois das 8h02. O piloto tenta voltar ao abrigo antes da rajada, inclusive sob freio. A segurança depende da potência disponível e do caminho até a porta. Acompanhe o aviso, a mudança de rumo e a entrada em **Conversa**.

Com `node server.js --estacao`, a instalação de ensaio oferece um eixo, uma plataforma vertical e uma guia horizontal interligados. Use **Mover junta** em **Pinças e carga**. Observe a leitura de deslocamento e consulte o gráfico em **Observatório**.

## Explorar em equipe no servidor Windows

O anfitrião abre **Equipe** e gera um convite individual. O link vale cinco minutos e permite uma entrada. Cada aba convidada guarda a credencial da missão na sessão. Recarregar a aba mantém o orbe. Fechá-la pode perder o acesso. A equipe comporta oito orbes, incluindo o anfitrião. O painel mostra a distância de cada membro e os sinais raros transmitidos por rádio.

Por padrão o acesso fica neste computador. Para receber outros computadores em uma rede privada de confiança, informe o IPv4 da interface do anfitrião antes de iniciar o servidor. Substitua o endereço de exemplo pelo seu.

```powershell
$env:ORBE_LAN = '192.168.1.20'
npm start
```

O anfitrião abre o endereço local. Os convidados usam os links do painel. O modo em rede usa HTTP sem criptografia. Evite redes públicas, encaminhamento de portas e chaves de serviço nesse modo.

## Observar e construir

- Em **Superfície**, arraste para mover a câmera e use a roda para ampliar. Gire e incline com o botão direito, `Shift` + arrasto, `Q`/`E` ou `R`/`F`. Clique nos graus para restaurar a orientação e em **Localizar** para seguir o orbe.
- **Visor 1ª pessoa** usa a câmera da cabeça, com campo horizontal de 95°. **Memória** mostra observações anteriores. **Solo**, **Sinais** e **Térmica** mostram leituras. Em **Percurso**, consulte o horário e os eventos por local.
- O sensor distingue até dez objetos por leitura e estima a composição do restante. Use **Ler próximos sinais da área** ou examine de novo uma pilha. Vasculhar retira uma peça física por vez. Para abrir galerias, escave terra livre e insira a sonda no poço. Recolha a sonda antes de mover o chassi.
- No **Observatório**, clique em **Mala** ou **Pinças** para consultar a carga. Solte, arraste, una ou fixe peças próximas. Peso, inclinação, vento, atrito e apoio alteram o resultado. Um objeto pode tombar quando outro orbe retira a base.
- Monte um controlador com circuito e fio. Combine o controlador com chapa, peça de reposição e bateria recuperada para montar um minirrobô. Programe rumo, distância, intervalo e trajetória. As fotos e leituras chegam em **Conversa** enquanto houver energia e alcance de rádio.
- O orbe principal depende da luz. A poeira reduz potência e alcance visual. Limpe o painel e os sensores quando puder. Sem luz suficiente, o robô aguarda o sol. Os contêineres têm painel externo e depósito. Uma peça de reposição permite reparar o chassi.

## Recuperar a vegetação

Cave terra livre, recolha água e obtenha substrato antes de preparar um canteiro. O condensador recolhe orvalho à noite e chuva durante tempestades. A estufa reduz a evaporação. Uma cápsula protege as raízes por três minutos após a extração. Plante em canteiro livre com pelo menos 24% de umidade.

Para proliferar, a matriz precisa amadurecer, completar o ciclo de crescimento, ter pelo menos 70% de vigor e encontrar outro canteiro livre a até 1,125 m, com pelo menos 30% de umidade. O diário registra o descendente quando o robô o avista.

## Planejar, pausar e exportar

No servidor Windows, conecte uma chave do OpenRouter em **Orçamento** para conversar. Escolha **Conversa** para obter uma resposta, ou **Planejamento** para permitir propostas de ações e ajustes. Uma consulta pode gerar cobrança. A meta inicial de US$ 5 mensais é compartilhada. Veja [modelos, custos e privacidade](docs/provedores.md).

A missão continua mesmo com todas as abas fechadas enquanto o servidor estiver ativo. **Pausar** interrompe o mundo para todos. Use `Ctrl+C` para encerrar o servidor. A janela instalada encerra seu próprio servidor ao fechar. Uma missão recuperada reabre pausada. **Histórico → Novo mundo** encerra a missão após confirmação.

O banco `orbe.sqlite` e os relatórios finais `run-*.json` ficam em `%LOCALAPPDATA%\OrbeVivo`. **Exportar JSON** fica disponível depois do encerramento e do tempo de transmissão final. Conversas, leituras e imagens ficam em texto aberto. Para conferir a sequência e os hashes de um relatório original, execute

```powershell
node .\src\audit.js "$env:LOCALAPPDATA\OrbeVivo\run-000001.json"
```

Missões da versão 2 conservam o mapa, os recursos, o inventário e o histórico. A migração troca o sistema de energia, atualiza o piloto e materializa as camadas restantes das pilhas. Para registros anteriores sem versão de superfície, o evento `transicao_mundo` guarda o estado antigo e a exploração recomeça com novo corpo e mapa. As lembranças, mensagens, contadores e despesas permanecem.

## Desenvolvimento

`npm test` executa os testes com dados temporários e respostas fictícias. O Node.js pode exibir um aviso experimental sobre `node:sqlite`.

Com o SDK do .NET 8 ou superior e o Inno Setup 6, gere o instalador por usuário para Windows x64:

```powershell
.\windows\build.ps1 -Build "$env:TEMP\OrbeVivo-build"
```

O resultado é `Instalar-OrbeVivo.exe` nessa pasta. A desinstalação preserva os dados das missões.

Consulte [simulação e memória](docs/concepcao.md), [validação de campo](docs/validacao.md) e [lista de correções](docs/correcoes.md).

Os sons de campo estão em `public/expedicao.mp3`. As gravações de motores, superfícies, pinças, impactos, vento e rádio foram geradas com Sound e preparadas para reprodução local.

## Licença

Código sob licença [MIT](LICENSE) © 2026 Rodrigo Nahum. Texturas [Brown Mud Rocks 01](https://polyhaven.com/a/brown_mud_rocks_01) e [Aerial Asphalt 01](https://polyhaven.com/a/aerial_asphalt_01), de Rob Tuytel, sob [CC0 no Poly Haven](https://polyhaven.com/license).

A superfície e as estruturas também usam os materiais [Sandy Gravel](https://polyhaven.com/a/sandy_gravel), de Charlotte Baglioni, e [Rusty Metal Sheet](https://polyhaven.com/a/rusty_metal_sheet), de Amal Kumar. A malha de cascalho deriva de [Rock 07](https://polyhaven.com/a/rock_07), de Jenelle van Heerden, com redução de vértices para instanciamento. Esses três assets têm [licença CC0](https://polyhaven.com/license).
