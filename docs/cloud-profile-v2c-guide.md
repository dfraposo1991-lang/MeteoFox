# Perfil de nuvens V2c — experiência offline

A V2c é uma extensão experimental da V2b. Não integra código no mapa público, não modifica estilos, APK, recolhas, produtos nem workflows. A V2b mantém-se como fallback quando a evidência direta é insuficiente.

## Princípios

- A geometria vertical e as condições termodinâmicas continuam a ser as do IFS.
- Além dos índices V26, a experiência usa MUCAPE e precipitação convectiva/total dos handoffs existentes GFS e ICON, sem novas recolhas.
- Os campos têm de estar no mesmo ciclo, validade e grelha. A regra rejeita valores inconsistentes ou em falta.
- Só se assinala uma possível continuidade convectiva dentro de uma lacuna húmida entre âncoras IFS já classificadas. Preservam-se as alturas, fases existentes e superfície. O sinal fraco (tipo 3) não confirma CB ou TCU.
- A visibilidade respeita os códigos e classes do mapa existente. Zero ou ausência de classe permanecem indisponíveis; não se estima uma classe a partir da precipitação.
- Os limiares da V2c são hipóteses de trabalho, não calibração nem validação com observações.

## Testes sem dados recuperados

```sh
node --test tests/test_cloud_profile_v2c.mjs
```

Os testes sintéticos são autocontidos. O teste de comparação real é opcional e assinala explicitamente a ausência de fixture ou HTML local.

## Reproduzir a comparação local (com dados autorizados)

```sh
python scripts/extract_cloud_profile_v2c_fixture.py --raw /path/to/retained-v26-fields --tiles /path/to/point-tiles --out experiments/cloud-profile-v2c-fixture.json
python scripts/build_cloud_profile_v2c_preview.py
node --test tests/test_cloud_profile_v2c.mjs
```

O extrator não recolhe dados em rede. Necessita dos ficheiros NPZ e dos mosaicos já existentes do ciclo da amostra V2b. O comparador HTML é independente da publicação do site. Os ficheiros com dados meteorológicos recuperados e a comparação real devem permanecer no ambiente autorizado até haver autorização explícita de publicação.

Antes de uma eventual integração em produção: mais ciclos e casos, comparação com observações e disponibilização dos campos já existentes sem ampliar as recolhas.
