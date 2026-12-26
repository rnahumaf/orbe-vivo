# Disputa pela primeira análise

O orbe precisa medir a densidade e obter o espectro do mesmo afloramento com pelo menos um segundo de intervalo. A microssonda acrescenta a análise térmica e mecânica. Cada composição rende um registro por método e por expedição. Também conta a primeira fabricação da microssonda. Quem conclui no mesmo passo de física divide o pioneirismo. O placar revela os orbes pioneiros e o instante do feito. Só identifica a composição para quem já a confirmou.

A prova de eficiência compara o consumo em joules do pouso ao fim da primeira análise avançada, incluindo o uso da ponta. Vence o menor consumo arredondado ao joule. O orbe precisa coletar a própria amostra, fabricar a primeira microssonda e usá-la nessa análise. Uma transferência permite cooperar na pesquisa, mas não vale para a prova individual. Trocar firmware não reinicia o contador.

## Ensaio com dois orbes

O motor simulou os mundos de ensaio 7, 52 e 201 por 90 segundos a partir das 8h. O piloto de fábrica enfrentou quatro programas, com inversão das vagas em cada confronto. Foram 24 partidas por clima. Os programas embarcaram antes do pouso, sem rádio, clientes ou banco. Os intervalos abaixo vão do menor ao maior valor medido até a primeira análise. Os tempos são do planeta.

| Piloto inicial | Céu aberto · conclusões | Tempo e consumo | Poeira em suspensão · conclusões | Tempo e consumo |
| --- | ---: | --- | ---: | --- |
| Fábrica | 24/24 | 23,10–27,90 s · 197–212 J | 24/24 | 25,70–66,65 s · 198–386 J |
| Prospector | 6/6 | 23,10–25,75 s · 197–207 J | 6/6 | 25,70–45,80 s · 198–242 J |
| Varredura | 6/6 | 24,95–34,05 s · 201–269 J | 6/6 | 27,65–42,35 s · 201–207 J |
| Espera | 0/6 | Sem marca | 0/6 | Sem marca |
| Ferramenta inexistente | 6/6 | Fábrica após 3 erros | 6/6 | Fábrica após 3 erros |

A espera não gerou registros. Nos 12 casos de ferramenta inexistente, o piloto de fábrica assumiu e concluiu a prova. A varredura teve consumo mais estável sob poeira nesta amostra. O relevo, a luz, o material e a trajetória também mudam o custo. Três mundos são insuficientes para declarar um programa superior.

## Controle da posição de pouso

Antes do ajuste, a segunda vaga gastou menos energia nas 18 partidas a céu aberto com duas marcas válidas. O segundo afloramento ficava, em média, mais perto. Deslocamos a faixa de geração dele 9 unidades para leste (0,5625 m) e mantivemos os sorteios independentes. Também corrigimos o tempo de trabalho sob baixa potência para que a sombra não barateasse uma leitura de duração fixa.

Nos três mundos com programas diferentes, a primeira vaga ainda venceu em consumo 13 das 18 disputas válidas em cada clima. Para separar o efeito do programa, repetimos com **dois pilotos de fábrica em 48 mundos** de céu aberto, de 1 a 48, com limite de 65 segundos. Todos os 96 orbes concluíram. A primeira vaga gastou menos em 22 partidas e a segunda em 25, com um empate. As médias foram 204,23 J e 203,38 J. Esse controle cobre o pouso simultâneo e a primeira análise. Não mede a vantagem de entrar depois da extração das amostras.

## Reprodução local

```powershell
node --test test/competition.test.js
node tools/competition.mjs
node tools/competition.mjs --poeira
node tools/competition.mjs --controle
```
