# Recuperação AUTO V16D

## Contrato de produção

- O workflow AUTO executa em `main`, com o disparo para o próximo quarto de hora UTC após a tentativa e cron horário de segurança. Uma tentativa que ultrapasse o quarto de hora não é cancelada; o relógio retoma no próximo quarto. O PR executa testes sem escrita.
- `meteofox-auto-v16d-data` é um snapshot separado: conserva os campos individuais validados, coordenadas nativas ICON (UUID, índices originais e subconjunto da Área B) e `status.json`. O snapshot usa uma lease Git e não acumula toda a história binária. Lê os campos publicados pelos produtores em `meteofox-model-data-*/shared` e nos artefactos IFS; nunca escreve nesses snapshots.
- Cada campo é identificado pelo RUN UTC, modelo, resolução, prazo, região e parâmetro. A recolha intercala os modelos e dois ciclos candidatos; um IFS em falta não impede a recolha dos restantes. O checkpoint retém campos concluídos mesmo se outro download falhar. Se um RUN ficar indisponível, a janela avança sem permitir regressões.
- Os 508 campos (141 combinações de modelo/resolução/prazo; o IFS 0,25° produz dois subconjuntos) mantêm a entrada original. As validações rejeitam unidade, ciclo, nível, janela temporal, resolução, cobertura, grelhas divergentes, ficheiros corrompidos e diminuições superiores a 0,1 mm nos acumulados (IFS `tp`: tolerância explícita de empacotamento GRIB, limitada a 0,5 mm; os valores continuam inalterados para o V16D). O GFS conserva a mensagem de 0–6 h escolhida pelo V16D quando há duplicados e aceita os índices `0-1 day`/`0-2 day` para +24/+48 h, validando o GRIB em horas. O `RAIN_CON` DWD ICON `edzw` 0/1/76 é uma acumulação 0–prazo; a etiqueta ecCodes `crr` tem unidades de taxa; preservam-se os valores nativos utilizados pelo V16D apenas para esta identidade explícita.
- O cálculo V16D não altera os limiares, votos, persistência, deslocação ou margens. Apenas resolve explicitamente a resolução ao carregar e permite escrever para uma saída candidata. A saída é validada para todos os limites administrativos, 15 intervalos desde +9 até +54 h e seleção exclusiva IFS nas ilhas.
- A publicação escreve somente `avisos_precipitacao.json`, num commit fast-forward sobre a `main` mais recente. Verifica-se que RUN, motor e limites não regrediram/não mudaram durante a recolha. O CIMFA (`data/avisos.json`), as fórmulas e os requisitos de publicação dos produtos normais não são modificados.

## Aproveitamento de dados já recuperados

O produtor guarda o campo original, recortado e convertido em float32 exatamente como o V16D, antes de eliminar o GRIB. Os CSV de visualização continuam independentes: nunca se reconstituem acumulados horários a partir de intervalos de 3/6 h.

| Modelo | Campos partilhados | Campos adicionais AUTO | Total |
|---|---:|---:|---:|
| IFS 0,1° | 17 (tp) | 34 | 51 |
| IFS 0,25° | 33 (tp e MUCAPE +9…+54) | 18 | 51 |
| AIFS | 9 (tp de 6 em 6 h) | 54 | 63 |
| GFS | 17 (APCP a cada 3 h, incluindo +6) | 179 | 196 |
| ICON | 17 (TOT_PREC a cada 3 h, incluindo +6) | 130 | 147 |
| Total | 93 | 415 | 508 |

- Os workflows normais AIFS/GFS/ICON mantêm os seus produtos e validações; a exportação é extraída dos GRIB já pedidos. Os snapshots conservam os campos partilhados dos últimos quatro ciclos. Para ICON, os índices e coordenadas nativas são exportados a partir de CLON/CLAT existentes, com UUID correspondente. AUTO aguarda essas coordenadas em vez de as consultar novamente.
- Para a precipitação GFS, o produtor passa a usar os registos APCP originais do índice NOAA AWS (a mesma fonte V16D) em vez da resposta recortada/reempacotada pelo NOMADS. Descarrega uma vez os registos necessários às janelas normais 3/6h e à acumulação V16D. Preserva a ordem original e a escolha V16D do último duplicado em +6; os restantes campos GFS mantêm a fonte atual. O cálculo normal dos intervalos mantém-se.
- IFS exporta tp dos ficheiros já descarregados nas fases 0,25° e 0,1°, e MUCAPE 0,25° do produtor TCU/CB. Os artefactos pequenos, por RUN/fase, são independentes da publicação das cartas e retidos 7 dias. Uma falha de exportação não invalida a produção normal. Não se alteram os horários ou a seleção de ciclo do IFS.
- A recuperação AUTO importa e valida as entradas partilhadas, descarrega exclusivamente os campos/prazos adicionais (415 por ciclo), e conserva o seu checkpoint. Se faltar uma entrada partilhada, o AUTO espera pelo produtor, não faz fallback para novo descarregamento. Os intervalos AIFS já publicados são usados como referência diagnóstica, não como substituição de valores brutos.
- **Migração:** o primeiro RUN elegível em produção é **21 DEZ 2026 18Z** (`AUTO_MIN_CYCLE=2026122118`/ `--not-before`); o AUTO não recolhe 06Z, 12Z ou ciclos anteriores, nem em dispatch manual. Os disparos iniciais por push dos produtores são suprimidos durante a transição se antecipariam um RUN anterior; os agendamentos normais permanecem. Os RUNs gerados antes desta versão podem ter perdido os campos brutos necessários embora os CSV/cartas tenham sido publicados. Não são recolhidos outra vez automaticamente: o primeiro RUN integral pode ser o próximo ciclo recuperado pelos produtores atualizados. Uma falha persistente de exportação exige diagnóstico/reparação do produtor, não a emissão de avisos incompletos.
- A contagem 93/415 identifica combinações modelo/resolução/prazo/parâmetro, não ficheiros ou pedidos HTTP; o IFS 0,25° usa dois recortes por campo. Tentativas após falhas, índices, mensagens GRIB adicionais da produção normal e o volume transferido não são representados por essa contagem.

## Diagnóstico

`status.json` no snapshot informa o RUN publicado, cada candidato, a contagem requerida/validada por modelo, campos partilhados requeridos, importados na tentativa e em falta, outros campos em falta, erros da última tentativa, comparação AIFS e estado de publicação. O comando de leitura `python scripts/avisos_auto_status.py` interpreta o checkpoint e o RUN realmente publicado, incluindo atraso de tentativa superior a 45 minutos (é necessário consultar Actions para distinguir agendamento de fila/runner). Pode ser consumido pelo MeteoFox Control; não é uma nova página Control.

## Executar em segurança

```sh
python -m pip install numpy 'shapely>=2.1' pyproj eccodes requests ecmwf-opendata
python -m unittest discover -s tests -p 'test_avisos*.py' -v
python -m unittest discover -s tests -p test_model_recovery.py -v
python scripts/atualizar_precipitacao.py --cycle 2026122106 --cache /tmp/auto-v16d-test --output /tmp/auto-v16d-candidate.json --budget-seconds 540 --shared-root /tmp/snapshot-produtor
```

Retomar o comando com o mesmo cache conserva os campos validados. O script nunca escreve no JSON publicado; só o passo de publicação do workflow `main` pode fazê-lo. Uma recolha incompleta é um estado pendente, não uma previsão sem avisos. Nunca promover a saída parcial.
