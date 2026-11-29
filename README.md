# LocalBox Android App (`app.localbox.baiedellevante`)

Progetto standalone per generare l'app Android installabile (`.apk` scaricabile direttamente dal sito) dell'ecosistema **LocalBox — Baie del Levante**, mantenendo completamente separati e intatti i progetti web live (`Public Test Sentieri`, `Public Test Proloco`, `Public Test Hub`).

## Download diretto Android (`.apk`)

> **Scarica subito l'ultima versione di LocalBox per Android:**  
> **[https://github.com/BobGandolfi/localbox-android/releases/latest/download/LocalBox.apk](https://github.com/BobGandolfi/localbox-android/releases/latest/download/LocalBox.apk)**

1. Apri il link diretto dal telefono Android per scaricare subito `LocalBox.apk` (nessun file `.zip` da estrarre).
2. Tocca il file `LocalBox.apk` scaricato per avviare l'installazione.
3. Se richiesto da Android, abilita temporaneamente *"Installa app sconosciute"* per il browser utilizzato.

Il link sopra punta sempre alla release `latest`, aggiornata automaticamente ad ogni `push` sul branch `main`.

## Architettura

- **Contenitore web invisibile a schermo intero (`www/`)**: HTML5, CSS3 e Vanilla JS zero-dipendenze senza barre superiori o controlli duplicati (`100vw / 100dvh` con rispetto delle sole `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)`):
  - Iframe persistenti per **Sentieri** (`https://sentieri.localbox.app`) e **InfoPoint** (`https://infopoint.localbox.app`), con switch guidato esclusivamente dai pulsanti/FAB già presenti dentro le web app e sincronizzazione automatica del parametro `?lang=`.
  - Slot già predisposto per il terzo modulo **Hub** (`https://hub.localbox.app`), attualmente disattivato (`enabled: false`).
  - Gestione stato offline e tasto fisico *Indietro* di Android.
- **Capacitor Android (`android/`)**:
  - `appId`: `app.localbox.baiedellevante`
  - `appName`: `LocalBox`
  - Permessi di rete (`INTERNET`, `ACCESS_NETWORK_STATE`) e geolocalizzazione (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`) per le mappe escursionistiche.
  - Gestione coerente link interni/esterni in `MainActivity.java` (`LocalBoxWebViewClient` + `LocalBoxNative`):
    - I domini `sentieri.localbox.app`, `infopoint.localbox.app` e il futuro `hub.localbox.app` restano nella WebView dell'app, intercettando i pulsanti cross-modulo per attivare l'iframe corrispondente con il parametro `?lang=` preservato.
    - I link esterni (es. Trenitalia, Google Maps, `tel:`, `mailto:`, `geo:`) si aprono regolarmente nel browser di sistema o nell'app nativa dedicata.
- **Icona adattiva e Splash (`resources/`)**:
  - Basati direttamente sul logo originale `resources/source/LocalBoxSentieriLogo.svg` (copiato da `Public Test Sentieri/images/LocalBoxSentieriLogo.svg`), adattato con margine di sicurezza Android Adaptive Icon (`66dp / 108dp`) e convertito in tutte le densità Android (`mipmap-*`, `mipmap-anydpi-v26`, `drawable*`).

## Attivazione futura del modulo Hub

Per attivare `https://hub.localbox.app` in futuro senza modificare l'architettura:

1. Apri [`www/js/modules.config.js`](www/js/modules.config.js).
2. Nella voce `id: 'hub'`, cambia `enabled: false` in `enabled: true`.
3. Esegui `npm run sync` e ricompila l'`.apk`.

## Script NPM

| Comando | Descrizione |
| --- | --- |
| `npm run check` | Verifica la sintassi di tutti i file JS/MJS (`node --check`) e JSON |
| `npm run assets` | Rigenera i PNG da `resources/source/*.svg` e tutte le icone/splash Android |
| `npm run copy` | Copia i file della shell `www/` nel progetto Android |
| `npm run sync` | Sincronizza web shell e plugin Capacitor con `android/` |
| `npm run open:android` | Apre il progetto `android/` in Android Studio |
| `npm run build:apk` | Sincronizza e compila l'APK debug (`android/app/build/outputs/apk/debug/app-debug.apk`) |
| `npm run apk:release` | Sincronizza e compila l'APK release (`android/app/build/outputs/apk/release/`) |

## Build automatica in cloud (GitHub Actions) e GitHub Releases

Ogni `push` sul branch `main` (o avvio manuale tramite **Run workflow**) compila automaticamente l'app Android in cloud tramite [.github/workflows/build-apk.yml](.github/workflows/build-apk.yml), pubblica `LocalBox.apk` nella release con tag fisso **`latest`** e carica anche l'artifact **`LocalBox-Android-APK`** nella scheda **Actions**.

### Download diretto (consigliato)

- **[https://github.com/BobGandolfi/localbox-android/releases/latest/download/LocalBox.apk](https://github.com/BobGandolfi/localbox-android/releases/latest/download/LocalBox.apk)**

### Download alternativo dalla scheda Actions

1. Apri **[BobGandolfi/localbox-android](https://github.com/BobGandolfi/localbox-android)** e vai nella scheda **Actions**.
2. Seleziona l'ultima esecuzione completata con successo di **Build LocalBox Android APK**.
3. Nella sezione **Artifacts** in fondo alla pagina, scarica **`LocalBox-Android-APK`**.

### Come preparare in futuro l'APK Release firmato in CI

Per distribuire una versione release firmata dal sito ufficiale, genera un keystore locale (`keytool -genkeypair ...`), convertilo in Base64 (`base64 -i localbox-release.keystore | pbcopy`) e aggiungi questi 4 **Repository Secrets** su GitHub (*Settings > Secrets and variables > Actions*):

- `ANDROID_KEYSTORE_BASE64`: file `.keystore` codificato in Base64
- `ANDROID_KEYSTORE_PASSWORD`: password del keystore
- `ANDROID_KEY_ALIAS`: alias della chiave
- `ANDROID_KEY_PASSWORD`: password della chiave

Successivamente potrai configurare `signingConfigs.release` in `android/app/build.gradle` leggendo tali variabili d'ambiente nel job GitHub Actions prima di `./gradlew assembleRelease`.

## Requisiti per compilare l'.apk in locale

- **Node.js** 22+
- **JDK 21** e **Android SDK** (installabili tramite Android Studio) con `ANDROID_HOME` configurato.
- Per la distribuzione pubblica dal sito, firmare l'APK release con il proprio keystore (es. tramite Android Studio *Build > Generate Signed App Bundle or APK* oppure configurando `signingConfigs` in `android/app/build.gradle` tramite un file locale `keystore.properties`, già escluso da `.gitignore`).

## Repository GitHub collegato

- Remote `origin`: `https://github.com/BobGandolfi/localbox-android.git` (`main`)
