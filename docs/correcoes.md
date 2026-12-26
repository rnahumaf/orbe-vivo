# Lista de correções do Orbe Vivo

As marcações cobrem a implementação e as verificações descritas na [validação de campo](validacao.md). Os [limites da simulação](concepcao.md#limites-do-modelo-atual) e os itens em aberto orientam o próximo ciclo.

## Operação

- [x] Remover carinho, cócegas, alegria, presentes, envio de pilhas e transporte remoto.
- [x] Usar a lateral B para impulsos elétricos, frenagem, pinças e mensagens de planejamento.
- [x] Iniciar e retomar sem chave. Explorar, reagir e gerar terreno sem consultar modelos.
- [x] Permitir pequenos ajustes de fábrica pelo modelo e restauração do comportamento original.
- [x] Garantir que uma falha ou um limite de gastos não interrompa o piloto.

## Mecânica e energia

- [x] Aumentar a velocidade e comandar as rodas de forma independente, com giro no eixo e curvas contínuas.
- [x] Dimensionar o orbe articulado para cerca de 80 cm de altura por 50 cm de largura.
- [x] Dimensionar os contêineres e ajustar colisões, portas, depósitos e câmera à escala.
- [x] Fazer as pinças sustentarem a peça real e aplicar massa, gravidade, atrito e colisões.
- [x] Alimentar o orbe apenas com painel solar superior. Suspender o movimento no escuro e retomá-lo com luz.
- [x] Variar formato, tensão e capacidade das baterias recuperadas, usadas apenas em equipamentos auxiliares.

## Planeta e equipe

- [x] Gerar uma esfera de escala planetária por regiões, com achados imprevisíveis e persistentes.
- [x] Retirar água e vida garantidas. Tornar metais nobres ainda mais raros.
- [x] Permitir vários jogadores na mesma missão, cada um com controle exclusivo de seu orbe.
- [x] Compartilhar descobertas, depósitos e recursos finitos sem duplicar objetos.
- [x] Variar função, silhueta, acabamento, tamanho e massa das peças, com poucas repetições locais.

## Tempo e abrigo

- [x] Antecipar chuva e tempestades de areia pelos sensores de pressão, vento, umidade e poeira.
- [x] Interromper o trabalho e buscar cobertura ao primeiro alerta crítico. Sair só depois que o risco passar.
- [x] Cobrir objetos, sensores e painéis com areia. Reduzir o alcance e a potência solar e permitir limpeza.

## Robôs auxiliares

- [x] Recuperar fiação, baterias e restos eletrônicos. Montar circuitos compatíveis.
- [x] Construir e programar pequenos exploradores determinísticos.
- [x] Receber por rádio leituras e imagens locais para orientar o piloto e o jogador.

## Sensores e escavação

- [x] Limitar a dez os alvos detalhados por leitura e resumir o restante por composição provável.
- [x] Permitir novas leituras por área e guardar o que cada orbe descobriu.
- [x] Ocultar o conteúdo das pilhas na cena, nas câmeras, nas opções e no contexto de planejamento.
- [x] Substituir pilhas geradas diretamente por agrupamentos de peças próximas. Variar o tamanho com a densidade e renderizar uma única malha.
- [x] Vasculhar camadas finitas com retorno incerto e compartilhar os achados físicos entre jogadores.
- [x] Abrir entradas e escavar túneis conectados, com a sonda a cabo, respeitando energia, alcance e espaço.

## Relevo e construção livre

- [x] Integrar relevo contínuo à superfície, ao movimento, aos sensores e à posição de cada objeto.
- [x] Gravar as marcas de cada roda, inclusive nas curvas e no giro no eixo. Preservá-las entre sessões.
- [x] Acoplar e arrastar peças com resistência por massa, limites de tração e colisões.
- [x] Deformar o terreno conforme o contato de cada objeto e permitir construir estruturas sem receita.

## Câmeras

- [x] Oferecer um visor fotográfico opcional em primeira pessoa com campo horizontal de 95°, alinhado à cabeça retangular.
- [x] Usar luz quente em tempo limpo e perspectiva acentuada nas duas câmeras e atenuar o detalhe pela distância, poeira, chuva e areia.

## Ciclo da encosta

- [x] Validar a trajetória na mesma encosta antes e depois. Registrar o visor e a superfície nos três ciclos.
- [x] Usar distribuição de massa, torque e área de apoio para empilhar peças e simular perda de apoio por sobrecarga ou tombamento.
- [x] Correlacionar formação geológica, depósitos e ruínas. Escoar água pelo relevo e deslocar areia pelo vento.
- [x] Manter o relógio ativo sem janelas, com atualização menos frequente das regiões remotas.
- [x] Aplicar materiais abertos com normais, oclusão, rugosidade, brilho metálico e desgaste.
- [x] Separar o passo fixo da renderização interpolada, gravar em segundo plano e transmitir diferenças.
- [x] Medir quadro, resposta visual, custo por passo, tráfego, RAM e memória gráfica com 1, 4 e 8 orbes.
- [x] Limitar os dados de solo à vizinhança de cada orbe e antecipar a leitura de regiões visitadas.
- [x] Medir uma sessão com um navegador e sete clientes HTTP consultando o estado e a cena.

## Continuidade

- [x] Preservar missões existentes e conferir persistência, privacidade e orçamento.
- [x] Conferir a simulação e a interface com dois jogadores e revisar os guias.

## Rádio e hospedagem

- [x] Manter a mesma física no servidor Windows e no Durable Object, com autenticação individual no D1, mídia no R2 e interface via Static Assets.
- [x] Vincular cada orbe a uma conta e testar dois jogadores simultâneos, perda de conexão, repetição do envio e reinício com o comando em trânsito.
- [x] Limitar o observatório, o som, o diário, a câmera e as confirmações à informação já recebida pela estação.
- [x] Usar a faixa de controles sob a cena nas telas estreitas e verificar gestos, rotação, visor e rádio no WebKit para Windows.
- [x] Medir gravações regionais, CPU, memória e volume de dados da sala antes de abrir novas vagas. Ver [custos e método](cloudflare.md).
- [x] Exercitar a oficina com três juntas acopladas e a fuga de uma tempestade com perda de sinal.

## Integração 0.3.0

- [x] Separar fixar e desfazer âncoras. Tratar disputas por peças e lançamentos de minirrobôs no mesmo ponto.
- [x] Distribuir peso entre vários apoios e verificar o pouso sobre duas bases, o atrito e a perda de sustentação.
- [x] Preservar o intervalo sob sinal fraco, a autoria das imagens e a lembrança de ligações mecânicas fora da vista.
- [x] Validar quatro configurações de transmissão com amortecimento, batentes e orçamento de energia.
- [x] Exigir convite online, verificar troca de aba, recuperar a sala vazia por alarme e agrupar regiões no SQLite.
- [x] Instalar a versão 0.3.0 no Windows e confirmar o acesso à missão pausada.

## Retomada e memória de campo

- [x] Separar o convite de criação do link pessoal de retorno e recuperar uma conta sem trocar o orbe.
- [x] Validar dois jogadores no endereço publicado, com queda durante o envio, retorno pelo celular emulado, persistência após nova publicação e [consumo na Cloudflare](cloudflare.md#ensaio-publicado-com-dois-orbes).
- [x] Impedir que uma troca de conta entre abas transfira comandos pendentes e descartar quadros antigos após a reconexão.
- [x] Corrigir a inversão de iluminação ao subir uma encosta com a câmera do visor.
- [x] Preservar a última observação individual, escurecer o terreno fora do alcance e consultar trechos arquivados pela câmera de memória.
- [x] Ajustar a resolução 3D conforme o custo dos quadros móveis e medir separadamente o navegador e a apresentação de novos quadros.

## Fluidez na estação

- [x] Medir a primeira sessão no Safari do iPhone e reproduzir o salto ao caminhar e girar com capturas de um segundo.
- [x] Transmitir a trajetória dos passos de 50 ms, acumular dois segundos no navegador e separar a câmera da espera pelo diário.
- [x] Conferir a integridade das imagens da oficina antes e depois e medir a cadência de poses distintas em movimento.
- [x] Descartar efeitos de áudio de trechos interrompidos e consultas de uma abertura anterior do Observatório.

## Próximas verificações

- [ ] Medir a nova reprodução no iPhone físico a 60 FPS e p95 abaixo de 20 ms durante percurso e giro. Conferir áudio, volta do bloqueio de tela e rotação. O WebKit do Windows ficou abaixo de 60 FPS.
- [ ] Medir uma sessão remota prolongada de dois jogadores. Reduzir gravações, tempo de compactação e custo de recuperar períodos longos antes de aumentar a lotação.
- [ ] Validar a qualidade das respostas de um modelo real com memória e telemetria. O teste com modelo pequeno local errou unidades. O Worker segue sem chamadas pagas.

- [ ] Ampliar os ensaios de campo fora da encosta. Acompanhar sessões longas, emendas entre faces do planeta e regiões revisitadas.
- [ ] Medir oito janelas em computadores distintos, o desempenho da versão instalada, a memória gráfica dedicada e o tempo entre o pulso e a mudança visível das rodas.
- [ ] Remover a espera do passo de física quando o orbe chega antes da leitura antecipada ou há uma transação de orçamento em curso.
- [ ] Modelar flexão e ruptura de juntas, rotação livre e colisões entre conjuntos durante a queda.
- [ ] Simular frentes meteorológicas independentes, lâminas de água e o volume navegável das galerias.
- [ ] Ampliar o detalhe de peças e ruínas por região. Comparar novos materiais com fotografias nas mesmas condições de iluminação.
