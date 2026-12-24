# MeteoFox — migração para meteofox.pt
Atualização de 24/12/2026. Ensaio isolado realizado. Ativação pendente de autorização.
## Objetivo
Associar meteofox.pt (Amen.pt) ao GitHub Pages existente, sem migração de alojamento. Manter www e redirecionamento do endereço antigo, HTTPS, site e APK. O widget foi explicitamente excluído do âmbito em 24/12.
## Regras obrigatórias
Não integrar na main sem autorização explícita. Não alterar DNS ou configuração Pages durante testes. Não descarregar novamente dados meteorológicos existentes, duplicar workflows ou alterar recolha/publicação operacional. Antes de novos commits, inspecionar triggers push/PR dos workflows e garantir isolamento. Não guardar credenciais. Sincronizar alterações recentes da main de forma controlada, sem perder trabalho experimental.
## Plano de trabalho
1. Auditar árvore e configuração real de publicação; identificar referências a /MeteoFox/, github.io, base href, fetch, imports, CSS, manifests, service workers, cache, URLs absolutas, APK/widget, Cloudflare CORS e allowlists. Inventariar workflows e triggers.
2. Corrigir apenas caminhos e origens necessários, suportando raiz / e prefixo /MeteoFox/. Preservar dados e artefactos existentes. Não criar CNAME operacional antes da aprovação.
3. Servir cópia local/preview isolada nos dois caminhos, sem publicar em Pages operacional. Usar fixtures ou dados já publicados, sem nova recolha. Testar desktop e mobile, console, HTTP 404, CORS, cache e navegação.
4. Testes de regressão: IFS 0.25 antecipado e 0.1 completo, áreas A/B; AIFS/GFS/ICON independentes; 112 grelhas de precipitação e cursor/previsão pontual; AUTO V16D; OPERA apenas grelhas numéricas e MTG LI independentes nos quatro cenários; RainViewer inalterado; METAR/SPECI/TAF/SYNOP via Cloudflare; cartas sinóticas apenas 00Z/12Z; satélite, FIR, meteogramas, Skew-T/hodógrafo, Fox Verified, APK/widget. Validar integridade dos manifestos e ficheiros. Não confundir testes de frontend com confirmação de novo RUN.
5. Registar resultados, comandos, evidências, SHA testado, falhas e pendências neste documento. Abrir PR draft com diff mínimo, sem merge automático. Atualizar com main e repetir testes antes de solicitar autorização.
## Ativação (só após autorização)
Verificar propriedade do domínio em GitHub com TXT fornecido pelo GitHub. Inspecionar DNS atual e preservar MX/TXT de email. Confirmar documentação oficial vigente. Configurar domínio personalizado em Settings > Pages, preservar CNAME no artefacto publicado conforme método de deploy. DNS apex A: 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153; www CNAME dfraposo1991-lang.github.io (sem caminho). Resolver registos conflitantes. Ativar HTTPS quando certificado disponível. Validar ambos os hosts, redirecionamento antigo, produtos e próximo RUN completo. Verificar APK instalados, incluindo versões antigas. Widget fora do âmbito.
## Reversão
Antes da ativação registar configuração DNS/Pages e SHA anterior. Se necessário remover domínio personalizado, restaurar DNS e configuração anterior, reverter apenas commits da migração, preservar dados e publicações meteorológicas. Considerar propagação DNS.
## Continuidade noutra conta
Dar acesso ao repositório à conta GitHub usada na nova sessão. Abrir esta branch e este ficheiro; consultar commits, PRs e workflows atuais. Pedir continuação a partir do estado real, sem assumir testes concluídos. A branch não acompanha automaticamente main; atualizar de forma controlada. Não transferir segredos ou tokens.
## Ensaio inicial de 24/12/2026 (histórico)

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

Nesta fase inicial não tinha sido gerado nem distribuído APK (ver retoma abaixo). Os APK antigos rejeitam redirecionamentos. Antes de ativar, testar numa instalação real e preparar a distribuição da versão compatível. Sem implementação AppWidgetProvider ou RemoteViews localizada na main ou nas 11 branches de nome associado a Android/APK. É necessário identificar a origem do widget. Manter PR em rascunho e rever as pendências antes de autorizar qualquer ativação.


## Retoma e validação isolada de 24/12/2026

Base da retoma: `76d0694f2500ec3b11d203d89020adccb7f1928f`, branch `test/custom-domain-meteofox-pt`, PR #138 em rascunho. Widget retirado dos critérios a pedido do utilizador. Não foi feita nenhuma alteração a dados/coletores meteorológicos, workflows, DNS, Pages, Worker ou main; apenas testes e documentação na branch isolada.

### Resultados recuperados e repetidos

- **Android:** [Actions 51582771250](https://github.com/dfraposo1991-lang/MeteoFox/actions/runs/51582771250), commit `0f1efcdfd6cf02dd427ea0255f1ba7c79fd70046`, compilou e validou o APK; instalação e arranque no emulador Android API 34 com Wi-Fi/dados desligados passaram. A alteração seguinte `76d0694` repôs apenas o workflow original, não alterou a aplicação. [APK de teste](https://github.com/dfraposo1991-lang/MeteoFox/actions/runs/51582771250/artifacts/17766766468), válido até 23/01/2027 12:15 UTC. [Captura offline](https://github.com/dfraposo1991-lang/MeteoFox/actions/runs/51582771250/artifacts/17767540847). Repetida localmente a política de redirects Java com ECJ 3.39/JDK runtime 21, `-17` e `java -ea`: `WeatherRedirect OK` (apenas avisos de API URL depreciada no JDK 21).
- **Python:** 148 testes em `tests/` passaram, incluindo os 7 do módulo experimental: atualizado o teste obsoleto para `SOUNDING_LEVELS`, seis localidades e assinatura atual de `build_sounding`, sem mudar o produtor. 9 testes em `scripts/observations` passaram (quatro combinações de disponibilidade OPERA/LI). Três testes independentes `tests/test*.mjs` terminaram com código 0.
- **Navegador isolado:** Playwright 1.58.2/Chromium headless 143, Leaflet 1.9.4 e Chart.js 4.4.3 locais; servidor loopback com os mesmos ficheiros em `/` e `/MeteoFox/`. O modo `METEOFOX_OFFLINE=1` bloqueia por defeito pedidos externos não simulados. Neste ensaio não houve pedidos a fornecedores meteorológicos nem recolhas. Corrigidos os fixtures (coordenadas atuais de Valência, grelhas nativas, arquivo B e VIS) e os testes obsoletos (títulos, controlos, carregamento progressivo, navegação para Produtos). Ambos os caminhos passaram nos ensaios de Produtos (16 passos de chuva/rajadas +9 a +54h, navegação, zoom e Fox Verified com METAR/SYNOP e modelo sintéticos), Aeródromos (larguras de boletins, formatação e popups de Valência/Lisboa), Mapa (FIR, GeoColour/RGB Fog e radar com tempos coerentes, Android 390px sem overflow), Meteograma/Skew-T (navegação, localidades, modais e teclado) e Skew-T responsivo (1440/390 px).
- **Previsão pontual:** novo teste `meteofox_domain_point.mjs` faz o gesto real de seleção do ponto no mapa, abre e fecha o meteograma e valida 29 prazos A de chuva, rajada e temperatura (valores conhecidos, B deliberadamente indisponível). Passou em 1440/390 px nos dois caminhos. Não confundir as grelhas sintéticas com leitura de um RUN meteorológico real.

- **Origens HTTPS simuladas:** testados novamente Produtos/Fox Verified em `https://meteofox.pt`, Mapa em `https://www.meteofox.pt` e previsão pontual em `https://dfraposo1991-lang.github.io/MeteoFox`, todos com código 0, interceptando inclusive a navegação e os recursos do próprio host (servidos do checkout). Não houve ligação ao domínio real.
- **Base:** a `main` observada a `f2c997205efffc8692ca9e4235e1368145fd3ea2` tinha três commits além da base `1cf5a5a`, todos apenas JSON operacionais (`avisos_precipitacao.json`, `data/aviation.json`, `data/satellite_times.json`). Não se fez merge de dados voláteis na branch de testes. Reconfirmar antes da integração.

### Repetição local sem dados externos

A partir da raiz, instalar as dependências de teste e servir apenas em loopback. `METEOFOX_CHROMIUM` é opcional para usar um executável Chromium local; por omissão Playwright usa o seu navegador instalado.

```sh
npm install --no-save --no-package-lock playwright@1.58.2 leaflet@1.9.4 chart.js@4.4.3
npx playwright install chromium
python tests/custom_domain_browser_server.py &
server=$!
trap 'kill "$server"' EXIT
export METEOFOX_OFFLINE=1
for base in http://127.0.0.1:8765 http://127.0.0.1:8765/MeteoFox; do
  export METEOFOX_TEST_BASE="$base"
  for module in produtos aerodromos mapa; do node tests/meteofox_4_smoke.mjs "$module" || exit 1; done
  node tests/meteofox_meteograma_skewt.mjs || exit 1
  node tests/meteofox_skewt_responsive.mjs || exit 1
  node tests/meteofox_domain_point.mjs || exit 1
done
```

### Pendências antes de ativar o domínio

1. Teste físico de atualização por cima da instalação efetivamente distribuída: confirmar application ID, certificado de assinatura e versionCode compatíveis. O APK debug de Actions não é garantia de atualização da versão distribuída. Se Android recusar a atualização, não desinstalar a instalação existente só para testar. Em ambiente isolado, verificar um manifesto/ciclo conhecido após redirect HTTPS e dados atualizados, e fallback offline. O teste em emulador comprovou arranque sem rede, não receção de dados após migração.
2. Os ensaios web usam fixtures e dados já guardados, não certificam a origem HTTPS real, a atualidade meteorológica ao vivo nem comportamento de uma rede/dispositivo físico. Confirmar a base atual da main antes da integração e repetir a validação necessária sem iniciar recolhas adicionais. O PR continua em rascunho.
3. Apenas após autorização explícita: ativação em DNS/Pages/HTTPS, preservando email e outros registos, verificação do domínio e do redirect antigo, APK compatível distribuído previamente, verificação de dados atualizados e plano de reversão. Não foi alterada a produção.


## Decisão e ensaio dos workflows — 24/12/2026, 15:06 UTC

Decisão do utilizador: manter a migração inicial por domínio personalizado direto no GitHub Pages existente. O funcionamento do meteofox.pt tem prioridade; não criar proxy, segundo canal de publicação, sincronização entre alojamentos, ou recolhas meteorológicas duplicadas. Não exigir uma atualização do APK para aprovar o site. O APK que já está instalado é uma questão de compatibilidade independente: o código anterior consulta o URL `github.io/MeteoFox` e não segue redirecionamentos HTTP. Não é possível garantir a atualização dos seus dados após um redirect desse URL sem testar a instalação existente; não tratar a validação do novo APK como um requisito para ativar o site. A correção Android do PR pode conservar-se como preparação para uma futura distribuição, sem a impor aos utilizadores.

### Auditoria de acesso após mudança do domínio

A mudança de domínio em Settings > Pages não altera triggers, schedules, branches, tokens, produtores ou fontes. Pode, porém, mudar o URL usado para ler artefactos publicados. No estado verificado da `main` (`8fe43f693c6147fa7e07226f4ca0feadb850aede`), quatro commits após a base inicial alteraram apenas JSON de avisos, aviação e horários de satélite. Os clientes de publicação continuam iguais. O URL antigo aparece em sete módulos operacionais Python (`check_published_assets`, `ecmwf_watchdog`, `ifs_publish_guard`, `meteofox_quality`, `publish_vis_europe`, `test_model_multifield_series`, `validate_pages_assets`), dois workflows (`meteofox_site`, `meteofox_labs_live`) e testes de desempenho. Usam `urllib.request.urlopen`, `requests` ou navegação Playwright; ao contrário do APK antigo, seguem redirects HTTP dos GET normais. Não substituir fontes de dados meteorológicos ou chaves de acesso.

- **Baseline público antes da ativação:** seis GET de metadados (sem obter GRIB/grelhas meteorológicas) devolveram HTTP 200 no endereço existente: `meteofox_ecmwf_manifest.json` (schema 1, 06Z), `forecast_products_status.json`, `produtos_area_b/manifest.json` (schema 2, 06Z), `forecast_A_rain_index.json` (29 prazos, 06Z), e os manifestos VIS simulado e visibilidade europeia (29 prazos cada, 06Z). Estado público observado às 15:05 UTC; os produtores continuaram independentemente. Não constitui validação dos futuros URLs reais.
- **Ensaio isolado de redirecionamento:** `tests/test_custom_domain_workflows.py` (5 testes, todos passaram em 4,190 s). Dois servidores HTTPS loopback com certificado temporário explicitamente confiado só no teste. Simulação de 301/302/307/308, com preservação de caminho e query, chamadas aos leitores reais IFS e verificação de todos os recursos estáticos obrigatórios, reutilização IFS através de requests e conservação de VIS. Executada a secção de leitura/cópia do workflow site e o script de QA Labs sobre fixtures locais, sem executar deploy ou workflow. As proteções recusam o manifesto ausente/inválido e uma regressão de ciclo. A seguir, repetidos 10 testes do watchdog e 5 testes da guarda de publicação; todos passaram. Nenhuma recolha meteorológica ou alteração operacional.
- Para repetir: `PYTHONPATH=.:scripts:tests python -m unittest discover -s tests -p test_custom_domain_workflows.py -v` com dependências já utilizadas pelos testes ECMWF, Pillow/SciPy/requests, ecCodes e OpenSSL instalados.

### Preparação DNS e janela de ativação (sem alterações efetuadas)

Consulta pública a 24/12 pelas 15:07 UTC, não é uma exportação integral da zona Amen. Registos observados e TTL 900 s na zona: A apex `81.88.57.70`; www CNAME `onstatic-pt.setupdns.net.`; MX `10 mail-pt.securemail.pro.`; SPF TXT `v=spf1 include:spf.webapps.net ~all`; DMARC TXT `v=DMARC1; p=none;`; NS `ns1.amenworld.com.` e `ns2.amenworld.com.`. Sem AAAA apex/CAA observados. Preservar todos os registos de email e restantes TXT/NS, obter o estado completo antes de escrever. A verificação TXT de propriedade do GitHub é gerada pelo próprio GitHub; não inventar o valor.

**Condição de sucesso:** manter uma só publicação. Antes de ativar, verificar domínio/Pages, configuração e plano de reversão, e confirmar que a base da main não contém mudanças de interface ou produtores não testadas. A ativação DNS/Pages/HTTPS requer autorização explícita. Depois, verificar TLS apex/www, 200 e conteúdo correto dos endpoints do novo site, redirecionamentos do antigo preservando caminhos/queries, todos os produtos e o próximo ciclo normal, sem disparar manualmente coletores nem desativar guardas. Se DNS/TLS estiver em propagação, os consumidores podem falhar temporariamente e a guarda pode reter a última versão em vez de publicar dados regressivos; não contornar essa proteção. Só declarar sucesso após uma publicação normal e verificação dos produtos, e reverter a configuração se a transição falhar. O APK instalado pode necessitar de uma resolução separada caso não aceite o redirect; não comprometer o site para o manter.
