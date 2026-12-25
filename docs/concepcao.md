# Simulação e memória

O Orbe comanda um robô de esteiras. A civilização da estação Aurora acompanha a recuperação vegetal de uma superfície abandonada. A pessoa pode ajudar, sugerir objetivos e observar o resultado. O piloto decide o que fazer com os recursos encontrados.

## Superfície

O mundo usa 16 unidades por metro, células de solo de 8 × 8 unidades e regiões de 96 × 96. A prévia tem semente fixa. Cada missão recebe uma semente própria. O pátio inicial oferece abrigo, sucata e energia; as colônias vegetais ficam além da primeira leitura. A exploração abre regiões até o limite de 14 em cada direção.

`src/ruinas.js` posiciona os objetos. A semente e as coordenadas determinam os depósitos subterrâneos e o conteúdo de cada camada dos morros. As esteiras sobem sobre detritos e perdem velocidade. A escavação rebaixa o morro. Os achados e os excedentes da desmontagem precisam de espaço antes de qualquer consumo.

O clima alterna entre céu aberto, poeira, vento forte e tempestades de água ou areia. O solo perde água conforme a composição, a luz e o vento. A chuva repõe parte dessa água. As esteiras deixam trilhas que a areia apaga aos poucos. A evolução do solo, dos geradores e das plantas ocorre em intervalos de aproximadamente quatro segundos simulados e nas mudanças de clima.

## Manutenção e transporte

O chassi aquece com a insolação e o esforço. Areia, vento, corrosão, superaquecimento e trabalho reduzem a integridade. A água acumulada favorece a oxidação. O contêiner veda o robô e permite organizar a carga, desmontar objetos transportados e montar componentes portáteis.

| Local | Capacidade |
| --- | --- |
| Mala removível | 12 kg, 32 L e até 100 objetos |
| Pinças sem mala | 2,5 kg, 6 L e até 2 objetos |
| Contêiner | 40 kg e até 24 objetos |

Mais peso aumenta o consumo e reduz a velocidade. Cada gerador armazena até 60 pontos de carga. Pilhas parcialmente usadas conservam o restante. Na falta de bateria, o circuito de emergência pode usar uma pilha transportada ou uma fonte próxima com conexão desobstruída. Uma pilha enviada pela pessoa reinicia o robô desligado com 35% de bateria. A integridade esgotada encerra a missão.

## Cultivo

O capim-de-sal e a suculenta de roseta podem ser encontrados como brotos ou exemplares maduros. Uma matriz com vigor suficiente pode ceder um broto, perdendo parte do próprio vigor. A extração usa automaticamente uma cápsula disponível. O tempo de proteção continua correndo na mala desacoplada e no depósito.

O cultivo depende de luz e de umidade entre 21% e 90%. Em condições ideais, a muda amadurece após 90 segundos de crescimento acumulado. A matriz precisa acumular mais 150 para gerar um descendente. O baixo oxigênio reduz o ritmo fora da estufa. A estufa atua num raio de 1,375 m. A seca pode deixar exemplares silvestres dormentes e transformar os cultivados em resíduos aproveitáveis como substrato.

As regras de plantio e proliferação estão em `public/nature.js` e `src/cultivo.js`. O manual da interface e o do piloto compartilham as receitas e orientações de `public/receitas.js`.

## Percepção e movimento

O alcance visual é de 66 unidades, reduzido para 34 durante tempestades de areia. Obstáculos opacos interrompem a visão. O interior vedado isola as câmeras externas. A memória guarda cópias dos objetos vistos e da umidade observada; o conteúdo de depósitos distantes permanece oculto. O modelo recebe distâncias relativas, passagens, sinais, estado da carga e uma grade de piso e temperatura. A inspeção global da pessoa fica fora desse contexto.

O piloto pode explorar 4, 8 ou 12 metros numa decisão. O robô revê as passagens a cada metro. Uma colisão pode provocar um desvio; se estiver cercado, o robô espaça as tentativas. O movimento, o esforço e o tempo continuam sendo contabilizados. Mensagens, clima perigoso, sinais escolhidos e alertas de manutenção podem interromper uma ação.

Ao fim de um percurso, o Jev recebe o trajeto efetivo e as observações agrupadas por lugar, com horário e ordem de captura. Uma lembrança recuperada vem do registro sensorial original. A interface 3D usa as mesmas malhas no WebGL2 e na rasterização local. A imagem enviada ao piloto é calculada separadamente por `public/pixels.js`.

## Rádio e diário

Aurora pergunta pelas descobertas e pelo próximo plano. O primeiro contato ocorre na abertura. Novas chamadas ocorrem após cinco minutos da abertura ou da resposta, com lembretes a cada seis minutos se a estação continuar aguardando. `transmitir` pede ao modelo um relato a partir das percepções. A sugestão de Aurora depende da carga, do clima, da manutenção e do progresso conhecido.

O histórico separa mudanças físicas de observações. Por exemplo, `proliferacao` marca o nascimento e `descendente` registra o primeiro avistamento. Só o segundo atualiza o contador da missão. Em uma execução controlada com semente `14033` e decisões fictícias, o Orbe transplantou capim-de-sal às 08:03:05, observou a maturação às 08:04:36 e encontrou o primeiro descendente às 08:07:08. A escolha de outros trajetos ou ações muda esse resultado.

O estado usa `versaoMundo: 2`. Uma missão antiga aberta pelo servidor tem o estado anterior registrado uma vez em `transicao_mundo`. A nova superfície começa com um robô íntegro e preserva o histórico, o tempo, as lembranças, as mensagens e os contadores de distância e decisões. Os arquivos encerrados mantêm o formato `orbe-vivo/1`. A [auditoria](../README.md#pausa-e-histórico) detecta cortes e alterações acidentais; o encadeamento de hashes não autentica a autoria.
