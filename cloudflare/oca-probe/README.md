# Sonda isolada do agendamento OCA

Pergunta: ao dar o sinal de arranque a partir do Cloudflare, chegam ao GitHub
mais execuções de dez em dez minutos? A sonda não recolhe dados, não abre o
arquivo OCA e não publica nada no site ou na app. As imagens e o workflow
atual mantêm-se. Esta experiência **não** mede o tempo total da conversão nem
substitui o objetivo de mover a tarefa inteira para um servidor gratuito.

## Preparação e verificação local

Executar a partir de cloudflare/oca-probe:

    node --test worker.test.mjs
    npx wrangler@4.139.0 dev --local
    curl -fsS 'http://127.0.0.1:8787/cdn-cgi/local/scheduled?format=json'

Não configurar credenciais para este passo. O resultado nos logs deve ser
dry_run; a simulação não pede nada ao GitHub. Não usar o workflow
meteofox_oca_publicar.yml como sonda: esse é o publicador real.

## Execução isolada (quando se for testar ao vivo)

1. Colocar apenas .github/workflows/meteofox_oca_schedule_probe.yml na
   branch **main** do repositório escolhido, que tem de ser a branch
   predefinida. Uma branch de revisão não ativa workflow_dispatch.
   Para isolar também as credenciais, preferir um repositório de teste
   separado, se existir e tiver minutos gratuitos disponíveis. Com repositório
   separado, ajustar GITHUB_REPOSITORY e ter presente que a fila não é a mesma
   do MeteoFox.
2. Criar um Worker separado chamado meteofox-oca-schedule-probe; não reutilizar
   o Worker dos METAR. Confirmar primeiro que cabe no plano gratuito: uma
   execução curta, uma chamada à API por vez, sem artefactos, a cada 10 min
   (até 144 chamadas por dia, durante o intervalo escolhido).
3. Só quando se for iniciar a experiência: definir PROBE_DRY_RUN como false
   e indicar PROBE_START_UTC e PROBE_UNTIL_UTC em ISO 8601 com Z. Sugestão:
   24 h, o máximo admitido. O primeiro ciclo pode faltar enquanto o Cron Trigger
   é propagado. Inserir um token temporário, limitado a esse repositório,
   com Actions: Read and write no segredo GITHUB_DISPATCH_TOKEN do Worker.
   A permissão não pode ser restringida só a um workflow dentro do repositório;
   nunca colar o valor no chat, no Git, em ficheiros de configuração ou logs.
   O próprio job não recebe esse token e tem permissions: {}.
4. Confirmar o primeiro log accepted e abrir o run_id associado. Um 204 é
   aceitação sem identificador, não confirmação de execução: localizar a
   execução pelo título que contém scheduled_at. Uma falha de ligação fica
   indeterminada e não é reenviada. A sonda não publica imagens em caso algum.
5. No fim, remover o Cron Trigger e revogar o token. O Worker recusa
   automaticamente novos disparos fora da janela, mesmo se o cron ficar ativo.

## Comparação

Por intervalo de 10 min, guardar scheduled_at, worker_received_at,
worker_sent_at, github_response_at e, pela API de jobs do GitHub, started_at e
completed_at. Usar created_at da execução para medir criação → runner, não o
primeiro passo de trabalho (esse é incluído apenas como confirmação extra).
Comparar os intervalos entre execuções com o publicador existente durante a
mesma janela. Reportar os números de disparos esperados, aceites, efetivamente
criados e ausentes; contar duplicados à parte, e separar os atrasos do
Cloudflare, da API e do runner. Não confundir o job curto com os minutos que o
publicador gasta a gerar as imagens.

Fontes: [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/),
[dispatch do GitHub](https://docs.github.com/en/rest/actions/workflows?apiVersion=2026-03-10#create-a-workflow-dispatch-event)
e [limites do Cloudflare](https://developers.cloudflare.com/workers/platform/limits/).
