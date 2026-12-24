# Orbe Vivo

Um bichinho virtual para Windows que aprende a viver em um mundo que ninguém lhe explicou. Ele rola, salta baixo, move objetos próximos por telecinese e conversa em português brasileiro. Uma IA integrada ao seu sistema nervoso decide aonde ir, o que investigar e quando voltar a prestar atenção.

**Em fase de concepção.** O repositório reúne as decisões de projeto e um exemplo de percurso. Ainda não há aplicativo para instalar. Para explorar o exemplo, basta abrir os arquivos abaixo, sem chave de API.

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
- [Provedores e custos](docs/provedores.md) apresenta a integração prevista com a API Responses da OpenAI e do OpenRouter e um exemplo de custo por despertar com o GPT-6 Luna.

## Licença

[MIT](LICENSE) © 2026 Rodrigo Nahum.
