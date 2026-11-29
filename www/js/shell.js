/**
 * LocalBox Android Shell Controller (Vanilla JS, zero dependencies)
 *
 * Responsabilita:
 * - Gestione switcher immediato tra i moduli abilitati in LOCALBOX_CONFIG
 * - Persistenza dei frame (iframe lazy-mount + keep-alive) per cambi istantanei
 * - Sincronizzazione lingua (?lang=it / ?lang=en) tra shell e moduli
 * - Bridge con Android MainActivity per link interni/esterni e tasto Indietro
 * - Gestione stato offline e timeout di caricamento
 */
(function (global, doc) {
  'use strict';

  var config = global.LOCALBOX_CONFIG;
  if (!config || !Array.isArray(config.modules)) {
    throw new Error('LOCALBOX_CONFIG non trovato. Verificare caricamento di modules.config.js.');
  }

  var MODULE_ICONS = {
    trails:
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M3 19l6-11 4 6 3-4 5 9H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
      '<circle cx="17.5" cy="6.5" r="2" fill="currentColor"/>' +
      '</svg>',
    infopoint:
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '<line x1="12" y1="10.5" x2="12" y2="16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
      '<circle cx="12" cy="7.5" r="1.2" fill="currentColor"/>' +
      '</svg>',
    hub:
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '<rect x="13.5" y="3.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '<rect x="3.5" y="13.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '<rect x="13.5" y="13.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '</svg>'
  };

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
    loadingTimer: null
  };

  var dom = {
    switcher: doc.getElementById('module-switcher'),
    langSwitcher: doc.getElementById('lang-switcher'),
    reloadBtn: doc.getElementById('reload-btn'),
    stage: doc.getElementById('module-stage'),
    progressBar: doc.getElementById('load-progress'),
    loadingOverlay: doc.getElementById('loading-overlay'),
    loadingText: doc.getElementById('loading-text'),
    statusOverlay: doc.getElementById('status-overlay'),
    statusTitle: doc.getElementById('status-title'),
    statusBody: doc.getElementById('status-body'),
    retryBtn: doc.getElementById('retry-btn'),
    dismissBtn: doc.getElementById('dismiss-btn'),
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
      // Storage non disponibile (es. contesto restrittivo): ignora silenziosamente.
    }
  }

  function normalizeLang(rawLang) {
    if (!rawLang || typeof rawLang !== 'string') {
      return null;
    }
    var shortCode = rawLang.trim().toLowerCase().slice(0, 2);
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

  function resolveInitialModuleId() {
    var params = new URLSearchParams(global.location.search);
    var fromQuery = params.get('module');
    if (fromQuery && getModuleById(fromQuery)) {
      return fromQuery;
    }
    var fromStorage = safeStorageGet(config.storageKeys.lastModule);
    if (fromStorage && getModuleById(fromStorage)) {
      return fromStorage;
    }
    if (getModuleById(config.defaultModuleId)) {
      return config.defaultModuleId;
    }
    return enabledModules[0].id;
  }

  function getStrings() {
    return config.i18n[state.lang] || config.i18n[config.defaultLang];
  }

  function buildModuleUrl(mod, lang, customUrl) {
    var target = new URL(customUrl || mod.baseUrl);
    target.searchParams.set('lang', lang);
    return target.toString();
  }

  function setProgress(isLoading) {
    if (!dom.progressBar) {
      return;
    }
    dom.progressBar.classList.toggle('is-loading', Boolean(isLoading));
  }

  function clearLoadingTimer() {
    if (state.loadingTimer !== null) {
      global.clearTimeout(state.loadingTimer);
      state.loadingTimer = null;
    }
  }

  function showLoadingOverlay(mod) {
    var strings = getStrings();
    var modLabel = (mod.labels && mod.labels[state.lang]) || mod.id;
    dom.loadingText.textContent = strings.loadingPrefix + ' ' + modLabel + '...';
    dom.loadingOverlay.hidden = false;
  }

  function hideLoadingOverlay() {
    dom.loadingOverlay.hidden = true;
  }

  function showStatusOverlay(mode) {
    var strings = getStrings();
    if (mode === 'offline') {
      dom.statusTitle.textContent = strings.offlineTitle;
      dom.statusBody.textContent = strings.offlineBody;
      dom.dismissBtn.hidden = true;
    } else {
      dom.statusTitle.textContent = strings.timeoutTitle;
      dom.statusBody.textContent = strings.timeoutBody;
      dom.dismissBtn.hidden = false;
    }
    dom.retryBtn.textContent = strings.retryButton;
    dom.dismissBtn.textContent = strings.continueWaiting;
    dom.statusOverlay.hidden = false;
  }

  function hideStatusOverlay() {
    dom.statusOverlay.hidden = true;
  }

  function updateTheme(mod) {
    var rootStyle = doc.documentElement.style;
    rootStyle.setProperty('--lb-accent', mod.accentColor);
    rootStyle.setProperty('--lb-accent-dark', mod.accentDarkColor || mod.accentColor);

    if (dom.themeColorMeta) {
      dom.themeColorMeta.setAttribute('content', mod.accentDarkColor || mod.accentColor);
    }

    var capPlugins = global.Capacitor && global.Capacitor.Plugins;
    if (capPlugins && capPlugins.StatusBar) {
      try {
        capPlugins.StatusBar.setBackgroundColor({ color: '#133B4D' });
        capPlugins.StatusBar.setStyle({ style: 'DARK' });
      } catch (_err) {
        // Ignora su browser desktop o piattaforme senza StatusBar.
      }
    }
  }

  function renderSwitcher() {
    dom.switcher.innerHTML = '';
    var strings = getStrings();
    dom.switcher.setAttribute('aria-label', strings.switcherLabel);

    enabledModules.forEach(function (mod) {
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'switcher-btn';
      btn.dataset.moduleId = mod.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(mod.id === state.activeModuleId));
      btn.setAttribute('title', (mod.descriptions && mod.descriptions[state.lang]) || mod.id);

      var iconSpan = doc.createElement('span');
      iconSpan.className = 'switcher-icon';
      iconSpan.innerHTML = MODULE_ICONS[mod.icon] || MODULE_ICONS.hub;

      var labelSpan = doc.createElement('span');
      labelSpan.className = 'switcher-label';
      labelSpan.textContent = (mod.labels && mod.labels[state.lang]) || mod.id;

      btn.appendChild(iconSpan);
      btn.appendChild(labelSpan);

      btn.addEventListener('click', function () {
        switchModule(mod.id, { pushHistory: true });
      });

      dom.switcher.appendChild(btn);
    });

    updateSwitcherActiveState();
  }

  function updateSwitcherActiveState() {
    var buttons = dom.switcher.querySelectorAll('.switcher-btn');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      var isActive = btn.dataset.moduleId === state.activeModuleId;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
  }

  function renderLangSwitcher() {
    dom.langSwitcher.innerHTML = '';
    var strings = getStrings();
    dom.langSwitcher.setAttribute('aria-label', strings.langLabel);
    dom.reloadBtn.setAttribute('aria-label', strings.reloadLabel);
    dom.reloadBtn.setAttribute('title', strings.reloadLabel);

    config.supportedLangs.forEach(function (langCode) {
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'lang-btn';
      btn.dataset.lang = langCode;
      btn.textContent = langCode.toUpperCase();
      btn.setAttribute('aria-pressed', String(langCode === state.lang));
      if (langCode === state.lang) {
        btn.classList.add('is-active');
      }
      btn.addEventListener('click', function () {
        setLanguage(langCode);
      });
      dom.langSwitcher.appendChild(btn);
    });
  }

  function ensureFrame(mod) {
    if (state.frames[mod.id]) {
      return state.frames[mod.id];
    }

    var iframe = doc.createElement('iframe');
    iframe.className = 'module-frame';
    iframe.id = 'module-frame-' + mod.id;
    iframe.dataset.moduleId = mod.id;
    iframe.title = (mod.labels && mod.labels[state.lang]) || mod.id;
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
        clearLoadingTimer();
        setProgress(false);
        hideLoadingOverlay();
        if (global.navigator.onLine !== false) {
          hideStatusOverlay();
        }
      }
    });

    iframe.addEventListener('error', function () {
      if (state.activeModuleId === mod.id) {
        clearLoadingTimer();
        setProgress(false);
        hideLoadingOverlay();
        showStatusOverlay('offline');
      }
    });

    dom.stage.appendChild(iframe);
    state.frames[mod.id] = entry;
    return entry;
  }

  function navigateFrame(mod, entry, targetUrl, showOverlay) {
    clearLoadingTimer();
    if (global.navigator.onLine === false) {
      setProgress(false);
      hideLoadingOverlay();
      showStatusOverlay('offline');
      return;
    }

    hideStatusOverlay();
    entry.loaded = false;
    entry.loadedLang = state.lang;
    entry.lastUrl = targetUrl;

    setProgress(true);
    if (showOverlay) {
      showLoadingOverlay(mod);
    }

    entry.iframe.src = targetUrl;

    state.loadingTimer = global.setTimeout(function () {
      if (state.activeModuleId === mod.id && !entry.loaded) {
        setProgress(false);
        hideLoadingOverlay();
        showStatusOverlay(global.navigator.onLine === false ? 'offline' : 'timeout');
      }
    }, config.loadTimeoutMs);
  }

  function showOnlyFrame(moduleId) {
    Object.keys(state.frames).forEach(function (id) {
      var frameEntry = state.frames[id];
      var active = id === moduleId;
      frameEntry.iframe.classList.toggle('is-active', active);
      frameEntry.iframe.setAttribute('aria-hidden', String(!active));
    });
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
    safeStorageSet(config.storageKeys.lastModule, mod.id);

    updateSwitcherActiveState();
    updateTheme(mod);

    var entry = ensureFrame(mod);
    showOnlyFrame(mod.id);

    var needsLoad =
      Boolean(opts.forceReload) ||
      Boolean(opts.customUrl) ||
      !entry.lastUrl ||
      entry.loadedLang !== state.lang;

    if (needsLoad) {
      var url = buildModuleUrl(mod, state.lang, opts.customUrl);
      navigateFrame(mod, entry, url, !entry.loaded || Boolean(opts.forceReload));
    } else {
      clearLoadingTimer();
      setProgress(false);
      hideLoadingOverlay();
      if (global.navigator.onLine !== false) {
        hideStatusOverlay();
      }
    }

    return true;
  }

  function setLanguage(nextLang, options) {
    var opts = options || {};
    var normalized = normalizeLang(nextLang);
    if (!normalized || normalized === state.lang) {
      return;
    }

    state.lang = normalized;
    doc.documentElement.lang = normalized;
    safeStorageSet(config.storageKeys.lang, normalized);

    renderSwitcher();
    renderLangSwitcher();

    if (opts.skipReload) {
      return;
    }

    var activeMod = getModuleById(state.activeModuleId);
    if (activeMod) {
      var entry = ensureFrame(activeMod);
      var updatedUrl = buildModuleUrl(activeMod, state.lang);
      navigateFrame(activeMod, entry, updatedUrl, false);
    }
  }

  function reloadActiveModule() {
    var activeMod = getModuleById(state.activeModuleId);
    if (!activeMod) {
      return;
    }
    var entry = ensureFrame(activeMod);
    var url = buildModuleUrl(activeMod, state.lang, entry.lastUrl || activeMod.baseUrl);
    navigateFrame(activeMod, entry, url, true);
  }

  /**
   * Chiamato da MainActivity.java quando un link interno LocalBox (es. passaggio
   * da Sentieri a InfoPoint) tenta una navigazione top-level o cross-modulo.
   */
  function openInternalUrl(rawUrl) {
    var targetMod = getModuleByUrl(rawUrl);
    if (!targetMod) {
      return false;
    }
    try {
      var parsed = new URL(rawUrl);
      var urlLang = normalizeLang(parsed.searchParams.get('lang'));
      if (urlLang && urlLang !== state.lang) {
        setLanguage(urlLang, { skipReload: true });
      }
    } catch (_err) {
      // Ignora URL malformati.
    }

    return switchModule(targetMod.id, {
      customUrl: rawUrl,
      pushHistory: true
    });
  }

  /**
   * Sincronizza lo stato della shell quando un link interno naviga dentro un iframe
   * (es. bottone flottante Sentieri -> InfoPoint).
   */
  function syncFromFrameUrl(rawUrl) {
    var targetMod = getModuleByUrl(rawUrl);
    if (!targetMod) {
      return false;
    }

    try {
      var parsed = new URL(rawUrl);
      var urlLang = normalizeLang(parsed.searchParams.get('lang'));
      if (urlLang && urlLang !== state.lang) {
        setLanguage(urlLang, { skipReload: true });
      }
    } catch (_err) {
      // Ignora errori di parsing URL.
    }

    if (targetMod.id !== state.activeModuleId) {
      return switchModule(targetMod.id, {
        customUrl: rawUrl,
        pushHistory: true
      });
    }

    return true;
  }

  /**
   * Gestisce il tasto fisico Indietro di Android: torna al modulo precedente
   * se presente nello storico, altrimenti ritorna false per consentire l'uscita.
   */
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

    if (cap.Plugins.SplashScreen && typeof cap.Plugins.SplashScreen.hide === 'function') {
      global.setTimeout(function () {
        cap.Plugins.SplashScreen.hide();
      }, 250);
    }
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
          setLanguage(event.data.lang, { skipReload: true });
        }
        switchModule(event.data.moduleId, { pushHistory: true });
      }
    });
  }

  function bindUiEvents() {
    dom.reloadBtn.addEventListener('click', reloadActiveModule);
    dom.retryBtn.addEventListener('click', reloadActiveModule);
    dom.dismissBtn.addEventListener('click', hideStatusOverlay);

    global.addEventListener('online', function () {
      hideStatusOverlay();
      var activeMod = getModuleById(state.activeModuleId);
      if (activeMod && state.frames[activeMod.id] && !state.frames[activeMod.id].loaded) {
        reloadActiveModule();
      }
    });

    global.addEventListener('offline', function () {
      showStatusOverlay('offline');
    });
  }

  function init() {
    state.lang = resolveInitialLang();
    doc.documentElement.lang = state.lang;

    var initialModuleId = resolveInitialModuleId();
    state.activeModuleId = initialModuleId;

    renderSwitcher();
    renderLangSwitcher();
    bindUiEvents();
    setupMessageBridge();
    setupNativeIntegration();

    switchModule(initialModuleId, { pushHistory: false, forceReload: true });
  }

  global.LocalBoxShell = Object.freeze({
    switchModule: switchModule,
    setLanguage: setLanguage,
    reload: reloadActiveModule,
    openInternalUrl: openInternalUrl,
    syncFromFrameUrl: syncFromFrameUrl,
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
