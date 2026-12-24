# MeteoFox — migração para meteofox.pt
Atualização de 24/12/2026. Ensaio isolado realizado. Ativação pendente de autorização.
## Objetivo
Associar meteofox.pt (Amen.pt) ao GitHub Pages existente, sem migração de alojamento. Manter www e redirecionamento do endereço antigo, HTTPS, site, APK e widget.
## Regras obrigatórias
Não integrar na main sem autorização explícita. Não alterar DNS ou configuração Pages durante testes. Não descarregar novamente dados meteorológicos existentes, duplicar workflows ou alterar recolha/publicação operacional. Antes de novos commits, inspecionar triggers push/PR dos workflows e garantir isolamento. Não guardar credenciais. Sincronizar alterações recentes da main de forma controlada, sem perder trabalho experimental.
## Plano de trabalho
1. Auditar árvore e configuração real de publicação; identificar referências a /MeteoFox/, github.io, base href, fetch, imports, CSS, manifests, service workers, cache, URLs absolutas, APK/widget, Cloudflare CORS e allowlists. Inventariar workflows e triggers.
2. Corrigir apenas caminhos e origens necessários, suportando raiz / e prefixo /MeteoFox/. Preservar dados e artefactos existentes. Não criar CNAME operacional antes da aprovação.
3. Servir cópia local/preview isolada nos dois caminhos, sem publicar em Pages operacional. Usar fixtures ou dados já publicados, sem nova recolha. Testar desktop e mobile, console, HTTP 404, CORS, cache e navegação.
4. Testes de regressão: IFS 0.25 antecipado e 0.1 completo, áreas A/B; AIFS/GFS/ICON independentes; 112 grelhas de precipitação e cursor/previsão pontual; AUTO V16D; OPERA apenas grelhas numéricas e MTG LI independentes nos quatro cenários; RainViewer inalterado; METAR/SPECI/TAF/SYNOP via Cloudflare; cartas sinóticas apenas 00Z/12Z; satélite, FIR, meteogramas, Skew-T/hodógrafo, Fox Verified, APK/widget. Validar integridade dos manifestos e ficheiros. Não confundir testes de frontend com confirmação de novo RUN.
5. Registar resultados, comandos, evidências, SHA testado, falhas e pendências neste documento. Abrir PR draft com diff mínimo, sem merge automático. Atualizar com main e repetir testes antes de solicitar autorização.
## Ativação (só após autorização)
Verificar propriedade do domínio em GitHub com TXT fornecido pelo GitHub. Inspecionar DNS atual e preservar MX/TXT de email. Confirmar documentação oficial vigente. Configurar domínio personalizado em Settings > Pages, preservar CNAME no artefacto publicado conforme método de deploy. DNS apex A: 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153; www CNAME dfraposo1991-lang.github.io (sem caminho). Resolver registos conflitantes. Ativar HTTPS quando certificado disponível. Validar ambos os hosts, redirecionamento antigo, produtos e próximo RUN completo. Verificar APK/widget instalados, incluindo versões antigas.
## Reversão
Antes da ativação registar configuração DNS/Pages e SHA anterior. Se necessário remover domínio personalizado, restaurar DNS e configuração anterior, reverter apenas commits da migração, preservar dados e publicações meteorológicas. Considerar propagação DNS.
## Continuidade noutra conta
Dar acesso ao repositório à conta GitHub usada na nova sessão. Abrir esta branch e este ficheiro; consultar commits, PRs e workflows atuais. Pedir continuação a partir do estado real, sem assumir testes concluídos. A branch não acompanha automaticamente main; atualizar de forma controlada. Não transferir segredos ou tokens.
## Ensaio de 24/12/2026

Código testado em `6f124c52a8f81c7d35cf16d0dd3fe59a459939bc`. A sincronização `cda6f80` preservou os seis documentos da branch e trouxe a main `1cf5a5a2a58fa947af0ac2236aa35dad35934b18` (99 commits de diferença). Reconfirmar a base quando houver autorização. As auditorias de dia 23 são históricas.

### Isolamento e publicação

- Inspecionados os eventos de 53 ficheiros YAML em .github/workflows com PyYAML. Os pushes sem filtro de branch exigem alteração do próprio workflow. Os três filtros de pull_request não abrangem o diff da migração. O workflow_run do site depende do sucesso de Labs ou Fox Verified. Nenhum produtor foi iniciado manualmente.
- meteofox_site.yml prepara um artefacto Pages com dados publicados, usa upload-pages-artifact e deploy-pages. Não há CNAME a ativar neste ensaio. Confirmar Settings antes da migração. Nos deployments por Actions o domínio é configurado no Pages. Um CNAME no artefacto por si só não configura o domínio.
- Pesquisa git grep em HTML, CSS, JS, Android, scripts e workflows. Caminhos dos recursos web relativos. Sem base href fixa ou service worker identificado. As fontes GitHub raw/API são independentes. /api/aviation é uma tentativa apenas em localhost. Manter as verificações de location.origin. Sete scripts Python e os workflows site e labs_live referenciam o URL antigo. Validar o seguimento dos redirects em produção antes de mudar estas referências.
- DNS público observado via Google DNS em 24/12. Apex A 81.88.57.70, www CNAME onstatic-pt.setupdns.net., MX 10 mail-pt.securemail.pro. Não é uma exportação de zona. Preservar todo o correio, NS, DNSSEC e TXT. Não foram alterados DNS, Pages, Worker, main nem workflows.

### Evidências

- Cloudflare public-snapshot devolveu HTTP 200 e Access-Control-Allow-Origin * com Origin https://meteofox.pt e https://www.meteofox.pt. Endpoints privados intactos. Em produção fetchMeteoFoxData usa diretamente o snapshot para aviação. Não assumir fallback GitHub automático em falha do Worker. SYNOP usa GitHub.
- Chromium com Playwright e interceção local de pedidos, origens HTTPS simuladas apex, www e GitHub Pages /MeteoFox/, vistas de 1440 e 390 px. Página inicial, mapa, avisos, laboratório, Fox Verified e regresso à entrada. Seis cenários sem exceções JS não tratadas nem ficheiros locais em falta na passagem final. Dependências Leaflet e Chart locais, serviços externos simulados ou bloqueados. O vídeo e JSON de convecção ausentes na cópia git responderam 200 em Pages. Estes ensaios não validam o certificado nem os redirecionamentos reais.
- Por cenário, 112 grelhas sintéticas diferentes pelo módulo ifsField, dois leitores simultâneos, 112 pedidos, valores e soma de 6 h conferidos. É um teste de cache e leitura. Falta a validação integral do cursor e da previsão pontual com dados reais.
- Conferidos ciclo, passos únicos e nomes dos ficheiros nos índices publicados de chuva, rajadas, temperatura e nuvens A/B e neve A. Todos 24/12 00Z, A com 29 passos até +93 h, B com 16 até +54 h. Não foram reobtidos GRIB nem validados todos os binários. Nenhum RUN novo confirmado.
- Testes offline com PYTHONPATH incluindo raiz, scripts e tests. `python -m unittest discover -s tests` passou 141 casos incluindo IFS, recuperação multimodelo, AUTO e sinóticas 00Z/12Z. Um módulo anterior à migração, test_produtos_experimentais, falhou ao importar LEVELS. `python -m unittest discover -s scripts/observations` passou 9 casos, incluindo OPERA numérico e LI nos quatro cenários. `for f in tests/test*.mjs; do node "$f"; done` passou os três testes. meteofox_skewt_responsive passou nos dois caminhos. As suites meteofox_4_smoke e meteofox_meteograma_skewt excederam o tempo para o vento de Valência e o botão de meteograma nos dois caminhos com acesso externo bloqueado. Repetir com fixtures completas das grelhas nativas. Continuam pendentes as interações completas de FIR, radar RainViewer, satélite, aviação, Fox Verified e hodógrafo.
- Android mantém o arranque local e a origem GitHub. Segue até três saltos HTTPS para os três hosts previstos, valida o caminho, preserva a query inicial e aceita o nome exato do manifesto. Testes com ECJ 3.39 e java -ea. Com stubs de Android/Capacitor e ligações simuladas, 200 deu um pedido, 301/302/307/308 deram dois, 404 e offline devolveram controlo ao WebView. Para repetir a validação da política com JDK 17 em diretório temporário:

```sh
out=$(mktemp -d)
(echo 'import java.net.*; import java.io.IOException;'; sed -n '/^final class WeatherRedirect/,$p' android-app/native/MainActivity.java) > "$out/WeatherRedirect.java"
javac -d "$out" "$out/WeatherRedirect.java" tests/WeatherRedirectTest.java
java -ea -cp "$out" WeatherRedirectTest
```

Não foi gerado nem distribuído APK. Os APK antigos rejeitam redirecionamentos. Antes de ativar, testar numa instalação real e preparar a distribuição da versão compatível. Sem implementação AppWidgetProvider ou RemoteViews localizada na main ou nas 11 branches de nome associado a Android/APK. É necessário identificar a origem do widget. Manter PR em rascunho e rever as pendências antes de autorizar qualquer ativação.
