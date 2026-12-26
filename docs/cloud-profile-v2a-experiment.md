# MeteoFox — experiência V2a do perfil de nuvens
**Estado:** experimental, sem integração operacional. Não modifica mapa.html, CSS, Android, workflows, recolhas, produtos V26/V27 nem os ficheiros públicos.

## Hipótese e limites
O perfil publicado v1 é uma reconstrução de nuvens por temperatura, humidade e cobertura por camada, não um perfil de água/gelo de nuvem prognosticado. A V2a mantém a estrutura binária v1, todos os bits de altura, o conteúdo termodinâmico, as bases/teto existentes e a seleção de prazos. Modifica unicamente os bits de classificação/intensidade do perfil.

1. Uma cobertura IFS conhecida de 0% retira a classificação de nuvem nessa camada, mas não retira T/HR. Cobertura em falta não equivale a zero. Perto de sigma 0,8/0,45 (tolerância 0,003) usam-se as duas camadas para evitar saltos por quantização.
2. Cobertura positiva pesa a intensidade existente pela raiz de cobertura/100. É confiança heurística, não fração de nuvem nesse nível.
3. Uma camada de cobertura >=95% sem amostra classificada pode receber no máximo uma amostra de baixa intensidade (tipo 3 que já existe), se o nível amostrado tiver HR água >=80%, ou HR gelo >=95% com HR água >=55%. Não se promove a superfície, limites de camada ambíguos, níveis subterrâneos nem inexistentes. Camadas secas continuam por resolver. Limiar experimental, não calibrado por observações.
4. O formato público omite sp. Estima-se apenas para a pertença a camadas sigma, invertendo a primeira espessura hipsométrica disponível (com erro de quantização). Não se alteram as alturas publicadas, nem se gera um perfil alternativo de pressão/altitude. A melhoria de temperatura virtual exigirá uma experiência isolada posterior com o GRIB original já recolhido.
5. O V26 é usado para **estratificar a avaliação**, não para desenhar TCU/CB. Verifica-se o RUN individual IFS, a validade UTC e a grelha. A classificação visual não recebe pontuações ou avisos regionais como substituição de uma estrutura vertical.

## Reproduzir
O script não realiza pedidos de rede. Disponibilizar dois JSON já existentes de **mesma área A, ciclo e prazo**, e opcionalmente o JSON V26 já existente.
```sh
node --test tests/test_cloud_profile_v2.mjs
node scripts/compare_cloud_profile_v2.mjs \
  --profile forecast_A_cloud_profile_012.json \
  --coverage forecast_A_cloud_rgb_012.json \
  --out /tmp/forecast_A_cloud_profile_012.v2a.json
```
`--out` é opcional; tem de ser um ficheiro novo (nunca sobrescreve). `--convection convection-v26.json` acrescenta diagnósticos por pontos com índices >=65, quando compatíveis. Não colocar a saída experimental na pasta de publicação. 
A forma de visualização existente permanece sem alterações; a intensidade das nuvens muda deliberadamente. Não utilizar os resultados como confirmação de nuvens, gelo, base/topo de CB ou aviso operacional.

## Comparação A/B de informação publicada
RUN IFS **2026-12-26 00Z**. 273 x 113 pontos por prazo; cinco prazos representativos, incluindo +93h.
Foram recuperados os campos publicados de cada prazo pelo navegador, preservando as cargas Base64 completas, e executada uma cópia da lógica V2a (mesma função/critério) sobre os dados em memória. Por indisponibilidade temporária do URL de código Raw GitHub (503), a lógica foi introduzida no avaliador em vez de importada diretamente; o código no repositório foi testado localmente, incluindo dois perfis reais extraídos destas grelhas. Os valores V26 para o teste estratificado foram obtidos do snapshot GitHub, convertidos de forma exata em máscaras >=65 (não foram usados valores artificiais de prognóstico).

| Prazo | Células válidas | L/M/H=0 (total) | L/M/H=0 com classificação v1 → v2a | ≥95% numa camada (total) | ≥95% sem classificação v1 → v2a | Células com alterações (0–45k ft) |
|---:|---:|---:|---:|---:|---:|---:|
| +12 | 30 849 | 8 062 | 127 → 0 | 9 457 | 731 → 288 | 6 250 |
| +18 | 30 849 | 7 627 | 272 → 0 | 9 453 | 911 → 353 | 8 323 |
| +36 | 30 849 | 5 451 | 167 → 0 | 10 083 | 216 → 52 | 8 415 |
| +54 | 30 849 | 4 358 | 645 → 0 | 11 652 | 306 → 97 | 11 355 |
| +93 | 30 849 | 4 884 | 284 → 0 | 10 134 | 88 → 47 | 12 978 |
| **Total pontos-prazo** | **154 245** | **30 382** | **1 495 → 0** | **50 779** | **2 252 → 837** | **47 321** |

As alterações de consistência são esperadas pelas regras candidatas; não constituem validação independente nem erro observado do IFS. Há ainda 837 pontos-prazo muito cobertos sem nível classificado: não se deve inventar uma nuvem. As nuvens poderão estar entre níveis, acima de 45.000 ft, ou ser subgrelha. Intensidades diminuíram em 60 317 amostras classificadas, foram suprimidas 4 488 e acrescentadas 2 915 (contagem de níveis, não de nuvens distintas). Todas as alturas originais foram conservadas. A camada sigma pôde ser estimada em todos os pontos válidos.

### Estratificação V26
Snapshot `convection-v26.json`: referência 26/12 06Z, IFS 00Z, GFS/ICON 06Z. +18, +36, +54 relativos ao IFS alinham com +12, +30, +48 do V26. +12 IFS e +93 IFS não têm validade compatível no V26; não extrapolar.

| Prazo IFS | Trovoada >=65 | Com nível classificado v1 → v2a | Convecção >=65 | Com nível classificado v1 → v2a |
|---:|---:|---:|---:|---:|
| +18 | 59 | 59 → 59 | 391 | 375 → 375 |
| +36 | 45 | 45 → 45 | 745 | 702 → 708 |
| +54 | 103 | 102 → 103 | 1 370 | 1 303 → 1 318 |
| Total pontos-prazo | 207 | 206 → 207 | 2 506 | 2 380 → 2 401 |

Mesmo quando há pelo menos um nível classificado, não há garantia de que o seu tipo, base/topo ou extensão estejam corretos. Por exemplo nos 207 pontos-prazo de trovoada >=65, um nível foi suprimido, 13 foram adicionados e 189 tiveram intensidade reduzida. V26 não é uma probabilidade calibrada ou observação.

### Exemplos verificáveis (embutidos nos testes)
- 30,75 N / 11,50 W +12: 1000 hPa, 864 ft, T 15 °C, HR 88%, cobertura L/M/H = 0/0/0. A V1 desenhava evidência de nuvem; a V2a deixa temperatura/humidade e altura intactas, sem preenchimento de nuvem.
- 22,50 N / 36,75 W +12: L/M/H = 7,8/100/0%. A V1 não classificava níveis, embora 700 hPa (9888 ft, T 1,1 °C, HR 86%) seja suficientemente húmido para uma evidência fraca na camada média. V2a adiciona somente esta amostra com tipo 3.

## Decisão
16 testes locais aprovados, incluindo exemplos reais e validação de alinhamento V26. Manter a V1 em produção. Validar visualmente o mesmo renderer, comparar outros ciclos e confrontar casos de neblina, estratos, frentes e convecção com observações disponíveis (satélite, METAR e sondagens). A coerência interna melhorou, mas o erro real de geometria/altura das nuvens ainda não foi medido. Não ativar no workflow antes de rever a hipótese de ponderação, as bases/teto e os casos de nuvem em camadas finas.
