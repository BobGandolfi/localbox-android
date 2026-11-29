# LocalBox Android App (`app.localbox.baiedellevante`)

Progetto standalone per generare l'app Android installabile (`.apk` scaricabile direttamente dal sito) dell'ecosistema **LocalBox — Baie del Levante**, mantenendo completamente separati e intatti i progetti web live (`Public Test Sentieri`, `Public Test Proloco`, `Public Test Hub`).

## Architettura

- **Shell web modulare (`www/`)**: HTML5, CSS3 e Vanilla JS zero-dipendenze con:
  - Switcher sempre visibile e immediato tra **Sentieri** (`https://sentieri.localbox.app`) e **InfoPoint** (`https://infopoint.localbox.app`), con iframe persistenti per cambi istantanei senza perdere la posizione sulla mappa.
  - Sincronizzazione lingua centralizzata (`?lang=it` / `?lang=en`) persistita in `localStorage`.
  - Slot già predisposto per il terzo modulo **Hub** (`https://hub.localbox.app`), attualmente disattivato (`enabled: false`).
  - Gestione stato offline, timeout di caricamento e tasto fisico *Indietro* di Android.
- **Capacitor Android (`android/`)**:
  - `appId`: `app.localbox.baiedellevante`
  - `appName`: `LocalBox`
  - Permessi di rete (`INTERNET`, `ACCESS_NETWORK_STATE`) e geolocalizzazione (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`) per le mappe escursionistiche.
  - Gestione coerente link interni/esterni in `MainActivity.java` (`LocalBoxWebViewClient`):
    - I domini `sentieri.localbox.app`, `infopoint.localbox.app` e il futuro `hub.localbox.app` restano nella WebView dell'app (sincronizzando lo switcher anche sui pulsanti cross-modulo).
    - I link esterni (es. Trenitalia, Google Maps, `tel:`, `mailto:`, `geo:`) si aprono regolarmente nel browser di sistema o nell'app nativa dedicata.
- **Icona adattiva e Splash (`resources/`)**:
  - Sorgenti vettoriali in `resources/source/` renderizzate in `resources/*.png` con margine di sicurezza conforme alle specifiche Android Adaptive Icon (safe zone `66dp / 108dp`) e convertite in tutte le densità Android (`mipmap-*`, `mipmap-anydpi-v26`, `drawable*`).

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

## Requisiti per compilare l'.apk

- **Node.js** 22+
- **JDK 21** e **Android SDK** (installabili tramite Android Studio) con `ANDROID_HOME` configurato.
- Per la distribuzione pubblica dal sito, firmare l'APK release con il proprio keystore (es. tramite Android Studio *Build > Generate Signed App Bundle or APK* oppure configurando `signingConfigs` in `android/app/build.gradle` tramite un file locale `keystore.properties`, già escluso da `.gitignore`).

## Collegamento al repository GitHub dedicato

```bash
git remote add origin https://github.com/<utente>/<repo-localbox-android>.git
git push -u origin main
```
