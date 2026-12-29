# Clima e tendências no MeteoFox

## Dados e interpretação

- Área A3: 17–65° N, 49° W–30° E. Apenas terra; não se inventa uma referência meteorológica no oceano. São 21.652 células continentais a 0,25° e 404 células insulares selecionadas a 0,1° para referências urbanas e elevadas. A altitude geográfica da referência não é a altitude da grelha.
- Climatologia de 1991–2020: temperatura máxima/mínima, precipitação e nebulosidade de Copernicus ERA5 (continente) e AgERA5 (ilhas). As classes de precipitação sólida/líquida AgERA5 são frequências históricas, não diagnóstico de granizo. Neve caída e precipitação não-neve usam exclusivamente ERA5-Land, no ponto fonte identificado, com unidade comum em equivalente de água. Uma célula de neve indisponível não significa ausência de neve.
- Tendências mensais: NOAA CPC North American Multi-Model Ensemble (NMME), probabilidades oficiais de tercis de temperatura e precipitação a 1°. A ponderação das médias climatológicas diárias usa os tercis mensais correspondentes; quando não há tendência publicada, usa a climatologia neutra. Não constitui previsão determinística de um dia distante.
- Os dias próximos podem usar exclusivamente previsões MeteoFox/IFS já disponíveis para oito intervalos consecutivos de três horas de um mesmo RUN. A soma de precipitação diária é UTC. Os extremos são das amostras disponíveis; o potencial de trovoada V26 não é uma percentagem de probabilidade.
- As frequências históricas de trovoada e granizo só aparecem onde existe uma estação oficial Météo-France validada e representativa (até 5 km). Não se infere uma frequência universal nem se substitui a ausência de observações por zero.
- O calendário e as somas mensais são indicativos. Os valores diários e os ícones estatísticos não são uma promessa sobre o tempo observado nesse dia. Não usar em decisões aeronáuticas ou avisos oficiais.

## Fontes oficiais

- [Copernicus Climate Data Store — ERA5](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels)
- [Copernicus Climate Data Store — ERA5-Land](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-land)
- [Copernicus Climate Data Store — AgERA5](https://cds.climate.copernicus.eu/datasets/sis-agrometeorological-indicators)
- [NOAA Climate Prediction Center — NMME](https://www.cpc.ncep.noaa.gov/products/NMME/)
- [Météo-France — dados climatológicos diários](https://meteo.data.gouv.fr/)

Contains modified Copernicus Climate Change Service information 2026.
Neither the European Commission nor ECMWF is responsible for any use of this information.

## Operação

A base histórica não é descarregada em cada RUN, nem por cada utilizador. Os dados compactos são distribuídos por mosaicos de 1° a pedido. As previsões operacionais continuam independentes. A atualização mensal das tendências sazonais utiliza apenas os dois ficheiros oficiais NMME, sem recolher novamente a climatologia de 30 anos. A segunda data de verificação só tenta recolher se o mês ainda estiver em falta. A publicação segue o próximo RUN normal, sem uma nova publicação meteorológica independente. O manifesto e o inventário de hashes incluem a cobertura real, incluindo os pontos onde não foi possível validar neve. A proteção de publicação rejeita um pacote incompleto, uma versão de teste ou um mosaico em falta.
