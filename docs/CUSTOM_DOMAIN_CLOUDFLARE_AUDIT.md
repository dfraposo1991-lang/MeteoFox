# Cloudflare e domínio personalizado — 2026-12-23

Inspeção estática da branch experimental.

- meteofox_aviation_snapshot.js consulta diretamente https://meteofox-aviationtion.dfraposo1991.workers.dev/api/aviation/public-snapshot, com timeout de 4500 ms e validação de revisão 2 e idade inferior a 600000 ms.
- cloudflare/aviation/worker.js, linha 153: Access-Control-Allow-Origin: * no snapshot público; linha 538 encaminha o endpoint para publicAviationSnapshot.
- Existe uma política distinta para outro endpoint restrito a localhost (linhas 542–551); não alargar permissões nem alterar endpoints privados.
- Não se prevê alteração ao Worker público, DNS Cloudflare ou endereço workers.dev para migração. Amen.pt mantém DNS e GitHub Pages mantém alojamento.
- Pendente: validar resposta real do serviço publicado com Origin https://meteofox.pt e https://www.meteofox.pt, sem credenciais, e testar fallback GitHub no navegador. Auditar outros endpoints Cloudflare usados pelo frontend e código nativo.
- Não houve deploy, execução de workflows, alteração de código operacional ou DNS. Resultado estático, não confirmação de configuração live.
