# Recuperação AUTO V16D

## Contrato de produção

- O workflow AUTO executa em `main`, com o disparo para o próximo quarto de hora UTC após a tentativa e cron horário de segurança. Uma tentativa que ultrapasse o quarto de hora não é cancelada; o relógio retoma no próximo quarto. O PR executa testes sem escrita.
- `meteofox-auto-v16d-data` é um snapshot separado: conserva os campos individuais validados, coordenadas nativas ICON (UUID, índices originais e subconjunto da Área B) e `status.json`. O snapshot usa uma lease Git e não acumula toda a história binária. Não altera `meteofox-model-data-*`.
- Cada campo é identificado pelo RUN UTC, modelo, resolução, prazo, região e parâmetro. A recolha intercala os modelos e dois ciclos candidatos; um IFS em falta não impede a recolha dos restantes. O checkpoint retém campos concluídos mesmo se outro download falhar. Se um RUN ficar indisponível, a janela avança sem permitir regressões.
- Os 508 campos (141 combinações de modelo/resolução/prazo; o IFS 0,25° produz dois subconjuntos) mantêm a entrada original. As validações rejeitam unidade, ciclo, nível, janela temporal, resolução, cobertura, grelhas divergentes, ficheiros corrompidos e diminuições superiores a 0,1 mm nos acumulados (IFS `tp`: tolerância explícita de empacotamento GRIB, limitada a 0,5 mm; os valores continuam inalterados para o V16D). O GFS conserva a mensagem de 0–6 h escolhida pelo V16D quando há duplicados e aceita os índices `0-1 day`/`0-2 day` para +24/+48 h, validando o GRIB em horas. O `RAIN_CON` DWD ICON `edzw` 0/1/76 é uma acumulação 0–prazo; a etiqueta ecCodes `crr` tem unidades de taxa; preservam-se os valores nativos utilizados pelo V16D apenas para esta identidade explícita.
- O cálculo V16D não altera os limiares, votos, persistência, deslocação ou margens. Apenas resolve explicitamente a resolução ao carregar e permite escrever para uma saída candidata. A saída é validada para todos os limites administrativos, 15 intervalos desde +9 até +54 h e seleção exclusiva IFS nas ilhas.
- A publicação escreve somente `avisos_precipitacao.json`, num commit fast-forward sobre a `main` mais recente. Verifica-se que RUN, motor e limites não regrediram/não mudaram durante a recolha. O CIMFA (`data/avisos.json`) e a recuperação normal de modelos não são modificados.

## Aproveitamento de dados já recuperados

Os intervalos AIFS do manifesto de produção são comparados por RUN, validade, grelha, unidade e intervalo com os acumulados brutos V16D. O diagnóstico regista o número de intervalos exatos e a diferença máxima. Nesta fase a referência CSV é **apenas comparação**: não é utilizada na previsão antes de validar equivalência completa, dada a possibilidade de quantização/arredondamento. GFS e ICON mantêm os campos horários; os produtos de 3 e 6 h não contêm o máximo horário nem os acumulados móveis necessários. Não se adicionam campos obrigatórios aos workflows de produção dos outros produtos.

## Diagnóstico

`status.json` no snapshot informa o RUN publicado, cada candidato, a contagem requerida/validada por modelo, campos em falta, erros da última tentativa, comparação AIFS e estado de publicação. O comando de leitura `python scripts/avisos_auto_status.py` interpreta o checkpoint e o RUN realmente publicado, incluindo atraso de tentativa superior a 45 minutos (é necessário consultar Actions para distinguir agendamento de fila/runner). Pode ser consumido pelo MeteoFox Control; não é uma nova página Control.

## Executar em segurança

```sh
python -m pip install numpy 'shapely>=2.1' pyproj eccodes
python -m unittest discover -s tests -p test_avisos_recovery.py -v
python scripts/atualizar_precipitacao.py --cycle 2026122106 --cache /tmp/auto-v16d-test --output /tmp/auto-v16d-candidate.json --budget-seconds 540
```

Retomar o comando com o mesmo cache conserva os campos validados. O script nunca escreve no JSON publicado; só o passo de publicação do workflow `main` pode fazê-lo. Uma recolha incompleta é um estado pendente, não uma previsão sem avisos. Nunca promover a saída parcial.
