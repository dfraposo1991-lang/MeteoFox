# MeteoFox
Sistema de previsão meteorológica ECMWF para Portugal

## Recuperação experimental de modelos

O workflow `test-model-access-probe-v2.yml` trabalha na branch
`test/model-access-probe-v2-20261216`. Cada modelo guarda o progresso e o último
ciclo completo na sua branch de dados experimental. O artefacto
`meteofox-model-access-probe` reúne os ciclos válidos disponíveis e reutiliza as
cartas IFS da Área B publicadas. Para abrir o visualizador, extrair todo o ZIP e
servir a pasta por HTTP.

O GitHub Actions só ativa agendamentos definidos na branch predefinida. Para
manter esta experiência isolada, o disparador externo deve chamar o workflow
na branch experimental de 15 em 15 minutos. Cada execução retoma a recolha onde
ficou. Quando ainda não há um ciclo validado para um modelo, o visualizador
mostra-o como indisponível até à primeira recolha completa.
