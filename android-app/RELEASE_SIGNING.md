# Assinatura Android estável (preparação)

O APK de depuração recuperado em 25/12/2026 é a referência de funcionamento. O
certificado público desse APK tem SHA-256
`cba86a169e7f7dcbda5781fdfd7499d818b73e2fecc052ebbb6f951601774942`
(Android Debug). Não reutilizar essa chave de depuração numa edição de distribuição:
a chave privada do runner não foi guardada. Uma edição assinada com outra chave
não atualiza esse pacote instalado mantendo os dados. Não desinstalar o teste
antes de confirmar a instalação e a estratégia de migração.

## Identidade e chaves

- Diogo escolheu a edição definitiva em paralelo. O ID de teste permanece
  `pt.meteofox.visual`; a edição release usa `pt.meteofox.app` (proposto para
  a marca meteofox.pt; a disponibilidade/inscrição na Play Console só se
  confirma no registo). O namespace Java mantém-se inalterado. Não alterar
  o identificador de uma edição distribuída.
- Para continuidade entre APK direto e Google Play, a chave de assinatura da
  aplicação deve ser a mesma usada pelo Play App Signing. Se a distribuição
  direta preceder a Play Store, conservar uma chave própria segura e configurar
  o Play App Signing com essa chave, em vez de escolher uma chave diferente.
- Separar a chave de assinatura do APK da chave de upload para a Play Store
  (AAB). O Google assina os APKs de distribuição com a chave da aplicação.
- Se o primeiro lançamento for exclusivamente na Play Store, a chave de
  assinatura gerida pelo Google e uma chave de upload local também são opção.
  Nesse caso, um APK direto assinado pela chave de upload não é equivalente à
  edição da Play Store.
- O APK de teste atual continua disponível, sem alterações de assinatura.
  Não se pretende recuperar a chave privada de depuração do runner.

Documentação oficial:
[Assinar a aplicação](https://developer.android.com/studio/publish/app-signing)
e [Regras de atualizações Android](https://developer.android.com/google/play/app-updates).

## Preparar a chave (computador de confiança)

Só depois de a estratégia de identificação e custódia ser confirmada. Gerar as
chaves num dispositivo controlado pelo proprietário, com palavras-passe fortes
e cópias de segurança cifradas, fora do repositório, da pasta do projeto,
de mensagens e de artefactos do GitHub. Não gerar uma chave definitiva num runner
temporário.

Exemplo de criação interativa de uma chave PKCS12 nova, com alias
`meteofox-app`, num caminho privado escolhido pelo proprietário (não executar
para substituir uma chave existente):

```sh
keytool -genkeypair -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 10000 \
  -alias meteofox-app -keystore /CAMINHO_PRIVADO/meteofox-app.p12
```

O `keytool` pede a palavra-passe sem a colocar na linha de comandos. Guardar a
impressão digital pública SHA-256 de forma durável:

```sh
keytool -list -v -alias meteofox-app -keystore /CAMINHO_PRIVADO/meteofox-app.p12
```

A chave de upload, caso seja escolhida, é outra entrada/ficheiro, com outra
impressão digital. Não enviar chaves nem palavras-passe por chat.

## Compilação manual, sem segredos no Git

O script `build_release.sh` utiliza a interface e os recursos do mesmo checkout.
A configuração Gradle é temporária; o workflow de APK de teste e os processos
meteorológicos continuam inalterados. O script recusa chaves ausentes,
certificados diferentes e códigos de versão inválidos. Requer as dependências
do README (JDK completo, Node, Android SDK 36 e build-tools 36.0.0). Instalar
as dependências Node e Python conforme esse ficheiro.

Definir variáveis no terminal seguro, usando a impressão digital previamente
registada e introduzindo as palavras-passe de modo interativo:

```sh
export METEOFOX_KEYSTORE=/CAMINHO_PRIVADO/meteofox-app.p12
export METEOFOX_KEY_ALIAS=meteofox-app
export METEOFOX_EXPECTED_CERT_SHA256=IMPRESSAO_DIGITAL_PUBLICA_SHA256
read -rs -p 'Palavra-passe do armazenamento: ' METEOFOX_STORE_PASSWORD; echo
read -rs -p 'Palavra-passe da chave: ' METEOFOX_KEY_PASSWORD; echo
export METEOFOX_STORE_PASSWORD METEOFOX_KEY_PASSWORD

cd android-app
bash build_release.sh --check-key
bash build_release.sh apk 2 1.0.1
unset METEOFOX_STORE_PASSWORD METEOFOX_KEY_PASSWORD
```

O exemplo de versão é a primeira passagem após a depuração (versionCode 1).
Para cada edição futura, usar um código superior ao último distribuído e
confirmar também o identificador. O script não consulta a Play Console.
Para AAB, usar `bash build_release.sh aab CODIGO VERSAO` com as credenciais e
impressão digital **da chave de upload**. Nunca usar segredos reais em testes
de código. Não publicar automaticamente. Validar o AAB e a compatibilidade
no canal de teste interno do Google Play quando a conta estiver preparada.

O resultado APK/AAB e SHA-256 ficam em `android-app/release-output/` (não
versionado). O APK é verificado pelo apksigner e aapt; o AAB pelo jarsigner, certificado e\nmanifesto Android compilado através de bundletool 1.18.3. Ambos devem incluir a configuração Capacitor da edição release,
com ID `pt.meteofox.app` e abertura em `/mapa.html`. Nenhuma distribuição ou upload é feito por este script.

## Próxima validação

1. Confirmar custódia e cópias antes de gerar chave; validar a disponibilidade
   do ID de release antes de o registar na Play Console.
2. Compilar primeira edição assinada com a chave escolhida; verificar
   certificado, versão, identificador e ausência de debug.
3. Instalar a edição release em paralelo, sem apagar a instalação funcional.
   Atualizações seguintes da edição definitiva devem manter ID e certificado.
   Os dados locais do APK de teste ficam no pacote de teste e não são apagados,
   mas não transitam automaticamente para o pacote definitivo.
4. Testar mapa, IFS/RUN recente, ferramentas nativas e navegação. Só depois
   preparar AAB e distribuição Play, sem alterar dados ou o site.

## Alternativa: GitHub Actions manual

O workflow `meteofox_android_release.yml` está preparado para execução manual
na branch principal, sem upload para a Play Store, sem execução automática em
push/PR, sem alterar os workflows meteorológicos ou o APK de teste. Deixar
desativado até serem configurados **dois ambientes protegidos** (revisão de
deployment pelo proprietário, restrição à branch main, e sem segredos em PRs):
`android-release-apk` (chave da aplicação) e `android-release-aab` (chave de
upload). Em cada ambiente, configurar os segredos

- `METEOFOX_KEYSTORE_B64` (conteúdo Base64 do ficheiro de chave; não é cifragem,
  tem de ser tratado como o próprio ficheiro secreto);
- `METEOFOX_STORE_PASSWORD`, `METEOFOX_KEY_ALIAS`, `METEOFOX_KEY_PASSWORD`;

e as variáveis públicas `METEOFOX_EXPECTED_CERT_SHA256` e, só quando o
ambiente estiver protegido e aprovado, `METEOFOX_RELEASE_ENABLED=true`. A chave
é materializada num ficheiro temporário fora do checkout e eliminado no fim
do job. O fingerprint é comparado antes de assinar e novamente no pacote final.
Nunca configurar a chave de produção como segredo de repositório global
sem restrições. Se não for possível garantir a proteção do ambiente, usar
a compilação local e não ativar o workflow.

## Validação do AAB e ensaio

Para compilar AAB localmente, obter o [bundletool 1.18.3 oficial](https://github.com/google/bundletool/releases/tag/1.18.3), definir `METEOFOX_BUNDLETOOL_JAR` com o caminho absoluto para o JAR, e confirmar o SHA-256 `a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29` (o script também recusa um hash diferente). O workflow manual obtém o mesmo JAR, antes de aceder às credenciais. Para o AAB, são validados ID, versionCode/versionName no manifesto compilado e não-depuração, além de estrutura, certificado e configuração Capacitor.

Ensaio em GitHub Actions [51814406019](https://github.com/dfraposo1991-lang/MeteoFox/actions/runs/51814406019), chave descartável: APK release v2 e AAB v3 compilados e validados; em Android 14/API34 ambos os IDs instalados, foreground correto e mapa sem apresentação automática; splits do AAB atualizam a edição release de v2 para v3 mantendo a edição de teste. A UI pode levar mais tempo no emulador; não confundir inicialização demorada com falha. Não é teste físico de release, nem verifica todos os dados de previsão ou publicação Google Play.
