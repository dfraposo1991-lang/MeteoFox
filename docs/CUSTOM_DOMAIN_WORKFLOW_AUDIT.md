# Auditoria inicial de isolamento — 2026-12-23

Inspeção estática de nove workflows na branch experimental. Não foram executados testes nem workflows manualmente.

- gfs_hourly.yml: push main; publicação condicionada a main e não PR.
- meteofox_multimodel_recovery.yml: push main; guardas main.
- avisos_precipitacao.yml: testes PR separados; produção condicionada a main.
- meteofox_ecmwf.yml: push main, dispatch manual e deploy-pages; não executar experimentalmente.
- meteofox_site.yml: push main, dispatch manual, workflow_run e deploy-pages; verificar filtros de origem e ambiente antes de qualquer teste.
- meteofox_recover_pages.yml: dispatch manual e deploy-pages; não executar experimentalmente.
- meteofox_observacoes.yml: dispatch manual, git reset origin/main e push HEAD:main; não executar experimentalmente.
- meteofox_android.yml: push main/integration visual, dispatch e upload de artefactos; verificar prepare.sh antes de testar.
- meteofox_model_run_watch_supervisor.yml: permissões de leitura; não executar para esta migração.

Próximo passo: auditar restantes workflows e triggers, incluindo workflow_run; criar testes locais/isolados sem deploy, sem escrita em produção e sem recolha meteorológica. Inspecionar caminhos frontend e APK, Cloudflare CORS. Não alterar DNS ou main. A captura da Amen confirma editor de zona DNS; valores atuais truncados, obter cópia integral antes da ativação. Preservar NS, SOA, MX, SPF, DMARC, DNSSEC e restantes registos salvo dependência comprovada.
