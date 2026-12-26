# MeteoFox — experiência V2b: qualificação convectiva multimodelo
**Experimental e offline.** V2a permanece a referência. Não altera o mapa, estilos, bases, teto, nível de congelação, dados termodinâmicos, produtos V26/V27, APK, workflows ou recolhas. O campo V26 já existente é uma fusão de índices IFS, GFS e ICON, não três perfis verticais nem probabilidade calibrada ou consenso independente.

## Regra candidata
A geometria e a fase classificada continuam a vir do IFS. Usa-se o V26, alinhado pelo ciclo IFS individual, validade UTC e grelha A (0,25°), com os mesmos requisitos de coorte de seis horas do mapa, e a precipitação total IFS de 3 horas já publicada. Se faltar algum dado necessário, ou o índice de convecção for inferior a 65, o perfil fica V2a. A precipitação tem de ser >=0,2 mm/3h, todas as coberturas L/M/H têm de estar presentes e pelo menos uma positiva.

1. Exigir pelo menos 3 níveis IFS V2a de tipo 1 ou 2, humidade compatível com a regra V2a, cobertura por camada >=25%, acima do terreno e abaixo de 45.000 ft. A estrutura tem de começar até 12.000 ft, alcançar pelo menos 16.000 ft e abranger >=8.000 ft.
2. Em tais níveis, recuperar no máximo um degrau de intensidade que a V2a atenuou, limitado à intensidade V1 existente. Não promover tipo 3 nem alterar fase.
3. Apenas quando os dois índices V26 forem >=65, avaliar uma única amostra intermédia, húmida (saturação relativa à água/gelo segundo a regra V2a), cobertura local >=60%, sem ambiguidade nas fronteiras sigma, estritamente entre duas amostras adjacentes classificadas e suportadas pelo IFS. A separação máxima de cada lado é 6.500 ft, e a total 10.000 ft. Se elegível, tipo 3 de força 1 (sinal fraco já existente). Não desenhar um novo perfil profundo a partir dos índices, não extrapolar base/topo, não preencher um nível seco. Nenhuma regra afirma CB ou trovoada observada.
4. Preservar bits de altura e dados de superfície e demais linhas (incluindo a correção NB). A escolha dos limiares é uma hipótese de trabalho, não calibração meteorológica.

## Avaliação real
O snapshot 00Z utilizado anteriormente já não estava disponível no histórico da publicação V26. Foi recolhido **para avaliação** o ciclo publicado 26/12/2026 06Z dos três modelos (blob V26 b6b3e176887d28225246a9b31ec221e4e2d768d5 do branch meteofox-auto-v16d-data, commit db76cf68d7e03aaa132861021dd97d593ee18a12), sem recolhas operacionais adicionais. Os seis campos publicados IFS (perfil, cobertura, chuva, vento/rajadas, neve e teto) foram verificados por ciclo, prazo, validade e grelha. A comparação V2a/V2b é sempre do mesmo ciclo novo, não entre o perfil 00Z e o 06Z.

8 prazos de +33 a +54h, validade 27/12 15Z a 28/12 12Z. Grelha de 30.849 pontos por prazo. Analisados todos os 9.850 pontos-prazo V26 C>=65, mais 34 controlos selecionados fora do limiar. Os restantes pontos-prazo são inalterados por construção (a guarda C>=65 impede qualquer modificação). Para a avaliação em massa os limiares C>=65/T>=65 foram extraídos do ficheiro V26, codificados em máscaras exatas com contagens e checksums verificados; o algoritmo foi executado a partir dos campos publicados no ambiente de leitura do navegador. Os 56 pontos-prazo de sete locais foram extraídos, verificados por checksum e executados localmente pelo código V2b do repositório, reproduzindo os resultados de cada caso. Os índices exatos são incluídos nos sete locais e não são probabilidades.

| Prazo | C>=65 | T>=65 | Pontos-prazo alterados | Amostras intensidade recuperada | Sinais fracos adicionados |
|---:|---:|---:|---:|---:|---:|
| +33 | 660 | 21 | 165 | 239 | 4 |
| +36 | 787 | 25 | 116 | 173 | 7 |
| +39 | 1012 | 108 | 147 | 206 | 10 |
| +42 | 1292 | 123 | 174 | 219 | 15 |
| +45 | 1299 | 105 | 219 | 265 | 15 |
| +48 | 1521 | 116 | 261 | 333 | 4 |
| +51 | 1680 | 62 | 305 | 395 | 2 |
| +54 | 1599 | 72 | 315 | 457 | 4 |
| Total | 9850 | 632 | 1702 | 2287 | 61 |

226 pontos-prazo com T>=65 tiveram alterações. Nenhuma alteração num ponto selecionado de controlo sem C>=65 e nenhuma alteração em cobertura 0/0/0. As contagens de amostras não correspondem a nuvens individuais; os 61 sinais são indicativos, não validação independente nem confirmação de CB. O caso de 23ºN/34,50ºW às 06Z de dia 28 (+48h) apresenta C=91/T=77, chuva de 12,7 mm/3h, cobertura alta 98,4%; conserva o nível de 31.040 ft e o de 39.744 ft e acrescenta sinal fraco a 35.040 ft, T=-48 ºC/HR=60% (a regra da saturação sobre gelo admite este valor). O nível não é inventado; a amostra termodinâmica já existia no IFS.

## Reproduzir
```sh
node --test tests/test_cloud_profile_v2.mjs tests/test_point_cloud_reading.mjs tests/test_cloud_profile_v2b.mjs
python scripts/build_cloud_profile_v2b_preview.py
node scripts/compare_cloud_profile_v2b.mjs --profile forecast_A_cloud_profile_048.json --coverage forecast_A_cloud_rgb_048.json --rain forecast_A_rain_048.json --convection convection-v26.json --out /tmp/forecast_A_cloud_profile_048.v2b.json
```
A saída é opcional e nunca sobrescreve. Sem V26 compatível ou sem chuva compatível, a saída é V2a. O HTML offline conserva o renderer e CSS do comparador NB e foi testado no núcleo e na função real de desenho (pixels; nenhum Chromium local disponível para execução integral do DOM). Visibilidade não extraída; superfícies A em vez da B. Não publicar operacionalmente sem análise dos gráficos e confronto com observações independentes (satélite, METAR e sondagens). 
