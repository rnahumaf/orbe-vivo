# Simulação e memória

O servidor é a autoridade para o tempo, o planeta, os corpos e a identidade das peças. O jogador transmite um programa ou define um objetivo no Nival compartilhado. O motor executa o firmware e valida as escolhas do piloto. O servidor confere o alcance, a ocupação das pinças, a energia e as restrições do piloto antes de atuar. Um comando não pode criar carga nem indicar coordenadas arbitrárias.

## Planeta e persistência

O atlas esférico usa seis faces de projeção equiangular. Cada metro equivale a 16 unidades, cada célula de solo tem lado de 0,5 m e cada região mede 6 m × 6 m. Em `public/planet.js`, um passo segue o arco de círculo máximo e transporta a orientação pela superfície. O raio é de aproximadamente 4.005 km. O servidor gera a janela de regiões ao redor de cada orbe e minirrobô. A prévia e a demonstração têm sementes fixas. A missão normal tem semente pública de relevo e chave privada aleatória.

O marcador de estado `exoplanet: 1` identifica Nival. Só novas partidas recebem esse marcador. A textura pública continua servindo à malha. A chave aleatória do servidor determina, em domínios separados, a posição e o teor dos afloramentos, as fraturas, a lente de água e a duração das frentes atmosféricas. A prévia usa outra chave. Os dois depósitos próximos ao módulo têm localização e composição variáveis. A posição dos demais vem das falhas geológicas e da litologia. Só o módulo de pouso fornece peças industriais. As montanhas ao longe formam o fundo da cena. A malha local governa apoio, visibilidade e deslocamento.

A cada meio segundo o sensor busca reflexos expostos em até 2,5 m. A uma distância de até 1,1 m, uma medida de densidade sustenta a hipótese e o espectro confirma a composição. A rocha continua disponível para medições após a retirada dos 480 g. Cada orbe mantém os 32 sinais mais recentes e a sala preserva os registros, as extrações e os resultados da [competição](equilibrio.md). O contato com a água subterrânea altera a umidade. Pressão e temperatura da galeria descrevem o ambiente, sem constituir prova de vida.

Na geração anterior, distritos geológicos e industriais afetam a densidade de ruínas e materiais. As probabilidades nominais de superfície são da ordem de uma ocorrência de água em 2.000 regiões, vegetação em 6.000 e platina em 32.000. As condições locais modificam essas chances. A demonstração e as missões originais usam essa geração.

Peças soltas podem se acumular. Só concentrações de pelo menos quatro itens elegíveis formam uma pilha. A representação compacta substitui esses objetos no desenho. O servidor conserva seus identificadores, características e quantidade. Cada escavação bem-sucedida retira o próximo membro físico. A leitura de sinais e a abertura da interface não consomem camadas. A sonda escava galerias a 1,5 m de profundidade em passos de 50 cm, com até 12 m de cabo. A superfície sustenta o robô e seu painel.

O clima, as plantas e o solo avançam a cada quatro segundos e nas mudanças de tempo. A chuva e a deposição variam conforme a posição na frente que se desloca. O excedente de água segue o maior desnível hidráulico local, com transferências simultâneas. O vento redistribui areia entre vértices. A umidade afeta a tração, a resistência, a evaporação e a oxidação. Uma região descarregada guarda um instantâneo dos acumuladores de clima. A recarga aplica o saldo de chuva, secagem, vento e soterramento. Regiões que ainda contêm cultivo, equipamento ativo ou estruturas com apoios continuam carregadas.

## Rodas, pinças e energia

O chassi de 7,8 kg tem cerca de 80 cm de altura e 50 cm de largura. Dois pares de rodas independentes, separados por 41,25 cm, permitem girar no eixo ou descrever curvas contínuas. O limite nominal é de 3 m/s. A velocidade atingida depende do torque, da luz, da carga, da inclinação, da umidade e do solo. Os quatro contatos dos pneus e as peças arrastadas deformam a malha. O mapa grava profundidades por ponto e também a terra deslocada nas bordas.

O painel de 36 W alimenta o orbe diretamente. Abaixo de 0,25 W ele suspende o trabalho até a volta da luz. A poeira reduz a potência e o alcance dos sensores. As baterias recuperadas alimentam dispositivos auxiliares. O minirrobô usa um conversor de 1,2 a 12 V. O programa define azimute, distância de 3 a 60 m, amostras a cada 3 a 20 m e trajetória em linha ou zigue-zague. O rádio transmite em um raio de 100 m. A câmera de bordo projeta as malhas com teste de profundidade em 192 × 120 pixels.

| Local | Capacidade |
| --- | --- |
| Mala removível | 12 kg, 32 L e até 100 objetos |
| Pinças sem mala | 2,5 kg, 6 L e até 2 objetos |
| Contêiner | 40 kg e até 24 objetos |

O engate suporta conjuntos de até 8 kg. O limite do braço é de 16 N·m. Juntas conectam peças próximas e âncoras fixam pontos no solo. As dimensões de apoio vêm da geometria da peça. O polígono dos contatos distribui o peso e os momentos entre bases coplanares. A umidade reduz o atrito e o limite do material. Uma peça em queda pode pousar sobre duas bases ou colidir com a lateral de outra peça. A retirada da base, o excesso de carga ou o tombamento liberam a peça sob gravidade e atrito.

## Cultivo nas missões originais

O capim-de-sal e a suculenta de roseta podem ser encontrados como brotos ou exemplares maduros. Uma matriz com vigor suficiente pode ceder um broto, perdendo parte do próprio vigor. A extração usa automaticamente uma cápsula disponível. O tempo de proteção continua correndo na mala desacoplada e no depósito.

O cultivo depende de luz e de umidade entre 21% e 90%. Em condições ideais, a muda amadurece após 90 segundos de crescimento acumulado. A matriz precisa acumular mais 150 para gerar um descendente. O baixo oxigênio reduz o ritmo fora da estufa. A estufa atua num raio de 1,375 m. A seca pode deixar exemplares silvestres dormentes e transformar os cultivados em resíduos aproveitáveis como substrato.

As regras de plantio e proliferação estão em `public/nature.js` e `src/cultivo.js`. O manual da interface e o do piloto compartilham as receitas e orientações de `public/receitas.js`.

## Piloto e observação

Cada orbe novo de Nival ocupa uma vaga física no contêiner. O motor guarda o armário de partida junto ao estado individual da expedição. Cada peça tem identificador próprio. A retirada exige presença no módulo e espaço na mala. O depósito do contêiner continua coletivo. O piloto usa as receitas normais para montar o controlador e o minirrobô. Na saída, ele espera a travessia de outros orbes e verifica o vão livre. A confirmação da passagem encerra a preparação.

O piloto de fábrica procura sinais em Nival, escolhe uma leitura possível, carrega uma amostra até a bancada e volta à rocha com a microssonda. O acumulador de 40 J inicia com 24 J e aceita até 5 W do excedente solar. Coleta e fabricação gastam 6 e 18 J. As propriedades da amostra determinam desgaste e consumo da microssonda. O piloto original continua procurando materiais e brotos nas missões anteriores. Um alerta interrompe a tarefa, solta o reboque e prioriza o abrigo conhecido mais próximo. O robô atravessa a porta com os próprios motores. Sem abrigo conhecido, ele tenta encontrar cobertura. Não há garantia de sucesso com pouca luz ou rota obstruída.

O sensor distingue até dez objetos. O restante produz uma estimativa de composição. Uma nova varredura muda a amostra e uma pilha admite até três níveis de precisão. O alcance normal é de 66 unidades e cai para 34 sob areia, antes da perda adicional pela sujeira. O relevo e as barreiras opacas interrompem a visão. Cada jogador tem sua própria memória e compartilha por rádio os sinais raros. O conteúdo de um contêiner só aparece ao alcance. O enquadramento da cena não altera as leituras do controlador. A [máquina de regras Orbe 1](sdk.md) só recebe leituras escalares e operações disponíveis. O servidor interpreta uma regra por decisão, limita instruções e mantém memória e histórico separados por orbe. O modo de emergência tem prioridade.

## Rádio e instalação de ensaio

O jogo usa enlace direto. Apenas a bancada de testes aceita uma distância explícita para ensaiar o tempo de propagação. O estado da câmera, o mapa, as leituras, o histórico e os efeitos sonoros partem da mesma sequência de observações. Quando há um apagão, o orbe pode continuar mudando. A estação mantém a última imagem e só confirma uma ação após a volta do recibo.

A linguagem de projetos define entre três e seis corpos em árvore. Cada nó tem um material de densidade conhecida, dimensões, eixo, razão de transmissão, mola e área exposta ao vento. O validador verifica campos, conectividade, geometria, massa e limites. Não há execução de scripts. A instalação de teste converte o trabalho sobre o eixo em deslocamento vertical e horizontal. A memória registra a variação medida pela pinça. O histórico industrial, a mola e a relação mecânica permanecem privados.

Os projetos da versão 2 incluem amortecimento e limites de curso nas guias. Nas regiões do mundo original, os depósitos e o relevo da bacia influenciam a ligação entre rotores, peneira e elevador. A oficina central e os projetos existentes preservam a versão 1. A fila de antecipação mantém até 48 projetos e descarta resultados tardios para setores já materializados.

## Atualização e histórico

O servidor acumula tempo real em passos de 50 ms. O navegador interpola poses confirmadas entre respostas. As versões de estado e de cena têm cursores por jogador. O servidor envia o solo próximo a cada corpo em uma janela de até sete por sete regiões, incluindo a margem da malha. Uma gota altera a célula correspondente. Se a chuva altera muitas células de uma região, o pacote agrupa as amostras de umidade dessa região. Se faltar um delta, o próximo pedido recupera uma base integral. A cena usa perspectiva em 2,5D. O movimento é contínuo e o desenho do orbe tem oito direções. A câmera dinâmica escolhe uma das oito vistas e uma das três alturas do horizonte a partir dos sensores do aparelho. O Canvas projeta objetos, sinais já recebidos e corpos sobre o solo. Os três enquadramentos alteram a escala visual. O visor projeta a paisagem a partir do chassi e conserva a mesma orientação discreta. A distância física e o tamanho projetado escolhem entre quatro níveis de detalhe, da silhueta ao desenho completo. A camada distante usa pedras inertes e a memória dos marcos conhecidos. A câmera e as áreas de toque seguem a mesma pose interpolada. A física do solo e os instrumentos de bordo continuam independentes da ilustração.

No servidor Node, uma gravação normal transfere o estado e o diário a um worker SQLite em uma transação. O gerenciador conserva regiões recém-descarregadas em memória até a confirmação. O início e o encerramento sincronizam a fila. Ao abrir uma missão, o servidor lê os endereços das regiões descarregadas. Assim, a geração de território inédito não consulta o banco. O worker lê as regiões já visitadas um setor antes da entrada na janela ativa, com cache de até 512 regiões. Se a região for necessária antes da resposta, a leitura de emergência ainda usa SQLite síncrono.

O diário separa o evento físico da observação. Por exemplo, `proliferacao` registra um nascimento, enquanto `descendente` registra seu primeiro avistamento e atualiza o contador. O estado atual usa `versaoMundo: 3`. Os relatórios encerrados preservam o formato `orbe-vivo/1`. A [auditoria](../README.md#pausar-retomar-e-exportar) detecta cortes e alterações acidentais. O encadeamento de hashes não autentica a autoria.

No [Worker](cloudflare.md), o Durable Object executa o mesmo núcleo. O SQLite do objeto assume o lugar da dupla de processos de persistência do Node. A sessão e o vínculo com a conta sobrevivem à troca do processo. Cada checkpoint conserva o último pacote recebido por jogador e a fila de transmissões pendentes.

## Limites do modelo atual

A encosta e o restante da superfície usam as mesmas equações. O cálculo dos apoios aproxima as faces por retângulos úteis da malha e aceita até 4 mm de diferença de altura. As colisões laterais impedem a passagem, sem calcular a rotação livre de cada fragmento. As juntas horizontais mantêm distâncias rígidas. Não há ainda um solucionador geral de contatos 3D, flambagem de vigas ou malha contínua de cavernas. A hidrologia usa umidade e escoamento em células. O clima geral segue um calendário compartilhado, com intensidade espacial. O cálculo remoto por acumuladores aproxima os efeitos de longos intervalos. A [validação de campo](validacao.md) delimita a cobertura observada.
