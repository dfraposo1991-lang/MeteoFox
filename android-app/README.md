# MeteoFox para Android

A partir da versão estável 1.0.3 (código 4), o Android abre `https://meteofox.pt/mapa.html` numa WebView interna normal, sem expor uma ponte Capacitor ao site. Os recursos de interface em linha são os mesmos do portal. Uma atividade local separada é a reserva quando a ligação falha; não promete previsões atualizadas sem rede. O código nativo de 1.0.3 é o que foi ensaiado e assinado pelo proprietário. A edição instalada continua a receber alterações do site sem um novo APK. A localização automática da Síntese requer a nova permissão nativa de primeiro plano (candidato 1.0.4/c5); o sistema Android permite escolher localização aproximada ou precisa. Só a origem HTTPS meteofox.pt, na Síntese, pode pedir localização, sem permissão em segundo plano ou concessão a iframes externos. A recusa não impede o uso de outras localidades.

## Compilar e testar

Requer Node.js 22 ou posterior, JDK 21, Android SDK 36 com build-tools 36.0.0, Python 3, CairoSVG e Pillow.

```sh
cd android-app
npm ci
python3 -m pip install CairoSVG Pillow
bash test_live_navigation.sh
bash test_direct_update.sh
bash prepare.sh
(cd android && ./gradlew assembleDebug)
```

A edição de teste tem sempre `pt.meteofox.visual` e instala em paralelo, sem apresentar ofertas de atualização da edição pública. O workflow **MeteoFox | APK de teste** mantém o pacote de testes; a preparação é repetível, preservando a atividade interna não exportada. Para ensaios completos em Android 16, usar o workflow **MeteoFox | Validar Android em linha** num ramo `integration/android-*` ou via `workflow_dispatch`. Este ensaio usa uma assinatura descartável apenas dentro do emulador, não publica nem guarda esse APK assinado. A validação original da atualização 1.0.1 → 1.0.2 → 1.0.3 encontra-se em [51847165381](https://github.com/dfraposo1991-lang/MeteoFox/actions/runs/51847165381) e o código de referência na tag `android-stable`.

## Preparar uma futura versão para distribuição direta

A release pública atual é [android-stable](https://github.com/dfraposo1991-lang/MeteoFox/releases/tag/android-stable), `pt.meteofox.app`, 1.0.3, código 4, SHA-256 do certificado público `cc896e87a33ee2c81c1aec94b8f86bcb98862d7feea1602473f9575c592bef05`. A chave privada e respetiva palavra-passe ficam sempre sob controlo do Diogo, fora do GitHub e do chat. **O merge deste código não altera o APK publicado.**

Quando houver alteração nativa real, escolher uma versão e um código superiores a TODOS os publicados e validar primeiro no emulador. Usar o workflow de validação, em `main`, com entradas `version_name`, `version_code` e `prepare_unsigned=true` apenas quando se pretender preparar uma entrega para o proprietário. O workflow verifica a versão publicada, compila e ensaia; disponibiliza apenas um artefacto não assinado com SHA-256, nunca um asset na release. Alternativamente, compilação local (o exemplo 1.0.4/c5 é só ilustrativo, verificar os valores atuais):

```sh
METEOFOX_VERSION_NAME=1.0.4 METEOFOX_VERSION_CODE=5 bash build_live_unsigned.sh
```

O APK não assinado em `owner-signing-output/` não se distribui aos utilizadores. O script mantém o identificador, valida as propriedades do binário, alinha o ZIP e restaura a configuração de teste. Assinar localmente com a chave existente `meteofox-app`, validar `apksigner verify --verbose --print-certs`, confirmar a impressão digital acima, comparar os conteúdos não assinados e testar o update sobre a app operacional sem a desinstalar. A publicação requer autorização do Diogo; adicionar um novo asset canónico `MeteoFox-X.Y.Z-cN.apk` à tag `android-stable`, nunca substituir os anteriores nem reutilizar códigos. Ver [DIRECT_UPDATE.md](DIRECT_UPDATE.md). Não há Play Store nem publicação automatizada de APK no fluxo meteorológico.
