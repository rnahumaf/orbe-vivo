# SDK do orbe · versão 1

O programa escolhe uma ação a cada decisão do piloto automático. O motor controla os atuadores e confere o alcance, a carga, a energia, as ferramentas e o estado do terreno. A busca de abrigo em uma emergência tem prioridade sobre o programa.

## Primeiro programa

Escreva um arquivo de texto UTF-8. Use o ponto como separador decimal. As palavras da linguagem distinguem maiúsculas de minúsculas.

```text
orbe 1
# Dê prioridade ao abrigo e ao painel solar.
when danger -> factory
when dust >= 0.2 -> clean
when solar < 2 -> wait
when samples > 0 and atBase and charge < 18 -> wait
when samples > 0 and atBase and available expedition/craft -> craft
when samples > 0 -> return
when tool -> factory
when available expedition/collect -> report signalDistance ; collect
when available expedition/measure -> measure
when signal and available expedition/approach -> approach
when signal -> factory
else -> explore 0
```

Esse prospector procura sinais a leste. Na primeira leitura, o densímetro sustenta uma hipótese. O espectrômetro precisa de outra leitura para confirmar a composição. O orbe leva a amostra à bancada, fabrica a microssonda e devolve a decisão à fábrica para investigar outras propriedades.

Para comparar o programa com a referência, execute na raiz do projeto com Node.js.

```powershell
node --input-type=module -e "import { EXAMPLES, trainFirmware } from './public/firmware.js'; console.table([trainFirmware(null), ...EXAMPLES.map(p => trainFirmware(p.source))])"
```

## Regras e memória

A primeira linha útil declara `orbe 1`. Cada linha seguinte contém uma regra. O orbe avalia as regras em ordem e executa a primeira que satisfaz todas as condições. Encerre com `else -> ação`. Use `#` para comentários até o fim da linha.

- Combine condições com `and`. Anteponha `not` para negar uma condição. Para obter alternativas, escreva regras sucessivas.
- Compare sensores numéricos e registradores com `==`, `!=`, `<`, `<=`, `>` ou `>=`. Os números literais admitem sinal negativo, até nove dígitos inteiros e três casas decimais.
- Antes da ação, separe instruções com `;`. `set r0 distance` grava um valor. `add r0 15` soma 15. `report r0` envia uma leitura numérica ao diário do próprio orbe, sujeita à disponibilidade do sinal. Se houver vários relatórios na regra, vale o último. Há um intervalo mínimo de 30 s simulados entre envios, inclusive entre instalações.
- Os oito registradores `r0` a `r7` começam em zero. Cada gravação arredonda para três casas e satura em ±1 bilhão. Eles pertencem a uma única expedição e persistem ao fechar a estação.
- `orbe 1 memory 2` declara o formato de memória 2. Use um número de 0 a 255. O padrão é 0. Instalações com o mesmo formato mantêm os registradores. Trocar o número os zera. A fábrica deixa os registradores em repouso. Voltar a uma versão recupera o código e mantém a memória atual quando compatível.

Um exemplo de busca em leque, com rumos relativos ao leste, é

```text
orbe 1 memory 7
when danger -> factory
when signal -> factory
when samples > 0 -> factory
when event == start -> set r0 -30 ; explore r0
when r0 >= 30 -> set r0 -30 ; explore r0
else -> add r0 15 ; explore r0
```

## Leituras e eventos

As leituras pertencem ao instante da decisão a bordo. A estação só as recebe quando o sinal chega. A memória de um afloramento pode estar desatualizada, inclusive quando outra expedição já retirou a amostra.

| Campo | Significado |
| --- | --- |
| `time`, `distance` | Segundos de missão e percurso acumulado em metros |
| `solar`, `charge` | Potência disponível em W e carga do capacitor de ferramentas em J |
| `integrity`, `dust` | Integridade em porcentagem e fração de poeira de 0 a 1 |
| `danger`, `atBase` | Alerta observado e presença na bancada externa |
| `baseBearing`, `baseDistance` | Rumo e distância em metros até a base |
| `signal`, `stage` | Alvo conhecido e estado `suspeita`, `hipótese` ou `confirmada` |
| `signalBearing`, `signalDistance` | Rumo e distância em metros até o alvo. Teste `signal` antes de usá-los |
| `samples`, `tool`, `durability` | Número de amostras, presença de microssonda funcional e leituras restantes |
| `density`, `hardness`, `conductivity` | Última rocha medida pelo orbe. Densidade em g/cm³, dureza Mohs e condutividade elétrica em S/m. As duas últimas exigem espectro confirmado |
| `advanced`, `thermal`, `strength` | A última rocha medida tem análise avançada, condutividade térmica em W/(m·K) e resistência em MPa |
| `temperature`, `pressure`, `moisture` | Temperatura em °C, pressão em hPa e umidade do solo em %. A temperatura e a pressão passam a ser as da ponta no subsolo |
| `underground`, `cable` | Sonda subterrânea inserida e extensão do cabo em metros |
| `available CÓDIGO` | O código aparece entre as primeiras 128 opções locais nesta decisão |

Os rumos são graus no plano tangente local. Leste vale 0°, sul 90°, oeste 180° e norte 270°. `explore` normaliza o valor para uma volta. A ausência de um sensor numérico resulta em zero.

Use `event == nome` para reagir a uma mudança desde a última decisão do programa. Quando várias mudanças coincidem, vale a primeira desta lista.

1. `start` na primeira decisão de uma instalação.
2. `danger` quando surge um alerta observado.
3. `signal` quando o orbe passa a ter um alvo.
4. `stage` quando o estado da investigação muda e há alvo.
5. `base` quando o orbe chega à bancada.
6. `tick` nos demais casos.

## Ações

| Instrução | Efeito solicitado |
| --- | --- |
| `explore 30`, `explore r0` | Percorrer um trecho no rumo indicado |
| `approach`, `return` | Aproximar-se do sinal conhecido ou voltar à base |
| `measure`, `collect` | Medir o afloramento ou retirar a porção confirmada |
| `craft`, `probe` | Fabricar a microssonda ou usá-la no alvo confirmado |
| `clean`, `wait` | Limpar o painel e os sensores ou aguardar |
| `tool CÓDIGO` | Solicitar uma operação disponível, como `tool construir/estufa/L` |
| `launch 0 24 6 linha` | Lançar o minirrobô com rumo, percurso, intervalo entre fotos e trajetória |
| `factory` | Delegar esta decisão ao piloto de fábrica |

Os códigos de expedição seguem o padrão `expedition/measure`, `expedition/approach`, `expedition/collect`, `expedition/return`, `expedition/craft` e `expedition/probe`. Para usar outras peças, confira os códigos de operação da leitura local. Por exemplo, `when available construir/estufa/L -> tool construir/estufa/L` pede uma estufa a leste somente quando a receita aparece nas opções. A disponibilidade da opção não garante o espaço físico para construir. O motor ainda verifica a ação ao executá-la.

## Minirrobô

O orbe monta o minirrobô durante a preparação no contêiner. Esta regra delega o preparo à fábrica e pede o lançamento na superfície quando há um minirrobô a bordo.

```text
orbe 1
when danger -> factory
when available lancar -> launch 0 24 6 linha
else -> factory
```

Use quatro parâmetros em `launch`. O rumo segue a convenção de `explore`, de 0 a 359 graus, com 0 a leste e 90 ao sul. O percurso vai de 3 a 60 metros e o intervalo entre fotos vai de 3 a 20 metros. Use números inteiros. O último parâmetro aceita `linha` ou `zigue`.

O motor seleciona o primeiro minirrobô da carga. Ele confere a bateria, a saída livre e o limite de quatro minirrobôs ativos por orbe. O lançamento consome a unidade da carga. A regra pode lançar outra unidade em uma decisão posterior. As pistas sintéticas do laboratório não incluem minirrobôs.

## Segunda saída e subsolo

O piloto de fábrica retorna ao módulo após a análise avançada de três composições diferentes. Com 45% ou menos de integridade ou oxidação a partir de 25, procura uma peça de reposição. Ele só tenta retirar a peça ao alcance da porta. Se o estoque acabar, tenta se abrigar. Uma regra própria pode escolher outra rota quando a emergência meteorológica terminar.

Em **Nova missão → Transmitir programa**, a estação envia um programa Orbe 1 que mede o percurso pelo odômetro. No primeiro envio ele ocupa uma versão. Repetir o reconhecimento com essa versão ativa reinicia o percurso sem criar outra versão. O orbe aguarda luz, tenta avançar a 20° por até 24 trechos e delega o retorno ao piloto quando atinge 20 m ou o limite de tentativas. A distância total inclui a volta. O clima e a integridade podem antecipar o retorno. Com sinal, a ativação ocorre assim que o motor processa o envio.

O exemplo a seguir sai do módulo, percorre pelo menos um trecho e busca uma superfície escavável. A escavação superficial segue a orientação do chassi. Ajuste `cavar/L` à direção disponível. Ao alcançar dois metros de cabo, o programa registra a pressão em r1 e permanece medindo. A cadência do relatório é limitada.

```text
orbe 1 memory 4
when danger -> factory
when available sair -> tool sair
when atBase and not underground -> explore 0
when cable >= 2 -> set r1 pressure ; report temperature ; wait
when available tunel/L -> tool tunel/L
when underground -> tool tunel/cima
when available tunel/baixo -> tool tunel/baixo
when available cavar/L -> tool cavar/L
else -> explore 0
```

Use `tunel/baixo` para abrir ou retomar o poço de 1,5 m. As opções `tunel/N`, `tunel/L`, `tunel/S` e `tunel/O` avançam 50 cm. Use `tunel/voltar` para recuar e `tunel/cima` para recolher a sonda. O cabo tem 12 m e o motor escolhe a célula contígua. A rocha pode impedir o avanço. Esses comandos operam a sonda de escavação. A microssonda de análise mineral usa `probe` e trabalha na superfície.

O laboratório simula a primeira prospecção na planície. Para testar galerias, peças e abrigos com a física completa sem alterar uma missão salva, use `node server.js --nival`.

## Transmissão, histórico e recuperação

A operação `firmware` do rádio aceita exatamente um campo em `args`.

| Pedido | Resultado ao chegar |
| --- | --- |
| `{"source":"orbe 1\nelse -> wait"}` | Instala uma versão numerada |
| `{"version":1}` | Reativa o código de uma versão ainda disponível no orbe |
| `{"factory":true}` | Seleciona a fábrica, identificada pela versão zero |

Na sala pública de Nival, o indicador superior também envia a operação `objective` com `{"text":"Investigue o gradiente a leste."}` em `args`. O máximo é 240 caracteres. O texto vazio restaura o objetivo de fábrica. A meta é privada e fica separada dos registradores. Somente o piloto de fábrica pode consultar o [JEV](cloudflare.md#decisões-de-exploração-no-nival-público). Instalar um programa suspende essas consultas, inclusive quando uma regra delega um passo à fábrica. O código não pode chamar o modelo nem ler as credenciais.

Com um programa ativo, a operação `objective` só com `text` guarda a meta e mantém a versão atual em execução. Para ativar o piloto de fábrica e enviar a meta em um único pacote, use **Ativar JEV e enviar**. O pedido contém, por exemplo, `{"text":"Explore o vale.","activateFrom":1}` em `args`, se o último quadro indicar a versão 1. A estação exige texto preenchido e o número da versão observada. Se a versão ativa mudar antes da entrega, o motor recusa o pacote sem alterar o firmware nem a meta. O jogador pode reativar a versão anterior pelo laboratório.

A estação verifica o formato e a linguagem antes de enfileirar. A cada passo de 50 ms, o motor verifica a fila. Com sinal e a simulação em dia, ele pode instalar o programa no próximo passo. O recibo aparece na imagem correspondente à ativação. Uma interrupção do sinal pode adiar a instalação e a confirmação. O firmware passa a decidir a próxima ação assim que o orbe estiver disponível. O programa respeita as operações físicas em andamento, como atravessar uma porta.

O orbe mantém as oito últimas versões enviadas e 64 entradas de histórico. Cada quadro de rádio informa o fonte ativo, a lista de versões sem seus fontes anteriores, as seis entradas mais recentes, o número acumulado de decisões do programa, as falhas e o último erro. Três falhas consecutivas ativam a fábrica. Uma ação aceita interrompe essa sequência. Um programa que só pede ações válidas, como esperar indefinidamente, exige intervenção do jogador.

## Treinamento e contexto

`public/firmware.js` fornece o compilador, o texto de referência `SDK`, os modelos `EXAMPLES`, a função `trainFirmware(source)` e o exportador `firmwareContext(view)`. `compileFirmware(source)` devolve regras internas ou lança um erro de validação. Transmita apenas o texto. Para treinar a referência de fábrica, passe `null`.

O treino usa três pistas sintéticas, cada uma com até 90 passos de 1 s. As pistas variam a posição do afloramento e a poeira inicial. A terceira tem tempestade. Cada rodada começa com registradores zerados e termina ao concluir a leitura avançada, perder o chassi ou atingir o limite. O percurso usa trechos retos, sem colisões, relevo, concorrentes ou atraso do rádio. A bancada simula uma amostra e uma microssonda de propriedades fixas. Além das ações de expedição, o treino reconhece o código de limpeza. A referência de fábrica é uma política simplificada das pistas.

Compare energia média em J, distância média em m, espera média em s, sobrevivência percentual e descobertas por kJ. As contagens de erros, descobertas e sondas fabricadas somam as três pistas. Cada pista reconhece a confirmação mineral e a leitura avançada uma vez. A prática não rende recursos, crédito científico ou posição na competição.

O pacote de contexto reúne objetivo, referência da linguagem, código ativo sem comentários, capacidades físicas, métricas, clima, leitura da sonda e medições geológicas. Ele inclui as coordenadas dos pontos observados pelo orbe. Revise o percurso e o próprio código antes de compartilhar o arquivo. O jogo não o envia a serviços externos.

## Limites da máquina de regras

A versão 1 interpreta apenas uma lista finita de comparações, atualizações numéricas e ações. Um interpretador específico permite calcular o pior caminho antes do envio. Não há laços, recursão, objetos do usuário, instruções de rede, relógio do sistema, arquivos, chamadas de código nativo ou execução de JavaScript do jogador. O servidor recompila o texto e só oferece sensores nomeados. O piloto valida as ações resultantes no motor.

Cada fonte aceita até 4.096 bytes UTF-8, 96 linhas, 48 regras e 192 instruções. Cada condição, atualização, relatório e ação conta uma instrução. O orçamento inclui até as regras que não serão escolhidas. Por decisão, a máquina percorre no máximo esse orçamento e emite uma única ação. O limite de tempo é lógico, por trabalho máximo. A velocidade do computador não altera a ação escolhida e não há prazo garantido em milissegundos.

Em Node.js 25.0.0 local, um ensaio usou 100 lotes de 100 decisões após um lote de aquecimento. Cada decisão recebeu um sinal em hipótese, potência de 12 W e a opção de medir. O tempo inclui o registro no histórico e exclui compilação inicial, aquisição de sensores, física e transporte. Os percentis abaixo descrevem a média por decisão de cada lote.

| Programa | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| Prospector | 2,60 µs | 4,02 µs | 5,08 µs |
| 191 somas em r0 e um movimento | 9,65 µs | 17,96 µs | 20,13 µs |

O custo do Worker e a fluidez da cena exigem medições próprias. Para verificar a linguagem, a separação entre orbes, o retorno à fábrica e a reprodução das pistas, execute `node --test test/firmware.test.js`.

## Prospecção por gradiente

O programa de prospecção guarda em `r0` o maior índice `grade` observado nos trechos com gradiente positivo. Quando encontra um valor maior, registra a posição em `r1` e `r2` e pede um relatório. Segue o rumo de maior aumento local enquanto houver gradiente. Ao detectar um sinal, tenta se aproximar e medir a composição. Quando há uma microssonda carregada, tenta uma análise avançada. A fábrica cuida da coleta e da construção inicial. Um índice alto por si só não confirma a presença de minério.

No iPhone, abra [o programa de prospecção](https://orbe-vivo.rnahumaf.workers.dev/prospeccao.txt) e salve o texto em Arquivos. No jogo, escolha **Menu → Programar → Editar código → Importar**. Você também pode colar o [código do exemplo](../public/prospeccao.txt) no editor. Confira o resultado em **Simular** antes de transmitir.

| Condição | Leituras disponíveis |
| --- | --- |
| `survey` | `x`, `y` e `depth` em metros no atlas, com até três casas decimais. `surveyAt` é o instante da leitura em segundos de simulação |
| `survey` | Índices de fratura (`fracture`), hidratação (`hydration`), calor (`heat`), anomalia (`anomaly`) e potencial mineral (`grade`), de 0 a 100 |
| `survey` | `gradient` em pontos de `grade` por metro e `gradientBearing` em graus a partir do leste. Quando o gradiente é zero, o rumo não orienta a busca |
| `measured` | `density` em g/cm³ da última rocha medida, mesmo que ainda esteja em hipótese |
| `confirmed` | `composition`, `lastX`, `lastY` e `lastDensity` da confirmação mais recente |
| `previousConfirmed` | `previousComposition`, `previousX`, `previousY` e `previousDensity` da penúltima confirmação |

As composições usam os códigos 1 para magnetita, 2 para calcopirita e 3 para pirita. As posições dos afloramentos estão em metros e as densidades em g/cm³. A ordem segue o instante do espectro, mesmo se a microssonda revisitar uma rocha. Por exemplo, `when previousConfirmed and composition != previousComposition -> report lastDensity ; factory` compara as duas confirmações.

O sensor `discoveries` conta os afloramentos confirmados na memória do orbe, que guarda até 32 sinais. Dois afloramentos do mesmo mineral contam duas vezes. Já a métrica `report.discoveries` considera os créditos por composição e método da expedição.

O instrumento registra uma leitura quando o centro da célula observada muda, na superfície ou na ponta da sonda. Cada célula mede 0,5 m de lado. Sem potência suficiente ou dentro do abrigo, o firmware conserva a última leitura. Consulte `surveyAt` para saber quando ela foi obtida.

Em **Exportar contexto**, `report.survey` traz a leitura mais recente, com o instante em `at`. `report.transect` reúne até 32 leituras em ordem cronológica. `report.signals` inclui até 32 sinais observados, com posição, horário da última observação (`observedAt`) e propriedades medidas até aquele estágio. Um sinal confirmado pode incluir a leitura geológica local em `survey`. O arquivo omite identificadores dos sinais, registradores, credenciais e dados de outras expedições.

As três pistas de treino simulam um índice que cresce para leste, independentemente do afloramento. Cada pista contém um único sinal, por isso `previousConfirmed` permanece falso.
