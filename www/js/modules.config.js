/**
 * LocalBox Android Shell - Modular Registry & Configuration
 *
 * Contenitore trasparente a schermo intero: lo switch tra moduli avviene
 * esclusivamente tramite i pulsanti/FAB interni delle singole web app.
 * I colori di sistema sono allineati al pixel con gli header ufficiali delle PWA:
 * - Sentieri:  #8A9A5B (--accent-color / header verde oliva)
 * - InfoPoint: #1B7FA7 (--brand-header / header azzurro petrolio)
 * - Hub:       #133B4D (predisposto per attivazione futura)
 */
(function (global) {
  'use strict';

  global.LOCALBOX_CONFIG = Object.freeze({
    appName: 'LocalBox',
    defaultModuleId: 'sentieri',
    defaultLang: 'it',
    supportedLangs: Object.freeze(['it', 'en']),
    storageKeys: Object.freeze({
      lang: 'localbox.shell.lang'
    }),
    /**
     * Domini considerati interni all'ecosistema LocalBox.
     * Deve rimanere allineata con `capacitor.config.json` e `MainActivity.java`.
     */
    internalHosts: Object.freeze([
      'sentieri.localbox.app',
      'infopoint.localbox.app',
      'hub.localbox.app'
    ]),
    modules: Object.freeze([
      Object.freeze({
        id: 'sentieri',
        enabled: true,
        baseUrl: 'https://sentieri.localbox.app',
        systemBarColor: '#8A9A5B',
        statusBarColor: '#8A9A5B',
        navigationBarColor: '#8A9A5B',
        statusBarStyle: 'DARK'
      }),
      Object.freeze({
        id: 'infopoint',
        enabled: true,
        baseUrl: 'https://infopoint.localbox.app',
        systemBarColor: '#1B7FA7',
        statusBarColor: '#1B7FA7',
        navigationBarColor: '#1B7FA7',
        statusBarStyle: 'DARK'
      }),
      Object.freeze({
        id: 'hub',
        enabled: false, // Slot predisposto per il futuro modulo Hub: impostare true per attivarlo
        baseUrl: 'https://hub.localbox.app',
        systemBarColor: '#133B4D',
        statusBarColor: '#133B4D',
        navigationBarColor: '#133B4D',
        statusBarStyle: 'DARK'
      })
    ]),
    i18n: Object.freeze({
      it: Object.freeze({
        offlineTitle: 'Connessione assente',
        offlineBody: 'Verifica la connessione dati o Wi-Fi per caricare i contenuti di LocalBox.',
        retryButton: 'Riprova'
      }),
      en: Object.freeze({
        offlineTitle: 'No internet connection',
        offlineBody: 'Check your mobile data or Wi-Fi connection to load LocalBox content.',
        retryButton: 'Retry'
      })
    })
  });
})(window);
