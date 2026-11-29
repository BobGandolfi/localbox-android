/**
 * LocalBox Android Shell - Modular Registry & Configuration
 *
 * Per attivare un modulo predisposto (es. "hub"), e sufficiente impostare
 * `enabled: true`: lo switcher, il routing interno e la sincronizzazione lingua
 * si aggiornano automaticamente senza modifiche all'architettura.
 */
(function (global) {
  'use strict';

  global.LOCALBOX_CONFIG = Object.freeze({
    appName: 'LocalBox',
    appSubtitle: 'Baie del Levante',
    defaultModuleId: 'sentieri',
    defaultLang: 'it',
    supportedLangs: Object.freeze(['it', 'en']),
    storageKeys: Object.freeze({
      lang: 'localbox.shell.lang',
      lastModule: 'localbox.shell.lastModule'
    }),
    /**
     * Domini considerati interni all'ecosistema LocalBox.
     * La navigazione verso questi host resta dentro la WebView/shell dell'app.
     * Deve rimanere allineata con `capacitor.config.json` e `MainActivity.java`.
     */
    internalHosts: Object.freeze([
      'sentieri.localbox.app',
      'infopoint.localbox.app',
      'hub.localbox.app'
    ]),
    loadTimeoutMs: 12000,
    modules: Object.freeze([
      Object.freeze({
        id: 'sentieri',
        enabled: true,
        baseUrl: 'https://sentieri.localbox.app',
        accentColor: '#8A9A5B',
        accentDarkColor: '#6D7C45',
        icon: 'trails',
        labels: Object.freeze({
          it: 'Sentieri',
          en: 'Trails'
        }),
        descriptions: Object.freeze({
          it: 'Mappa escursionistica delle Baie del Levante',
          en: 'Baie del Levante hiking trail map'
        })
      }),
      Object.freeze({
        id: 'infopoint',
        enabled: true,
        baseUrl: 'https://infopoint.localbox.app',
        accentColor: '#1B7FA7',
        accentDarkColor: '#146282',
        icon: 'infopoint',
        labels: Object.freeze({
          it: 'InfoPoint',
          en: 'InfoPoint'
        }),
        descriptions: Object.freeze({
          it: 'Eventi, sagre e informazioni in tempo reale',
          en: 'Live events, festivals and local info'
        })
      }),
      Object.freeze({
        id: 'hub',
        enabled: false, // Slot predisposto per il futuro modulo Hub: impostare true per attivarlo
        baseUrl: 'https://hub.localbox.app',
        accentColor: '#D98A2B',
        accentDarkColor: '#B56F1C',
        icon: 'hub',
        labels: Object.freeze({
          it: 'Hub',
          en: 'Hub'
        }),
        descriptions: Object.freeze({
          it: 'Hub centrale ecosistema LocalBox',
          en: 'LocalBox ecosystem central hub'
        })
      })
    ]),
    i18n: Object.freeze({
      it: Object.freeze({
        switcherLabel: 'Moduli LocalBox',
        langLabel: 'Seleziona lingua',
        reloadLabel: 'Ricarica modulo corrente',
        loadingPrefix: 'Caricamento',
        offlineTitle: 'Connessione assente',
        offlineBody: 'Verifica la connessione dati o Wi-Fi per caricare i contenuti aggiornati di LocalBox.',
        timeoutTitle: 'Caricamento lento',
        timeoutBody: 'Il modulo sta impiegando piu tempo del previsto. Puoi attendere o riprovare.',
        retryButton: 'Riprova',
        continueWaiting: 'Continua ad attendere'
      }),
      en: Object.freeze({
        switcherLabel: 'LocalBox modules',
        langLabel: 'Select language',
        reloadLabel: 'Reload current module',
        loadingPrefix: 'Loading',
        offlineTitle: 'No internet connection',
        offlineBody: 'Check your mobile data or Wi-Fi connection to load live LocalBox content.',
        timeoutTitle: 'Slow connection',
        timeoutBody: 'This module is taking longer than expected. You can keep waiting or retry.',
        retryButton: 'Retry',
        continueWaiting: 'Keep waiting'
      })
    })
  });
})(window);
