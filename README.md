# Orbe Vivo

Orbe é um bichinho virtual que pilota um robô de exploração. Entre silos rompidos e morros de detritos, ele procura os últimos sinais de vida vegetal. O desafio é recuperar água e componentes, manter o robô funcionando e cultivar uma segunda geração de plantas.

## Primeira missão no Windows

Use [Node.js 22.16 ou posterior](https://nodejs.org/) e uma [chave do OpenRouter](https://openrouter.ai/settings/keys) com acesso aos modelos. O servidor usa os módulos do próprio Node.js.

- **Aplicativo instalado:** abra **Orbe Vivo** pelo menu Iniciar. A janela requer o .NET Desktop Runtime 8 e o Microsoft Edge WebView2.
- **Navegador:** com o aplicativo fechado, execute `npm start` no PowerShell e abra [127.0.0.1:48576](http://127.0.0.1:48576/). As duas formas de acesso compartilham a porta e o banco de dados.

1. Explore a prévia gratuita. A superfície começa às 8h, com 4,2% de oxigênio e solo quase seco.
2. Em **Orçamento**, confira a meta inicial de US$ 5 por mês, escolha o modelo de linguagem e clique em **Conectar**. Se já configurou a chave no ambiente, deixe o campo em branco.
3. Clique em **Iniciar missão**. A partir daí, o app pode gerar cobranças reais. Sugira algo como “Você consegue preparar dois canteiros antes de retirar um broto?”. O Orbe decide como agir.

**Atualização de uma vida antiga:** ao abrir o servidor pela primeira vez nesta versão, o programa arquiva o estado anterior no evento `transicao_mundo`. O mapa, o corpo, os pertences e as tarefas recomeçam. O histórico, as lembranças, as mensagens, a numeração e os gastos permanecem. Antes de atualizar, você pode copiar `%LOCALAPPDATA%\OrbeVivo` com o app fechado.

## Do pátio à primeira muda

1. **Recuperar materiais.** Vasculhar um morro consome uma camada; cavar expõe terra. Sucata rende chapa e fio. Carcaças também fornecem circuito e peça de reposição. Clique em **Mala** ou **Pinças** para consultar a carga, as receitas e o manual.
2. **Garantir energia e abrigo.** Pilhas e geradores recarregam a bateria. O painel solar depende de luz e a turbina freia nas rajadas extremas. Contêineres protegem o robô de areia, chuva e vento e guardam objetos. Uma peça de reposição permite reparar o chassi e reduzir a oxidação.
3. **Preparar o cultivo.** Cada canteiro exige terra escavada, uma ampola de água e substrato. Um condensador pode recolher orvalho à noite e água nas tempestades. A estufa reduz a evaporação e protege os canteiros próximos.
4. **Transportar e plantar.** Uma cápsula na carga protege as raízes por três minutos após a extração. Sem proteção, o vigor cai rapidamente, sobretudo em movimento. Plante em canteiro livre com pelo menos 24% de umidade.
5. **Acompanhar a próxima geração.** Mantenha a matriz iluminada e hidratada. Para proliferar, ela precisa amadurecer, completar o ciclo de crescimento, ter pelo menos 70% de vigor e encontrar outro canteiro livre a até 1,125 m, com 30% de umidade ou mais. O diário registra o descendente quando o robô o avista.

## Mapa e diário

- **Superfície** mostra a área gerada para a pessoa. **Memória** mostra o último registro de cada lugar visto pelo Orbe. Passe o ponteiro sobre uma planta para acompanhar vigor, umidade e crescimento. **Depósito** permite inspecionar um contêiner.
- Arraste o mapa, use a roda para ampliar e o botão direito ou `Shift` + arrasto para girar e inclinar. `Q`/`E` giram, `R`/`F` inclinam. Clique nos graus para restaurar a orientação e em **Localizar** para voltar a seguir o robô.
- **Solo**, **Sinais** e **Térmica** mostram os sensores. **Percurso** agrupa observações por local e horário. A câmera da pessoa é independente das decisões do Orbe.
- **Conversa** reúne mensagens, descobertas e contatos com a estação orbital Aurora. **Decisões** exibe as escolhas do Jev. **Percepções** mostra as leituras atuais e as anotações do robô. Clique num registro para expandi-lo ou role para cima e use **Voltar ao vivo** para retomar o acompanhamento.
- **Mover robô**, **Adicionar** e **Enviar pilha** permitem intervir. Carinho e cócegas afetam a alegria. **Som** ativa o áudio ambiente.

## Pausa e histórico

Sem bateria, o robô desliga e aguarda energia de emergência. O tempo continua passando. Use **Reiniciar com pilha** para ajudar. Se a integridade chegar a zero, a missão termina.

Ao fechar a janela, o app pausa e salva a missão. No navegador, use **Pausar** antes de sair e `Ctrl+C` para encerrar o servidor. Sem consultas de estado por 15 segundos, o servidor pausa automaticamente. Uma chamada em andamento ainda pode gerar custo. A missão reabre pausada.

**Histórico → Novo mundo** encerra a missão após confirmação. **Exportar JSON** também funciona com uma missão ativa. O banco `orbe.sqlite` e os arquivos finais `run-*.json` ficam em `%LOCALAPPDATA%\OrbeVivo`. Esses registros contêm conversas e imagens sensoriais em texto aberto. Para verificar a sequência e os hashes do JSON original:

```powershell
node .\src\audit.js "$env:LOCALAPPDATA\OrbeVivo\run-000001.json"
```

## Desenvolvimento

`npm test` executa os testes com dados temporários e respostas fictícias. O Node.js pode exibir um aviso experimental sobre `node:sqlite`.

Com o SDK do .NET 8 ou superior e o Inno Setup 6, gere o instalador por usuário para Windows x64:

```powershell
.\windows\build.ps1 -Build "$env:TEMP\OrbeVivo-build"
```

O resultado é `Instalar-OrbeVivo.exe` nessa pasta. A desinstalação preserva os dados das missões.

Veja [Simulação e memória](docs/concepcao.md) e [Modelos, custos e privacidade](docs/provedores.md).

## Licença

Código sob licença [MIT](LICENSE) © 2026 Rodrigo Nahum. Texturas [Brown Mud Rocks 01](https://polyhaven.com/a/brown_mud_rocks_01) e [Aerial Asphalt 01](https://polyhaven.com/a/aerial_asphalt_01), de Rob Tuytel, sob [CC0 no Poly Haven](https://polyhaven.com/license).
