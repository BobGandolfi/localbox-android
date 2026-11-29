/**
 * LocalBox Invisible Fullscreen Shell Controller (Vanilla JS, zero dependencies)
 *
 * - Nessun header, switcher o controllo duplicato visibile all'utente.
 * - Mantiene iframe persistenti per i moduli abilitati in LOCALBOX_CONFIG.
 * - Gestisce il passaggio tra moduli esclusivamente quando l'utente clicca i
 *   pulsanti/FAB interni delle web app (intercettati da MainActivity.java e
 *   instradati a window.LocalBoxShell.openInternalUrl con il parametro ?lang=).
 */
(function (global, doc) {
  'use strict';

  var config = global.LOCALBOX_CONFIG;
  if (!config || !Array.isArray(config.modules)) {
    throw new Error('LOCALBOX_CONFIG non trovato. Verificare caricamento di modules.config.js.');
  }

  var enabledModules = config.modules.filter(function (mod) {
    return Boolean(mod && mod.enabled);
  });

  if (enabledModules.length === 0) {
    throw new Error('Nessun modulo abilitato in LOCALBOX_CONFIG.modules.');
  }

  var state = {
    activeModuleId: null,
    lang: config.defaultLang,
    frames: Object.create(null), // moduleId -> { iframe, loaded, loadedLang, lastUrl }
    history: [],
    splashHidden: false
  };

  var dom = {
    stage: doc.getElementById('module-stage'),
    statusOverlay: doc.getElementById('status-overlay'),
    statusTitle: doc.getElementById('status-title'),
    statusBody: doc.getElementById('status-body'),
    retryBtn: doc.getElementById('retry-btn'),
    themeColorMeta: doc.querySelector('meta[name="theme-color"]')
  };

  function safeStorageGet(key) {
    try {
      return global.localStorage.getItem(key);
    } catch (_err) {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      global.localStorage.setItem(key, value);
    } catch (_err) {
      // Storage non disponibile: ignora silenziosamente.
    }
  }

  function normalizeLang(rawLang) {
    if (!rawLang || typeof rawLang !== 'string') {
      return null;
    }
    var shortCode = rawLang.trim().toLowerCase().split(/[-_]/)[0];
    return config.supportedLangs.indexOf(shortCode) !== -1 ? shortCode : null;
  }

  function resolveInitialLang() {
    var params = new URLSearchParams(global.location.search);
    var fromQuery = normalizeLang(params.get('lang'));
    if (fromQuery) {
      return fromQuery;
    }
    var fromStorage = normalizeLang(safeStorageGet(config.storageKeys.lang));
    if (fromStorage) {
      return fromStorage;
    }
    var fromBrowser = normalizeLang(global.navigator && global.navigator.language);
    return fromBrowser || config.defaultLang;
  }

  function getModuleById(moduleId) {
    for (var i = 0; i < enabledModules.length; i++) {
      if (enabledModules[i].id === moduleId) {
        return enabledModules[i];
      }
    }
    return null;
  }

  function getModuleByUrl(rawUrl) {
    try {
      var parsed = new URL(rawUrl);
      var host = parsed.hostname.toLowerCase();
      for (var i = 0; i < enabledModules.length; i++) {
        var modHost = new URL(enabledModules[i].baseUrl).hostname.toLowerCase();
        if (host === modHost) {
          return enabledModules[i];
        }
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  function getModuleHost(mod) {
    try {
      return new URL(mod.baseUrl).hostname.toLowerCase();
    } catch (_err) {
      return '';
    }
  }

  function resolveInitialModuleId() {
    var params = new URLSearchParams(global.location.search);
    var fromQuery = params.get('module');
    if (fromQuery && getModuleById(fromQuery)) {
      return fromQuery;
    }
    if (getModuleById(config.defaultModuleId)) {
      return config.defaultModuleId;
    }
    return enabledModules[0].id;
  }

  function buildModuleUrl(mod, lang, customUrl) {
    var target = new URL(customUrl || mod.baseUrl);
    if (!normalizeLang(target.searchParams.get('lang'))) {
      target.searchParams.set('lang', lang);
    }
    return target.toString();
  }

  function notifyNativeActiveHost(mod) {
    var host = getModuleHost(mod);
    if (global.LocalBoxNative && typeof global.LocalBoxNative.setActiveHost === 'function') {
      try {
        global.LocalBoxNative.setActiveHost(host);
      } catch (_err) {
        // Ignora fuori dal contesto Android WebView.
      }
    }
  }

  function hideNativeSplash() {
    if (state.splashHidden) {
      return;
    }
    state.splashHidden = true;
    var capPlugins = global.Capacitor && global.Capacitor.Plugins;
    if (capPlugins && capPlugins.SplashScreen && typeof capPlugins.SplashScreen.hide === 'function') {
      try {
        capPlugins.SplashScreen.hide();
      } catch (_err) {
        // Ignora su piattaforme senza SplashScreen.
      }
    }
  }

  function updateSystemBars(mod) {
    var color = mod.statusBarColor || '#8A9A5B';
    doc.documentElement.style.setProperty('--lb-accent', color);

    if (dom.themeColorMeta) {
      dom.themeColorMeta.setAttribute('content', color);
    }

    var capPlugins = global.Capacitor && global.Capacitor.Plugins;
    if (capPlugins && capPlugins.StatusBar) {
      try {
        capPlugins.StatusBar.setBackgroundColor({ color: color });
        capPlugins.StatusBar.setStyle({ style: mod.statusBarStyle || 'DARK' });
      } catch (_err) {
        // Ignora su browser desktop.
      }
    }
  }

  function showOfflineOverlay() {
    var strings = config.i18n[state.lang] || config.i18n[config.defaultLang];
    dom.statusTitle.textContent = strings.offlineTitle;
    dom.statusBody.textContent = strings.offlineBody;
    dom.retryBtn.textContent = strings.retryButton;
    dom.statusOverlay.hidden = false;
  }

  function hideOfflineOverlay() {
    dom.statusOverlay.hidden = true;
  }

  function ensureFrame(mod) {
    if (state.frames[mod.id]) {
      return state.frames[mod.id];
    }

    var iframe = doc.createElement('iframe');
    iframe.className = 'module-frame';
    iframe.id = 'module-frame-' + mod.id;
    iframe.dataset.moduleId = mod.id;
    iframe.title = mod.id;
    iframe.setAttribute(
      'allow',
      'geolocation; fullscreen; clipboard-read; clipboard-write; web-share'
    );
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');

    var entry = {
      iframe: iframe,
      loaded: false,
      loadedLang: null,
      lastUrl: null
    };

    iframe.addEventListener('load', function () {
      entry.loaded = true;
      if (state.activeModuleId === mod.id) {
        hideNativeSplash();
        if (global.navigator.onLine !== false) {
          hideOfflineOverlay();
        }
      }
    });

    iframe.addEventListener('error', function () {
      if (state.activeModuleId === mod.id) {
        hideNativeSplash();
        showOfflineOverlay();
      }
    });

    dom.stage.appendChild(iframe);
    state.frames[mod.id] = entry;
    return entry;
  }

  function showOnlyFrame(moduleId) {
    Object.keys(state.frames).forEach(function (id) {
      var frameEntry = state.frames[id];
      var active = id === moduleId;
      frameEntry.iframe.classList.toggle('is-active', active);
      frameEntry.iframe.setAttribute('aria-hidden', String(!active));
    });
  }

  function isSameRootUrl(urlA, urlB) {
    if (!urlA || !urlB) {
      return false;
    }
    try {
      var a = new URL(urlA);
      var b = new URL(urlB);
      var pathA = a.pathname.replace(/\/+$/, '') || '/';
      var pathB = b.pathname.replace(/\/+$/, '') || '/';
      return a.origin === b.origin && pathA === pathB && a.hash === b.hash;
    } catch (_err) {
      return urlA === urlB;
    }
  }

  function switchModule(moduleId, options) {
    var opts = options || {};
    var mod = getModuleById(moduleId);
    if (!mod) {
      return false;
    }

    var previousId = state.activeModuleId;
    var isModuleChange = previousId !== mod.id;

    if (isModuleChange && previousId && opts.pushHistory !== false) {
      state.history.push(previousId);
      if (state.history.length > 20) {
        state.history.shift();
      }
    }

    state.activeModuleId = mod.id;
    notifyNativeActiveHost(mod);
    updateSystemBars(mod);

    var entry = ensureFrame(mod);
    showOnlyFrame(mod.id);

    var targetUrl = buildModuleUrl(mod, state.lang, opts.customUrl);
    var hasCustomDeepLink =
      Boolean(opts.customUrl) && !isSameRootUrl(targetUrl, entry.lastUrl || mod.baseUrl);
    var needsLoad =
      Boolean(opts.forceReload) ||
      !entry.lastUrl ||
      entry.loadedLang !== state.lang ||
      hasCustomDeepLink;

    if (needsLoad) {
      if (global.navigator.onLine === false) {
        hideNativeSplash();
        showOfflineOverlay();
        return true;
      }
      hideOfflineOverlay();
      entry.loaded = false;
      entry.loadedLang = state.lang;
      entry.lastUrl = targetUrl;
      entry.iframe.src = targetUrl;
    } else if (global.navigator.onLine !== false) {
      hideOfflineOverlay();
    }

    return true;
  }

  function setLanguage(nextLang) {
    var normalized = normalizeLang(nextLang);
    if (!normalized) {
      return;
    }
    state.lang = normalized;
    doc.documentElement.lang = normalized;
    safeStorageSet(config.storageKeys.lang, normalized);
  }

  function reloadActiveModule() {
    var activeMod = getModuleById(state.activeModuleId);
    if (!activeMod) {
      return;
    }
    var entry = ensureFrame(activeMod);
    switchModule(activeMod.id, {
      customUrl: entry.lastUrl || activeMod.baseUrl,
      forceReload: true,
      pushHistory: false
    });
  }

  /**
   * Chiamato da MainActivity.java quando l'utente clicca un pulsante/FAB interno
   * verso un altro modulo LocalBox (es. Sentieri <-> InfoPoint <-> futuro Hub).
   * Preserva il parametro ?lang= dell'URL richiesto e attiva l'iframe corrispondente.
   */
  function openInternalUrl(rawUrl) {
    var targetMod = getModuleByUrl(rawUrl);
    if (!targetMod) {
      return false;
    }

    try {
      var parsed = new URL(rawUrl);
      var urlLang = normalizeLang(parsed.searchParams.get('lang'));
      if (urlLang) {
        setLanguage(urlLang);
      }
    } catch (_err) {
      // Ignora URL malformati.
    }

    return switchModule(targetMod.id, {
      customUrl: rawUrl,
      pushHistory: true
    });
  }

  function handleHardwareBack() {
    while (state.history.length > 0) {
      var prevId = state.history.pop();
      if (prevId && prevId !== state.activeModuleId && getModuleById(prevId)) {
        switchModule(prevId, { pushHistory: false });
        return true;
      }
    }
    return false;
  }

  function setupNativeIntegration() {
    var cap = global.Capacitor;
    if (!cap || !cap.Plugins) {
      return;
    }

    if (cap.Plugins.App && typeof cap.Plugins.App.addListener === 'function') {
      cap.Plugins.App.addListener('backButton', function (event) {
        if (handleHardwareBack()) {
          return;
        }
        if (event && event.canGoBack) {
          global.history.back();
        } else if (typeof cap.Plugins.App.exitApp === 'function') {
          cap.Plugins.App.exitApp();
        }
      });
    }

    // Timeout di sicurezza per nascondere lo splash nativo anche con rete lenta
    global.setTimeout(hideNativeSplash, 1800);
  }

  function setupMessageBridge() {
    global.addEventListener('message', function (event) {
      if (!event || !event.data || typeof event.data !== 'object') {
        return;
      }
      var isAllowedOrigin = false;
      try {
        var originHost = new URL(event.origin).hostname.toLowerCase();
        isAllowedOrigin = config.internalHosts.indexOf(originHost) !== -1;
      } catch (_err) {
        isAllowedOrigin = false;
      }
      if (!isAllowedOrigin) {
        return;
      }

      if (event.data.type === 'localbox:setLang' && event.data.lang) {
        setLanguage(event.data.lang);
      } else if (event.data.type === 'localbox:switchModule' && event.data.moduleId) {
        if (event.data.lang) {
          setLanguage(event.data.lang);
        }
        switchModule(event.data.moduleId, { pushHistory: true });
      }
    });
  }

  function bindNetworkEvents() {
    dom.retryBtn.addEventListener('click', reloadActiveModule);

    global.addEventListener('online', function () {
      hideOfflineOverlay();
      var activeMod = getModuleById(state.activeModuleId);
      if (activeMod && state.frames[activeMod.id] && !state.frames[activeMod.id].loaded) {
        reloadActiveModule();
      }
    });

    global.addEventListener('offline', function () {
      showOfflineOverlay();
    });
  }

  function init() {
    setLanguage(resolveInitialLang());

    var initialModuleId = resolveInitialModuleId();
    bindNetworkEvents();
    setupMessageBridge();
    setupNativeIntegration();

    switchModule(initialModuleId, { pushHistory: false, forceReload: true });
  }

  global.LocalBoxShell = Object.freeze({
    openInternalUrl: openInternalUrl,
    syncFromFrameUrl: openInternalUrl,
    switchModule: switchModule,
    handleHardwareBack: handleHardwareBack,
    getState: function () {
      return {
        activeModuleId: state.activeModuleId,
        lang: state.lang,
        enabledModules: enabledModules.map(function (m) {
          return m.id;
        })
      };
    }
  });

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window, document);
