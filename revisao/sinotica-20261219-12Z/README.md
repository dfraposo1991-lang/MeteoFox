# MeteoFox · Cartas de superfície em revisão

**IFS 0,25° · 19 dezembro 2026 às 12 UTC · Área A**  
49°W a 19°E · 22,5°N a 50,5°N · Isóbaras de 4 em 4 hPa

Abre cada imagem para ampliar. À esquerda estão os eixos candidatos sobre a pressão ao nível médio do mar. À direita, as mesmas linhas sobre a temperatura potencial equivalente a 850 hPa. As duas vistas usam o mesmo modelo. A comparação ajuda a identificar problemas de traçado, mas não valida a posição das frentes à superfície.

| Superfície | Diagnóstico térmico |
|---|---|
| **+00 h · 19/12 · 12 UTC** [![Superfície +0 h](carta_000.png)](carta_000.png) | [![θe +0 h](termica_000.png)](termica_000.png) |
| **+12 h · 20/12 · 00 UTC** [![Superfície +12 h](carta_012.png)](carta_012.png) | [![θe +12 h](termica_012.png)](termica_012.png) |
| **+24 h · 20/12 · 12 UTC** [![Superfície +24 h](carta_024.png)](carta_024.png) | [![θe +24 h](termica_024.png)](termica_024.png) |
| **+36 h · 21/12 · 00 UTC** [![Superfície +36 h](carta_036.png)](carta_036.png) | [![θe +36 h](termica_036.png)](termica_036.png) |
| **+48 h · 21/12 · 12 UTC** [![Superfície +48 h](carta_048.png)](carta_048.png) | [![θe +48 h](termica_048.png)](termica_048.png) |
| **+60 h · 22/12 · 00 UTC** [![Superfície +60 h](carta_060.png)](carta_060.png) | [![θe +60 h](termica_060.png)](termica_060.png) |
| **+72 h · 22/12 · 12 UTC** [![Superfície +72 h](carta_072.png)](carta_072.png) | [![θe +72 h](termica_072.png)](termica_072.png) |
| **+84 h · 23/12 · 00 UTC** [![Superfície +84 h](carta_084.png)](carta_084.png) | [![θe +84 h](termica_084.png)](termica_084.png) |

## Pontos para revisão

- **+00 a +12 h** · Verificar a frente fria sobre a Península Ibérica e a quebra do traçado entre o golfo de Cádis e o leste de Espanha. Comparar com uma análise de superfície independente à mesma hora.
- **+36 a +60 h** · Rever os segmentos no Atlântico a norte dos Açores e os limites entre setores quentes e frios. Avaliar falsos positivos em torno da alta pressão e eixos interrompidos.
- **+72 a +84 h** · Conferir a continuidade a oeste da Península e a classificação dos troços no Mediterrâneo.

## Método e limites

A deteção segue máximos locais do gradiente de θe na direção normal às isotermas de θe, após suavização gaussiana de duas células. Exige 4 K/100 km em θe e pelo menos 1 K/100 km na componente do gradiente de temperatura na mesma direção. Retém eixos com pelo menos 250 km antes da subdivisão por tipo. Estes limiares experimentais podem eliminar troços reais.

O vento normal a 850 hPa aproxima a advecção fria ou quente. A faixa de ±2 m/s indica segmentos quase estacionários. Os símbolos mostram o sentido inferido, sem medição do deslocamento entre prazos. Não se detetam oclusões. Em terreno elevado, 850 hPa pode ficar abaixo da superfície. Os centros A/B são extremos locais, sem garantia de isóbara fechada.

Dados modificados de [ECMWF Open Data](https://data.ecmwf.int/forecasts/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Costa [Natural Earth](https://www.naturalearthdata.com/). Produto experimental do MeteoFox sem validação operacional.
