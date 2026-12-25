# Auditoria preliminar de URLs — 2026-12-23

Inspeção estática de 12 ficheiros da branch experimental: index.html, mapa.html, avisos.html, meteofox_portal.js, meteofox_meteograma.js, meteofox_aviation_snapshot.js, meteofox_model_sources.js, meteofox_product_maps.js, android-app/prepare.sh, fox_verified.js, meteofox_grid.js, meteofox_satelite.js.

Não foram encontradas referências github.io nestes ficheiros pela pesquisa textual. Referências raw.githubusercontent.com em index.html, mapa.html, avisos.html e meteofox_satelite.js são fontes de dados e não devem ser substituídas automaticamente. index.html usa location.origin para validar mensagens entre frames; avisos.html usa location.origin para navegação. Preservar estas verificações e testar nos dois caminhos.

Limitações: pesquisa textual preliminar, não é teste funcional nem inventário completo de caminhos absolutos. Pendente: Cloudflare CORS/allowlists, código nativo APK/widget, restantes ficheiros e workflows, URLs construídas dinamicamente, caminhos raiz, assets gerados e configuração de deploy. Testar / e /MeteoFox/ com dados existentes e sem deploy operacional. Sincronizar main antes de implementar. Nenhum workflow executado, nenhum código operacional ou DNS alterado.
