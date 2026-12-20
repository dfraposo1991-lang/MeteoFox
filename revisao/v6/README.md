# MeteoFox · Cartas de superfície V6

**19 de dezembro de 2026** · [00 UTC](00/README.md) · [12 UTC](12/README.md)

A V6 dá mais peso à convergência do vento, ao vale de pressão nos três ramos e à deslocação prevista da junção com a depressão. Os nove pontos triplos candidatos nas 16 cartas têm uma frente fria, uma quente e uma oclusa na mesma coordenada, com setor quente identificado. A autointerseção junto à Islândia às +24 h foi corrigida.

| Validade UTC | Distância entre candidatos V5 | V6 |
|---|---:|---:|
|20/12 12 h|137 km|137 km|
|21/12 00 h|224 km|224 km|
|21/12 12 h|499 km|499 km|
|22/12 00 h|73 km|45 km|

A grande divergência de 21/12 continua por resolver. Às +84 h do ciclo das 00 UTC, a V6 deixou de marcar o candidato isolado da V5. A concordância entre ciclos mede estabilidade. A comparação meteorológica com o Met Office permanece visual.

Na caixa de 11° O a 4° E e 36 a 44° N, as linhas frontais ganharam extensão às +12 e +72 h do ciclo das 00 UTC e às +00 e +12 h do ciclo das 12 UTC. Ainda há interrupções. Os prolongamentos das frentes frias exigem gradiente térmico e depressão local da pressão transversal ao eixo.

**Traço e ponto laranja** · Linha de instabilidade candidata. Procura-se uma banda alongada com pelo menos 100 km, precipitação suavizada de pelo menos 7 mm em 6 h, pico local de pelo menos 15 mm e convergência do vento a 10 m com máximo de pelo menos 2 × 10⁻⁵ s⁻¹. Excluem-se eixos próximos das frentes detetadas (margem de cerca de 160 km). Uma frente omitida ou em deslocação pode produzir um falso positivo. A chuva acumulada e a convergência não comprovam convecção.

[Verificações geométricas](validar.py) · [Comparação entre ciclos](comparar.py) · [Detetor de bandas](../../instabilidade.py)

[![Exemplo de chuva e linhas de instabilidade](00/chuva_000.png)](00/chuva_000.png)
