# MeteoFox.pt — ponto de retoma (23 dezembro 2026)
> Atualização de 24/12. Consultar primeiro [os resultados e pendências](CUSTOM_DOMAIN_HANDOVER.md). O estado abaixo é histórico.

## Começar aqui
Branch: `test/custom-domain-meteofox-pt`. Objetivo: domínio meteofox.pt na Amen.pt, mantendo GitHub Pages, infraestrutura meteorológica e Cloudflare atuais. A main pode continuar a evoluir independentemente. Sincronizar cuidadosamente com main antes de implementar e repetir validações.

## Documentação existente
- [Plano e regras](CUSTOM_DOMAIN_HANDOVER.md)
- [Auditoria workflows](CUSTOM_DOMAIN_WORKFLOW_AUDIT.md)
- [Auditoria URLs](CUSTOM_DOMAIN_URL_AUDIT.md)
- [Auditoria Cloudflare](CUSTOM_DOMAIN_CLOUDFLARE_AUDIT.md)
- [Auditoria Android](CUSTOM_DOMAIN_ANDROID_AUDIT.md)

## Estado confirmado
- Branch criada; apenas commits de documentação. Sem PR, alteração main, DNS, Pages, Worker ou código operacional; nenhum workflow disparado manualmente nem recolha meteorológica adicional.
- Amen.pt: acesso ao editor DNS confirmado por capturas; valores truncados. Obter cópia integral antes de alterar. Preservar NS/SOA/MX/SPF/DMARC/DNSSEC e restantes registos não relacionados.
- Nove workflows auditados inicialmente. GFS horário, recuperação multimodelo e avisos têm guardas main para produção. ECMWF, site e recuperação Pages têm deploy; METAR pode escrever diretamente na main. Não executar workflows operacionais na branch. Auditoria restante incompleta por limite de consultas; não assumir isolamento total, especialmente workflow_run.
- Doze ficheiros frontend/Android analisados preliminarmente: sem referências github.io encontradas nesses ficheiros. URLs raw.githubusercontent.com são fontes de dados e não devem ser substituídas automaticamente. Falta inventário integral de caminhos absolutos/dinâmicos e assets gerados.
- Cloudflare: frontend consulta diretamente public-snapshot em workers.dev; código do Worker público usa Access-Control-Allow-Origin: *. Não se prevê alteração do Worker ou DNS Cloudflare. Confirmar serviço efetivamente publicado com Origin https://meteofox.pt e https://www.meteofox.pt; testar fallback GitHub. Não alargar endpoints privados.
- APK: android-app/native/MainActivity.java fixa FORECAST_SITE no endereço github.io/MeteoFox e desativa redirecionamentos HTTP. Risco de dados desatualizados em APK antigos após ativação. Preparar atualização compatível com ambos os domínios antes da migração, com redirecionamentos HTTPS limitados a hosts autorizados, limite de saltos, preservação query, timeout e fallback. Testar versões antigas e novas; não assumir que instalações antigas funcionarão.
- Widget: pesquisa recursiva de nomes widget/appwidget/remoteviews sem resultados na branch experimental, feature/android-v1 e feature/android-v2; único repositório acessível do proprietário é MeteoFox. Procurar outras branches, nomes alternativos e código local do utilizador. Compatibilidade não confirmada.

## Ordem de retoma no Codex
1. Ler estes seis documentos, comparar branch com main atual e sincronizar sem perder alterações recentes.
2. Completar auditoria de triggers e publicação; preparar ambiente local/isolado sem deploy, escrita em produção ou recolha meteorológica.
3. Localizar Widget e avaliar APK instalado; implementar correção Android e compatibilidade frontend apenas se necessária.
4. Testar site em / e /MeteoFox/, assets, Cloudflare CORS e fallback, APK/widget e redirecionamentos. Reutilizar dados existentes.
5. Regressão: IFS 0,25 antecipado e 0,1 completo, áreas A/B, AIFS/GFS/ICON independentes, 112 grelhas precipitação e cursor/previsão pontual, AUTO V16D, OPERA numérico e MTG LI independentes nos quatro cenários, RainViewer, METAR/SPECI/TAF/SYNOP, satélite, FIR, meteogramas, Skew-T/hodógrafo, Fox Verified, cartas sinóticas apenas 00Z/12Z.
6. Preparar PR com evidências e plano de rollback; não integrar main nem alterar DNS/Pages sem autorização explícita. Avaliar distribuição do APK atualizado antes de ativar domínio.
7. Após autorização: verificar domínio GitHub por TXT, configurar custom domain Pages e DNS Amen (A apex 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153; www CNAME dfraposo1991-lang.github.io), confirmar requisitos atuais, HTTPS e redirecionamentos. Validar produção e rollback se necessário.

Nenhum teste funcional foi executado nesta fase. Não retomar monitorização recorrente do GitHub. Este documento é o ponto de entrada para continuidade noutra sessão/conta.
