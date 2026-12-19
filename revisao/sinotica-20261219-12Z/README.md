# MeteoFox · Revisão 2 das cartas de superfície

**ECMWF IFS 0,25° · Ciclo de 19/12/2026 às 12 UTC**
A vista de revisão mantém os limites oeste, este e sul da Área A. Estende o limite norte de 50,5°N a 65°N para incluir as depressões atlânticas. O mapa público permanece inalterado.

**Leitura** · Azul com triângulos indica frente fria. Vermelho com semicírculos indica frente quente. Violeta com símbolos alternados do mesmo lado indica uma possível oclusão. Verde tracejado indica um troço quase estacionário. A e B representam máximos e mínimos locais de pressão.

## Comparação com o Met Office

As referências são as [cartas oficiais do Met Office](https://weather.metoffice.gov.uk/maps-and-charts/surface-pressure), com a validade verificada no cabeçalho. Há uma análise e seis previsões à mesma hora. A comparação é visual, na zona comum às duas projeções. Os valores de pressão servem para identificar sistemas e não medem o erro das frentes. Os endereços externos podem expirar.

### +00 h · 19/12 · 12 UTC

[Met Office · análise](https://data.consumer-digital.api.metoffice.gov.uk/v1/surface-pressure/colour/2026-12-19T1200/FSXX12T_00.gif) · [Campo térmico a 850 hPa](termica_000.png) · [Vetores](natl_t000.geojson)

Na análise britânica, a oclusão envolve a depressão junto à Irlanda. O IFS dá 969 hPa junto ao sudoeste da Irlanda, entre os valores britânicos de 968 e 971 hPa. Recuperamos parte do arco, mas não toda a espiral. A frente fria atravessa a Península e termina cedo demais junto ao litoral português.

[![MeteoFox +0 h](carta_000.png)](carta_000.png)

### +12 h · 20/12 · 00 UTC

[Met Office · previsão](https://data.consumer-digital.api.metoffice.gov.uk/v1/surface-pressure/colour/2026-12-19T1200/FSXX12T_12.gif) · [Campo térmico a 850 hPa](termica_012.png) · [Vetores](natl_t012.geojson)

O mínimo junto ao canal da Mancha atinge 979 hPa, também assinalado pelo Met Office. A frente fria progride para leste e sul. A nossa linha divide-se na Península e a oclusão britânica é mais contínua.

[![MeteoFox +12 h](carta_012.png)](carta_012.png)

### +24 h · 20/12 · 12 UTC

[Met Office · previsão](https://data.consumer-digital.api.metoffice.gov.uk/v1/surface-pressure/colour/2026-12-19T1200/FSXX12T_24.gif) · [Campo térmico a 850 hPa](termica_024.png) · [Vetores](natl_t024.geojson)

O mínimo atlântico de 978 hPa e o de 990 hPa no norte de França têm correspondência. A frente fria atlântica é identificada, mas falta o enrolamento interior da oclusão ocidental e há quebras no Mediterrâneo.

[![MeteoFox +24 h](carta_024.png)](carta_024.png)

### +36 h · 21/12 · 00 UTC

[Met Office · previsão](https://data.consumer-digital.api.metoffice.gov.uk/v1/surface-pressure/colour/2026-12-19T1200/FSXX12T_36.gif) · [Campo térmico a 850 hPa](termica_036.png) · [Vetores](natl_t036.geojson)

A depressão a sul da Islândia tem 967 hPa no IFS e 966 hPa no Met Office. Vê-se o ramo frio atlântico. A oclusão automática fica sobretudo no flanco oriental da baixa e perde o setor ocidental.

[![MeteoFox +36 h](carta_036.png)](carta_036.png)

### +48 h · 21/12 · 12 UTC

[Met Office · previsão](https://data.consumer-digital.api.metoffice.gov.uk/v1/surface-pressure/colour/2026-12-19T1200/FSXX12T_48.gif) · [Campo térmico a 850 hPa](termica_048.png) · [Vetores](natl_t048.geojson)

Os dois produtos assinalam 969 hPa a sul da Islândia. Há troços oclusos junto ao centro e a norte da Escócia. O Met Office desenha uma espiral mais extensa. A transição entre ramos quente e frio a oeste da Península merece revisão.

[![MeteoFox +48 h](carta_048.png)](carta_048.png)

### +60 h · 22/12 · 00 UTC

[Met Office · previsão](https://data.consumer-digital.api.metoffice.gov.uk/v1/surface-pressure/colour/2026-12-19T1200/FSXX12T_60.gif) · [Campo térmico a 850 hPa](termica_060.png) · [Vetores](natl_t060.geojson)

A baixa a noroeste das Ilhas Britânicas tem 978 hPa no IFS e 976 hPa na previsão britânica. Surgem troços oclusos de ambos os lados do centro. O ramo frio no golfo da Biscaia fica desligado do resto do sistema.

[![MeteoFox +60 h](carta_060.png)](carta_060.png)

### +72 h · 22/12 · 12 UTC

[Met Office · previsão](https://data.consumer-digital.api.metoffice.gov.uk/v1/surface-pressure/colour/2026-12-19T1200/FSXX12T_72.gif) · [Campo térmico a 850 hPa](termica_072.png) · [Vetores](natl_t072.geojson)

O sistema a oeste da Irlanda apresenta uma oclusão em ambos os produtos. A baixa no Atlântico ocidental é menos profunda no IFS (966 contra 958 hPa). O MeteoFox mostra ramos quentes paralelos a oeste de Portugal e não reproduz bem a frente fria britânica sobre a Península.

[![MeteoFox +72 h](carta_072.png)](carta_072.png)

### +84 h · 23/12 · 00 UTC

[Met Office 22/12 12 UTC](https://data.consumer-digital.api.metoffice.gov.uk/v1/surface-pressure/colour/2026-12-19T1200/FSXX12T_72.gif) · [Met Office 23/12 12 UTC](https://data.consumer-digital.api.metoffice.gov.uk/v1/surface-pressure/colour/2026-12-19T1200/FSXX12T_96.gif) · [Campo térmico a 850 hPa](termica_084.png) · [Vetores](natl_t084.geojson)

Sem referência à mesma hora. O detetor não reteve oclusões neste prazo. Isso não comprova a ausência de oclusões. As cartas vizinhas estão separadas por 24 horas e não permitem validar a posição às 00 UTC.

[![MeteoFox +84 h](carta_084.png)](carta_084.png)

## Como interpretar o ensaio

- A deteção usa apenas o IFS. Os traçados britânicos serviram para inspeção e ajuste dos critérios. Não foram copiados para as cartas.
- Os eixos seguem máximos locais do gradiente de temperatura potencial equivalente a 925 e 850 hPa. O peso de 925 hPa diminui sobre terreno elevado. O vento normal ao eixo aproxima o tipo de advecção e a faixa de ±2 m/s identifica troços quase estacionários.
- As oclusões candidatas exigem uma língua relativamente quente a 850 e 700 hPa com ar mais frio nos dois flancos, próxima de uma depressão abaixo de 1000 hPa, com humidade e vorticidade ciclónica. A orientação dos símbolos é inferida pelo vento. Não há seguimento dos sistemas no tempo.
- O método pode perder oclusões fracas ou secas, gerar troços duplicados e confundir advecção em altitude com deslocamento à superfície. São necessários outros ciclos e análises independentes para medir a precisão. A imagem térmica mostra apenas 850 hPa.
- [Primeira série, Área A original](https://github.com/dfraposo1991-lang/MeteoFox/blob/5088f4a7a813fe3073854603c967bf8bf95793bb/revisao/sinotica-20261219-12Z/README.md)

Dados modificados de [ECMWF Open Data](https://data.ecmwf.int/forecasts/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Costa [Natural Earth](https://www.naturalearthdata.com/). Referências externas © Crown copyright, Met Office. Produto experimental, sem validação operacional.

### Reprodução

Com os GRIB do ciclo ainda disponíveis, executar na raiz do repositório com as dependências do gerador e pyshp. O segundo comando usa o [ficheiro de terra emersa Natural Earth 1:50M](https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_land.zip) descomprimido. O renderizador é específico desta data.

```sh
MF_NORTH_REVIEW=1 ECMWF_EXPECTED_RUN_UTC=2026-12-19T12:00:00Z METEOFOX_SYNOPTIC_OUT=/tmp/revisao python gerar_sinotica_area_a.py
python revisao/sinotica-20261219-12Z/render.py /tmp/revisao ne_50m_land.shp
```
