# MeteoFox
Sistema de previsão meteorológica ECMWF para Portugal

## Recuperação experimental de modelos

O workflow `test-model-access-probe-v2.yml` trabalha na branch
`test/model-access-probe-v2-20261216`. Cada modelo guarda o progresso e o último
ciclo completo na sua branch de dados experimental. O artefacto
`meteofox-model-access-probe` reúne os ciclos válidos disponíveis e reutiliza as
cartas IFS da Área B publicadas. Para abrir o visualizador, extrair todo o ZIP e
servir a pasta por HTTP.

O relógio experimental corre no próprio GitHub Actions. Para iniciar uma sequência,
disparar o workflow na branch experimental com o parâmetro `auto_tick=start`.
A sequência dispara o mesmo workflow no próximo quarto de hora UTC, usando o
token temporário do job. Um disparo manual com o parâmetro vazio apenas executa
uma recolha. Para interromper o relógio, cancelar o run que estiver a aguardar o
próximo quarto de hora. Se a sequência parar, voltar a iniciá-la com `auto_tick=start`.

Cada execução retoma a recolha onde ficou. Quando ainda não há um ciclo validado
para um modelo, o visualizador mostra-o como indisponível até à primeira recolha
completa.
