/**
 * LocalBox Invisible Fullscreen Shell Controller (Vanilla JS, zero dependencies)
 *
 * - Contenitore invisibile con iframe persistenti per i moduli abilitati.
 * - Punto unico `setActiveModule` per cambio modulo, aggiornamento colori
 *   nativi/CSS (Sentieri #8A9A5B, InfoPoint #1B7FA7, futuro Hub #133B4D)
 *   e preservazione del parametro ?lang=.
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

  function getModuleHost(mod) {
    try {
      return new URL(mod.baseUrl).hostname.toLowerCase();
    } catch (_err) {
      return '';
    }
  }

  function getModuleByHost(rawHost) {
    if (!rawHost || typeof rawHost !== 'string') {
      return null;
    }
    var targetHost = rawHost.trim().toLowerCase();
    for (var i = 0; i < enabledModules.length; i++) {
      if (getModuleHost(enabledModules[i]) === targetHost) {
        return enabledModules[i];
      }
    }
    return null;
  }

  function isBobGandolfiHost(host) {
    return host === 'bobgandolfi.com' || host.slice(-15) === '.bobgandolfi.com';
  }

  function buildModuleUrl(mod, lang, customUrl) {
    var target = new URL(customUrl || mod.baseUrl);
    if (!normalizeLang(target.searchParams.get('lang'))) {
      target.searchParams.set('lang', lang);
    }
    return target.toString();
  }

  /**
   * Risolve un URL interno LocalBox o un vecchio percorso/redirect bobgandolfi.com
   * nel corrispondente modulo abilitato e nell'URL normalizzato con ?lang=.
   */
  function resolveModuleTarget(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') {
      return null;
    }

    var parsed;
    try {
      parsed = new URL(rawUrl);
    } catch (_err) {
      return null;
    }

    var host = parsed.hostname.toLowerCase();
    var urlLang = normalizeLang(parsed.searchParams.get('lang')) || state.lang;

    var directMod = getModuleByHost(host);
    if (directMod) {
      return {
        module: directMod,
        lang: urlLang,
        url: parsed.toString()
      };
    }

    if (isBobGandolfiHost(host)) {
      var combined = (parsed.pathname + ' ' + parsed.search).toLowerCase();
      var mappedModuleId = null;

      if (
        combined.indexOf('infopoint') !== -1 ||
        combined.indexOf('proloco') !== -1 ||
        combined.indexOf('pro-loco') !== -1 ||
        combined.indexOf('eventi') !== -1
      ) {
        mappedModuleId = 'infopoint';
      } else if (combined.indexOf('sentieri') !== -1 || combined.indexOf('trails') !== -1) {
        mappedModuleId = 'sentieri';
      } else if (combined.indexOf('hub') !== -1) {
        mappedModuleId = 'hub';
      }

      var mappedMod = mappedModuleId ? getModuleById(mappedModuleId) : null;
      if (mappedMod) {
        return {
          module: mappedMod,
          lang: urlLang,
          url: buildModuleUrl(mappedMod, urlLang)
        };
      }
    }

    return null;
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

  function applyModuleTheme(mod) {
    if (!mod) {
      return;
    }

    var topColor = mod.statusBarColor || mod.systemBarColor || '#8A9A5B';
    var bottomColor = mod.navigationBarColor || mod.systemBarColor || topColor;
    var rootStyle = doc.documentElement.style;

    rootStyle.setProperty('--lb-system-bg', topColor);
    rootStyle.setProperty('--lb-top-bg', topColor);
    rootStyle.setProperty('--lb-bottom-bg', bottomColor);
    rootStyle.setProperty('--lb-accent', topColor);
    rootStyle.backgroundColor = topColor;

    if (doc.body) {
      doc.body.style.backgroundColor = topColor;
    }
    if (dom.stage) {
      dom.stage.style.backgroundColor = topColor;
    }
    if (dom.themeColorMeta) {
      dom.themeColorMeta.setAttribute('content', topColor);
    }

    if (global.LocalBoxNative && typeof global.LocalBoxNative.setSystemColors === 'function') {
      try {
        global.LocalBoxNative.setSystemColors(topColor, bottomColor);
      } catch (_err) {
        // Ignora fuori dal contesto Android WebView.
      }
    }

    var capPlugins = global.Capacitor && global.Capacitor.Plugins;
    if (capPlugins && capPlugins.StatusBar) {
      try {
        capPlugins.StatusBar.setBackgroundColor({ color: topColor });
        capPlugins.StatusBar.setStyle({ style: mod.statusBarStyle || 'DARK' });
      } catch (_err) {
        // Ignora su browser desktop.
      }
    }
    if (capPlugins && capPlugins.SystemBars && typeof capPlugins.SystemBars.setStyle === 'function') {
      try {
        capPlugins.SystemBars.setStyle({ style: mod.statusBarStyle || 'DARK' });
      } catch (_err) {
        // Ignora se SystemBars non e disponibile.
      }
    }
  }

  function applyThemeForHost(rawHost) {
    var mod = getModuleByHost(rawHost);
    if (!mod) {
      return false;
    }
    applyModuleTheme(mod);
    return true;
  }

  function notifyNativeActiveState(mod) {
    var host = getModuleHost(mod);
    if (!global.LocalBoxNative) {
      return;
    }
    try {
      if (typeof global.LocalBoxNative.setActiveState === 'function') {
        global.LocalBoxNative.setActiveState(host, state.lang);
      } else if (typeof global.LocalBoxNative.setActiveHost === 'function') {
        global.LocalBoxNative.setActiveHost(host);
      }
    } catch (_err) {
      // Ignora fuori dal contesto Android WebView.
    }
  }

  function prepareNativeModuleLoad(mod) {
    var host = getModuleHost(mod);
    if (!global.LocalBoxNative) {
      return;
    }
    try {
      if (typeof global.LocalBoxNative.prepareModuleLoad === 'function') {
        global.LocalBoxNative.prepareModuleLoad(host, state.lang);
      } else {
        notifyNativeActiveState(mod);
      }
    } catch (_err) {
      // Ignora fuori dal contesto Android WebView.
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
    // Invia sempre https://localhost/ come Referer cosi il gatekeeper
    // di infopoint.localbox.app riconosce l'host locale autorizzato dell'app.
    iframe.setAttribute('referrerpolicy', 'origin');

    var entry = {
      iframe: iframe,
      loaded: false,
      loadedLang: null,
      lastUrl: null
    };

    iframe.addEventListener('load', function () {
      // Se un iframe in background completa una navigazione cross-modulo residua,
      // lo marca da ricaricare alla prossima attivazione per evitare stati sporchi.
      if (entry.loaded && state.activeModuleId !== mod.id) {
        entry.loaded = false;
        entry.lastUrl = null;
        return;
      }

      entry.loaded = true;
      if (state.activeModuleId === mod.id) {
        applyModuleTheme(mod);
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

  /**
   * Punto unico di attivazione modulo: aggiorna stato, barre/fasce native e CSS,
   * visibilita degli iframe persistenti e caricamento URL con ?lang=.
   */
  function setActiveModule(moduleId, options) {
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
    notifyNativeActiveState(mod);
    applyModuleTheme(mod);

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
      prepareNativeModuleLoad(mod);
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
    setActiveModule(activeMod.id, {
      customUrl: entry.lastUrl || activeMod.baseUrl,
      forceReload: true,
      pushHistory: false
    });
  }

  function openInternalUrl(rawUrl) {
    var resolved = resolveModuleTarget(rawUrl);
    if (!resolved) {
      return false;
    }

    if (resolved.lang) {
      setLanguage(resolved.lang);
    }

    return setActiveModule(resolved.module.id, {
      customUrl: resolved.url,
      pushHistory: true
    });
  }

  function handleHardwareBack() {
    while (state.history.length > 0) {
      var prevId = state.history.pop();
      if (prevId && prevId !== state.activeModuleId && getModuleById(prevId)) {
        setActiveModule(prevId, { pushHistory: false });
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

    global.setTimeout(hideNativeSplash, 1800);
  }

  function setupMessageBridge() {
    global.addEventListener('message', function (event) {
      if (!event || !event.data) {
        return;
      }

      var isAllowedOrigin = false;
      try {
        var originHost = new URL(event.origin).hostname.toLowerCase();
        isAllowedOrigin =
          config.internalHosts.indexOf(originHost) !== -1 ||
          originHost === 'localbox.app' ||
          originHost.slice(-13) === '.localbox.app' ||
          isBobGandolfiHost(originHost);
      } catch (_err) {
        isAllowedOrigin = false;
      }
      if (!isAllowedOrigin) {
        return;
      }

      if (typeof event.data === 'string') {
        openInternalUrl(event.data);
        return;
      }

      if (typeof event.data !== 'object') {
        return;
      }

      if (event.data.type === 'localbox:setLang' && event.data.lang) {
        setLanguage(event.data.lang);
      } else if (event.data.type === 'localbox:switchModule' && event.data.moduleId) {
        if (event.data.lang) {
          setLanguage(event.data.lang);
        }
        setActiveModule(event.data.moduleId, { pushHistory: true });
      } else if (
        (event.data.type === 'localbox:openUrl' || event.data.type === 'localbox:navigate') &&
        event.data.url
      ) {
        openInternalUrl(event.data.url);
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

    setActiveModule(initialModuleId, { pushHistory: false, forceReload: true });
  }

  global.LocalBoxShell = Object.freeze({
    setActiveModule: setActiveModule,
    switchModule: setActiveModule,
    openInternalUrl: openInternalUrl,
    syncFromFrameUrl: openInternalUrl,
    applyThemeForHost: applyThemeForHost,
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
