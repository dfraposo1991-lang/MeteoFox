# MeteoFox para Android

O APK de teste instala-se em paralelo com o MeteoFox existente (`pt.meteofox.visual`). Abre no mapa interativo e empacota o portal HTML, o vídeo e os mesmos recursos de interface da versão web. As previsões e os dados meteorológicos continuam a usar as fontes em linha.

Requer Node.js 22 ou posterior, JDK 21, Android SDK 36 com as ferramentas de compilação 36.0.0, Python 3, CairoSVG e Pillow.

```sh
cd android-app
npm ci
python3 -m pip install cairoSVG pillow
bash prepare.sh
cd android
./gradlew assembleDebug
```

O APK fica em `android-app/android/app/build/outputs/apk/debug/app-debug.apk`. O fluxo **MeteoFox | APK de teste** disponibiliza o mesmo pacote como artefacto de compilação.
