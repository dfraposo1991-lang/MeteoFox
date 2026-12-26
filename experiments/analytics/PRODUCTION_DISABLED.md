# Preparação de produção sem recolha e painel privado local (MeteoFox Control)

**Não publicar nem executar antes de autorização explícita.** Em 26/12/2026 foi validado o ensaio sintético na conta Free isolada (run 51958360911, attempt 2, sucesso), e o collector fixture ficou novamente desligado. Esta fase só prepara os recursos de produção vazios e desativados. O utilizador escolheu um painel **local no MeteoFox Control**, não um Worker dashboard. Por isso, não criar Cloudflare Zero Trust/Access, cartões, planos pagos, rotas DNS, serviços externos ou painel público. O site meteofox.pt, APK, recolhas e workflows meteorológicos não são alterados.

## Aprovação e execução do workflow

O workflow manual .github/workflows/meteofox_analytics_production_disabled.yml só poderá ser executado depois de entrar em main com autorização explícita (GitHub requer que um workflow_dispatch novo exista no ramo default). O proprietário autoriza a implantação inerte separadamente, antes de clicar **Run workflow** em main, opção production-disabled-only, fixture_run_id 51958360911 (valor default do ensaio que passou). Não existe opção para habilitar telemetria.

Usa os dois secrets Actions **já criados** para o ensaio:
- METEOFOX_ANALYTICS_DEPLOY_TOKEN (Workers Scripts Write e D1 Write na conta MeteoFox Analytics exclusivamente);
- METEOFOX_ANALYTICS_ACCOUNT_ID (ID verificado da conta isolada — não é a Default/aviação).

Sem permissões Zone/DNS, Access, outros produtos ou contas. GitHub token apenas contents:read + actions:read, para verificar a conclusão do ensaio. A execução valida:
1. Confirmação explícita, ramo main/repositorio, SHA-256 do ID exato verificado e subdomínio workers.dev confirmado da conta separada.
2. Run de fixture manual, main, mesmo repo e workflow, completed/success; compara byte por byte worker.mjs, analytics_policy.cjs e schema.sql com o commit que passou. Se código mudar, novo ensaio obrigatório.
3. Antes de qualquer mutação, se existir collector de produção, tem de estar desligado e sem rota pública/preview. Não desativar uma instalação que já esteja a recolher. Criar/selecionar DB de nome **meteofox-analytics-eu**, jurisdição EU na criação, ID diferente da fixture. Se schema inesperado ou qualquer tabela contiver registos, abortar, nunca limpar/alterar.
4. Aplicar schema idempotente, confirmar todas as cinco tabelas esperadas vazias. Implantar exclusivamente Worker **meteofox-analytics-private**, conta isolada, ENABLE_METRICS=false, workers_dev=false, preview_urls=false, logs/traces desativados, cron de eliminação horária mantido.
5. Gerar segredo HMAC distinto da fixture sem imprimir ou guardar no repo. Se tentativa anterior parcial já criou este segredo de produção, preservá-lo; nunca rodar inadvertidamente. Confirmar no API settings o binding D1 exato, ENABLE_METRICS=false, sem preview/public route, segredo presente e DB ainda vazia.

O script não envia sequer um evento sintético à base de produção, não altera fixture, não cria painel Worker ou Access. Nenhum ID de DB/token/chave é escrito nos logs públicos. A execução termina com mensagem de validação; o responsável encontra a nova DB pelo nome em Cloudflare na conta MeteoFox Analytics → Workers & Pages → D1 SQL Database. Nota: um collector sem rota pública dá erro de ligação em workers.dev; isto é intencional e **não** é sinal para habilitar a rota. A ativação posterior do collector e do bootstrap web exigirá autorização separada, teste de endpoint com kill switch antes de abrir ingestão, confirmação de privacidade/consentimento e nova publicação. Não fazer nesta fase.

## Token apenas de leitura para o Control local de Diogo

Criar token separado do deploy, no dashboard Cloudflare:
1. Conta **MeteoFox Analytics** → Account API Tokens (ou perfil → API Tokens → Create Custom Token).
2. Nome sugerido MeteoFox Control - D1 Read.
3. Única permissão **Account → D1 → Read**. Scope Account Resources **Include → MeteoFox Analytics** exclusivamente. Não incluir outra conta, D1 Edit, Workers Scripts, Zone/DNS, Access/Zero Trust ou permissões de criação de tokens. Confirmar resumo. Expiração opcional do proprietário; se expirar, só as métricas locais ficam indisponíveis.
4. Copiar token diretamente para campo seguro do Control local; **não** colocar em GitHub Secrets, chat, logs, URL, código HTML/JavaScript do navegador, ficheiro de configuração em texto ou qualquer painel público. Armazenamento DPAPI CurrentUser em Windows com acesso local do utilizador. DPAPI protege contra leitura por outros utilizadores Windows, não contra processos maliciosos na sessão do próprio utilizador.
5. Na mesma conta Cloudflare, abrir D1 e copiar IDs da base de produção **meteofox-analytics-eu** e da fixture **meteofox-analytics-fixture-eu**. São identificadores, não tokens, mas mantê-los na configuração privada; não publicar links ou IDs desnecessários. O account ID já verificado pode ficar na configuração local.
6. Antes de gravar token, read_token_guard.py (função validate_read_token) confirma account hash, IDs distintos, metadados EU/nome exato nas duas bases, SELECT 1 positivos, e tenta **apenas na fixture** UPDATE daily_budget SET mutations=mutations WHERE 0. Mesmo que token estivesse mal configurado e pudesse escrever, a instrução não altera nenhuma linha. Aceitação da instrução é falha (não é read-only); exigir recusa explícita de permissões e revalidar SELECT nas duas bases para não confundir expiração/erro de rede com read-only. Se qualquer passo for inconclusivo, não aceitar/gravar token. Não testar escrita na produção. Teste não prova ausência de permissões noutros produtos/contas: o scope deve ser confirmado pelo proprietário no resumo Cloudflare.

## Dashboard local, consultas fixas (nunca expor dados individuais)

Control no backend local usa API HTTPS POST https://api.cloudflare.com/client/v4/accounts/<account>/d1/database/<prod-db-id>/query, Authorization Bearer apenas no processo local, Content-Type application/json, {sql,params:[...]}. Nunca enviar token ao frontend. Recusar redirecionamentos e falhar fechado em erros/TLS. O código de visualização só recebe agregados. Dashboard.js do protótipo anterior continua desativado; não implantar um Worker painel nem requerer Access.

- Períodos aceites: hoje (1), 7, 30, retenção 182 dias. since=date('now','-N day'), com N=period-1 de allowlist fixa (não interpolar entrada livre). Datas UTC.
- Cartões hoje/7/30/retidos: SUM(session_count) de daily_sessions com filtros UTC, COALESCE para zero só quando resposta SQL confirmada.
- Países: agregar no período por country, depois agrupar países <5 em OTHER; XX desconhecido. Não devolver desagregação de amostras pequenas. Exemplo: WITH amounts AS (SELECT country,SUM(session_count) AS sessions FROM daily_sessions WHERE day>=date('now','-6 day') GROUP BY country), rounded AS (SELECT CASE WHEN sessions<5 THEN 'OTHER' ELSE country END AS country,sessions FROM amounts) SELECT country,SUM(sessions) AS sessions FROM rounded GROUP BY country ORDER BY sessions DESC;
- Funcionalidades: SELECT feature,SUM(session_count) AS sessions FROM daily_features, período allowlist, GROUP BY feature ORDER BY sessions DESC; contar sessões que abriram/ativaram função, não cliques/uso individual.
- Plataformas: SELECT platform,SUM(session_count) AS sessions FROM daily_sessions, período allowlist, GROUP BY platform. Browser, APK Android, PWA detetável.
- Série: SELECT day,SUM(session_count) AS sessions FROM daily_sessions, período filter, GROUP BY day ORDER BY day DESC LIMIT 182.
- Ativos: SELECT platform,COUNT(*) AS active_sessions FROM sessions_today WHERE last_seen>=unixepoch('now')-300 GROUP BY platform; só agregado, nunca selecionar digest ou marcas efémeras. Estimativa nos últimos 5 minutos, não pessoas únicas online. À meia-noite a mesma sessão pode ser contada duas vezes brevemente.
- Orçamento: SELECT mutations FROM daily_budget WHERE day=date('now'); cap 6000. A telemetria ainda está desligada.
- Guardar preferência/estado localmente; atualizações só enquanto painel aberto/visível, intervalo razoável; sem chamadas no site meteorológico. Em falha de D1/credencial, mostrar indisponível e última atualização, não zero inventado. Dados reais futuros incluem apenas consentidos; contagens por dia são sessões-dia (dispositivos/tab repetidos), não instalações nem pessoas exatas. Não mostrar históricos anteriores à ativação nem estimar visitantes não consentidos.

Testes offline:
- python3 experiments/analytics/deploy_production_disabled.test.py
- python3 experiments/analytics/read_token_guard.test.py
- node experiments/analytics/worker.test.mjs
- python3 experiments/analytics/schema.test.py

Referências: [D1 Read API](https://developers.cloudflare.com/api/d1/methods/query/), [D1 histórico de correção de permissões](https://developers.cloudflare.com/d1/platform/release-notes/), [API permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/), [D1 data location](https://developers.cloudflare.com/d1/configuration/data-location/).
