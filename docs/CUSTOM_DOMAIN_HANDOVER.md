# MeteoFox — migração para meteofox.pt
Data: 2026-12-23. Estado: branch criada a partir de main; implementação e testes pendentes.
## Objetivo
Associar meteofox.pt (Amen.pt) ao GitHub Pages existente, sem migração de alojamento. Manter www e redirecionamento do endereço antigo, HTTPS, site, APK e widget.
## Regras obrigatórias
Não integrar na main sem autorização explícita. Não alterar DNS ou configuração Pages durante testes. Não descarregar novamente dados meteorológicos existentes, duplicar workflows ou alterar recolha/publicação operacional. Antes de novos commits, inspecionar triggers push/PR dos workflows e garantir isolamento. Não guardar credenciais. Sincronizar alterações recentes da main de forma controlada, sem perder trabalho experimental.
## Implementação pendente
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
## Estado confirmado
- Branch experimental criada.
- Plano documentado.
- Auditoria, alterações de código, testes, PR, DNS e ativação ainda não realizados.
