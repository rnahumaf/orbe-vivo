# Orbe Vivo

Um bichinho virtual para Windows que aprende a viver em um mundo que ninguém lhe explicou. Ele rola, salta baixo, move objetos próximos por telecinese e conversa em português brasileiro. Uma IA integrada ao seu sistema nervoso decide aonde ir, o que investigar e quando voltar a prestar atenção.

## Primeira vida no Windows

Você precisa do [Node.js](https://nodejs.org/) 22.16 ou posterior e de uma [chave pessoal do OpenRouter](https://openrouter.ai/settings/keys) com acesso aos modelos. O servidor usa apenas módulos do Node.js.

- **Aplicativo instalado**. Abra **Orbe Vivo** no menu Iniciar. A janela usa o .NET Desktop Runtime 8 e o Microsoft Edge WebView2. Ao fechar, ela pausa a vida e encerra o servidor local.
- **Navegador**. Com a janela do aplicativo fechada, execute `npm start` no PowerShell na pasta do projeto e abra o [endereço local](http://127.0.0.1:48576/).

As duas formas de abrir o app usam o mesmo banco e a mesma porta. Use uma de cada vez.

1. Observe o cenário de prévia. Ele não gera cobranças nem conta como uma vida.
2. Em **Orçamento**, clique em **Conectar**. Deixe o campo vazio se o servidor recebeu a chave pelo ambiente. Ao iniciar, o servidor procura primeiro `OPENROUTER_API_KEY_bichinho_virtual` e, se estiver ausente ou vazia, usa `OPENROUTER_API_KEY`. Se nenhuma estiver disponível, informe a chave no campo antes de conectar.
3. Confira a meta inicial de **US$ 5 por mês** e o modelo para fala, reflexão, planejamento e geração de características nas novas áreas. Use **Salvar** se mudar alguma preferência.
4. Feche o painel e clique em **Iniciar Run 1**. A partir dessa ação, as consultas ao OpenRouter podem gerar cobranças reais.

Um primeiro experimento é colocar um fruto perto do bichinho e perguntar o que ele percebeu. No seletor acima do mapa, compare a paisagem do **Mundo global** com o último registro de cada lugar em **Reconhecido**. Arraste o corpo para um lugar livre e veja como o diário registra a mudança. **Percurso** agrupa as passagens por lugar e horário.

Nos mapas, arraste o terreno para explorar por conta própria e clique em **Localizar** para voltar a seguir o bichinho. Gire a visão com **Shift + arrastar**, com o **botão direito** ou pelos botões **↺** e **↻** (passos de 45°); o botão de graus restaura a orientação original. Árvores, rochas e construções podem encobrir o corpo; quando o Orbe fica atrás de um objeto, uma silhueta âmbar preenchida aparece através dele para mantê-lo visível. O mapa ilustrado é exclusivo da pessoa. **Terreno**, **Objetos** e **Térmica** mostram as camadas sensoriais de 160 × 144 pixels, limitadas pelo alcance e pela visão desobstruída. A temperatura no rodapé é a do corpo. A imagem térmica mostra também a superfície ao redor dele.

O trânsito abaixa a grama aos poucos. Várias passagens podem abrir uma trilha, que volta a se cobrir de vegetação com o tempo. A chuva pode aprofundar o desgaste e erodir pontos de escoamento. A terra exposta escurece quando absorve água e vira barro se ficar encharcada. A sombra e a composição do solo alteram a velocidade de secagem. Em **Percepções**, o tato informa a umidade no ponto de contato.

O diário tem três listas com navegação independente. **Conversa** reúne suas mensagens, falas, planos e reflexões da LLM. **Decisões** mostra as escolhas do Jev. **Percepções** reúne os registros do organismo e a descrição atual dos sentidos. Role para cima para ler registros anteriores e use **Voltar ao vivo** para acompanhar as novidades.

O Jev pode escolher **Explorar** e percorrer 4, 8 ou 12 metros por decisão. O corpo ajusta a trajetória a cada metro com base nas passagens que enxerga. O Jev também pode pedir atenção ao encontrar uma placa, um balcão ou um abrigo. As lembranças desses lugares podem estar desatualizadas.

Ao encontrar uma barreira, o corpo tenta contorná-la ou recuar até um metro. Depois de um desvio curto, se houver nova colisão, ele pode procurar uma saída por até três metros. Esse reflexo leva tempo, consome energia e aparece no percurso. Se não houver saída, o organismo continua ativo e espaça as novas tentativas. O diário preserva tanto a direção escolhida pelo Jev quanto o desvio que o corpo executou.

O Jev 1.16 pode responder à voz com uma ação ou chamar a LLM para produzir texto. Experimente sugerir que cave, abra um caminho ou use um material da bolsa para construir um abrigo ou uma mureta. O Jev decide se segue a sugestão. Abaixo de 80% de energia, com reserva de pelo menos 40%, saúde de pelo menos 90% e sem doença, ele recebe um lembrete para considerar o sono. Dormir consome reserva e permite recuperar energia.

## Experimentos no mundo

- Aproxime o mapa até 400% e observe o Orbe parado. Ele pode acompanhar uma ave com os olhos ou voltar o olhar para um fruto que você acabou de colocar à vista. Depois de um percurso rápido, veja como a respiração volta ao ritmo de repouso.
- Sugira investigar um som oco no chão. A escavação pode revelar uma lâmina de ardósia ou um feixe de raízes. A peça serve para construir ou para vender.
- Coloque um fruto perto do corpo e sugira guardá-lo, cavar em solo livre e plantar. A muda conserva a espécie do fruto. Acompanhe o crescimento pelo mapa.
- Procure os balcões nas clareiras perto do rio. Cada loja oferece 5 moedas pelo fruto fresco da encomenda do dia, 2 pelos demais frutos frescos e 3 por uma peça solta. A farmácia vende uma dose por 1 moeda.

Os novos postos e as clareiras aparecem à medida que o bichinho explora novas regiões. Plantio, escavação e encomendas também funcionam na área já visitada.

## Pausar e começar outro mundo

Use **Pausar** antes de sair. Se a janela deixar de consultar o servidor por 15 segundos, o app pausa a vida. Uma consulta já enviada pode terminar e gerar custo. Ao reabrir o app, a vida volta pausada. Reconecte a chave em **Orçamento** e use **Retomar**. No terminal, `Ctrl+C` encerra o servidor.

O bichinho pode morrer por inanição ou doença. Em **Runs**, **Novo mundo** também encerra a vida atual, após confirmação. O próximo run recebe um número novo e começa sem as lembranças da vida anterior. O gasto mensal permanece.

## Histórico e auditoria

O app salva o estado e os eventos em `%LOCALAPPDATA%\OrbeVivo\orbe.sqlite`. Quando uma vida termina, cria na mesma pasta um arquivo como `run-000001.json`. Em **Runs**, use **Exportar JSON** para consultar uma vida encerrada ou obter um retrato da vida em andamento.

O resumo registra semente, datas, duração, motivo do fim, distância, decisões, uso por modelo e o último hash. Os eventos guardam a sequência de percepções, mensagens, intervenções, contextos enviados aos modelos, escolhas, custos e deslocamentos. Use o identificador de consulta para ligar uma decisão ao contexto. Compare `percurso_planejado`, `trecho_planejado`, `posicao`, `transporte` e `fim_percurso` para estudar o que ocorreu. Cada metro corresponde a 16 pixels.

Para conferir a sequência e os hashes SHA-256, execute na pasta do projeto, com o JSON original sem reformatar.

```powershell
node .\src\audit.js "$env:LOCALAPPDATA\OrbeVivo\run-000001.json"
```

O verificador detecta alterações e cortes acidentais. Quem puder substituir todos os registros e recalcular os hashes também poderá alterar o histórico. Os arquivos locais contêm conversas e imagens sensoriais em texto aberto. Mantenha-os fora do Git e evite dados privados no chat.

## O que dá para testar nesta versão

O protótipo inclui terreno progressivo, chuva, rio, plantas, comida, objetos móveis, bolsa, dois balcões de troca, desmaio, doença e morte. O bichinho aprende associações simples, ganha prática ao rolar e pode recuperar uma observação anterior.

Em **Mundo global** e **Reconhecido**, aproxime a câmera para observar a pele de musgo, os olhos e a sombra do Orbe, o cascalho nas margens e o reflexo dos telhados na água. O cenário usa WebGL2 e carrega as texturas do próprio aplicativo. Sem WebGL2, o aplicativo usa a versão 2D.

A física detalhada de tecidos, a construção livre, o preparo de chás e a economia de empregos continuam em desenvolvimento conceitual.

Para gerar o instalador por usuário no Windows x64, use o SDK do .NET 8 ou superior e o Inno Setup 6. No PowerShell, execute `.\windows\build.ps1 -Build "$env:TEMP\OrbeVivo-build"`. A pasta de saída recebe `Instalar-OrbeVivo.exe`. A desinstalação pelo Windows mantém os dados das vidas em `%LOCALAPPDATA%\OrbeVivo`.

Execute `npm test` para testar em diretórios temporários, com respostas fictícias e sem usar sua chave ou a numeração do app. Algumas versões do Node.js exibem um aviso experimental sobre `node:sqlite`.

## Três voltas pelo pomar

Às 8h34, o bichinho vê três frutos perto de uma árvore. Na segunda volta, vê dois. Na terceira, um. Será que os frutos rolaram pela encosta quando começou a chover? Para descobrir, ele terá de investigar.

![Três voltas ao redor de um pomar. As anotações mostram a contagem de frutos junto à árvore, a mudança do tempo perto da placa e uma pedra que acaba submersa na margem.](docs/percurso-no-pomar.png)

*Exemplo fictício de 14 de março de 2031. O traçado azul indica a primeira volta, o cobre indica a segunda e o roxo, a terceira.*

Durante o trajeto, o corpo continua em movimento e gasta energia. A IA pode ficar em hibernação até o destino. Ao despertar, recebe uma única imagem do percurso e [observações agrupadas por lugar](docs/percurso-no-pomar.json). Cada passagem preserva seu horário.

Para reconstruir a sequência dos acontecimentos no PowerShell, abra a pasta do projeto e execute o trecho abaixo.

```powershell
$percurso = Get-Content -LiteralPath .\docs\percurso-no-pomar.json -Raw -Encoding UTF8 | ConvertFrom-Json
$percurso.lugares.observacoes |
    Sort-Object instante, ordem |
    Format-Table instante, local, percepcao
```

## Decisões de projeto

- [Corpo, mundo e memória](docs/concepcao.md) reúne as regras de percepção, aprendizado e hibernação e as questões ainda em aberto.
- [Modelos e custos](docs/provedores.md) explica quando o app chama o OpenRouter, como estima as despesas e o que acontece ao atingir o orçamento.

## Licença

O código usa a licença [MIT](LICENSE) © 2026 Rodrigo Nahum.

As texturas [Grass Ground](https://polyhaven.com/a/grass_ground), de Charlotte Baglioni, [Brown Mud Rocks 01](https://polyhaven.com/a/brown_mud_rocks_01) e [Aerial Asphalt 01](https://polyhaven.com/a/aerial_asphalt_01), de Rob Tuytel, estão disponíveis sob [CC0 no Poly Haven](https://polyhaven.com/license).
