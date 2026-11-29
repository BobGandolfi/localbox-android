package app.localbox.baiedellevante;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.util.Log;
import android.view.View;
import android.view.ViewParent;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "LocalBoxMainActivity";
    private static final long SHELL_LOAD_WINDOW_MS = 5000L;

    // Colori ufficiali allineati al pixel con gli header delle web app
    private static final String COLOR_SENTIERI = "#8A9A5B";
    private static final String COLOR_INFOPOINT = "#1B7FA7";
    private static final String COLOR_HUB = "#133B4D";

    /**
     * Domini ufficiali dell'ecosistema LocalBox gestiti dentro gli iframe persistenti della shell.
     * Include gia lo slot per il futuro modulo hub.localbox.app.
     */
    private static final Set<String> LOCALBOX_MODULE_HOSTS = new HashSet<>(
        Arrays.asList(
            "sentieri.localbox.app",
            "infopoint.localbox.app",
            "hub.localbox.app"
        )
    );

    private volatile String activeModuleHost = "sentieri.localbox.app";
    private volatile String activeLang = "it";
    private volatile String pendingShellLoadHost = null;
    private volatile long pendingShellLoadTimestamp = 0L;
    private volatile String currentTopColorHex = COLOR_SENTIERI;
    private volatile String currentBottomColorHex = COLOR_SENTIERI;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        applySystemBarColors(COLOR_SENTIERI, COLOR_SENTIERI);

        Bridge activeBridge = getBridge();
        if (activeBridge != null) {
            WebView webView = activeBridge.getWebView();
            if (webView != null) {
                WebSettings settings = webView.getSettings();
                settings.setSupportMultipleWindows(true);
                settings.setJavaScriptCanOpenWindowsAutomatically(true);

                webView.addJavascriptInterface(new LocalBoxNativeBridge(), "LocalBoxNative");
                webView.setWebChromeClient(new LocalBoxWebChromeClient(activeBridge));
                registerServiceWorkerInterceptor(webView);
            }
            activeBridge.setWebViewClient(new LocalBoxWebViewClient(activeBridge));
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        applySystemBarColors(currentTopColorHex, currentBottomColorHex);
    }

    private void registerServiceWorkerInterceptor(WebView webView) {
        try {
            ServiceWorkerController.getInstance().setServiceWorkerClient(
                new ServiceWorkerClient() {
                    @Override
                    public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                        return interceptCrossModuleHtmlRequest(webView, request);
                    }
                }
            );
        } catch (Exception ex) {
            Log.w(TAG, "ServiceWorkerController non disponibile", ex);
        }
    }

    private String getColorForHost(String host) {
        if ("infopoint.localbox.app".equals(host)) {
            return COLOR_INFOPOINT;
        }
        if ("hub.localbox.app".equals(host)) {
            return COLOR_HUB;
        }
        return COLOR_SENTIERI;
    }

    private void applyModuleTheme(String host) {
        if (host == null || !LOCALBOX_MODULE_HOSTS.contains(host)) {
            return;
        }
        activeModuleHost = host;
        String moduleColor = getColorForHost(host);
        applySystemBarColors(moduleColor, moduleColor);
    }

    @SuppressWarnings("deprecation")
    private void applySystemBarColors(String topHex, String bottomHex) {
        final String safeTop = (topHex != null && !topHex.trim().isEmpty()) ? topHex.trim() : COLOR_SENTIERI;
        final String safeBottom = (bottomHex != null && !bottomHex.trim().isEmpty()) ? bottomHex.trim() : safeTop;

        currentTopColorHex = safeTop;
        currentBottomColorHex = safeBottom;

        runOnUiThread(() -> {
            int topColor;
            int bottomColor;
            try {
                topColor = Color.parseColor(safeTop);
                bottomColor = Color.parseColor(safeBottom);
            } catch (IllegalArgumentException ex) {
                Log.w(TAG, "Colore barra di sistema non valido: " + safeTop + " / " + safeBottom, ex);
                return;
            }

            Window window = getWindow();
            if (window == null) {
                return;
            }

            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setStatusBarColor(topColor);
            window.setNavigationBarColor(bottomColor);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                window.setStatusBarContrastEnforced(false);
                window.setNavigationBarContrastEnforced(false);
            }

            View decorView = window.getDecorView();
            if (decorView != null) {
                decorView.setBackgroundColor(topColor);
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(false);
                    controller.setAppearanceLightNavigationBars(false);
                }
            }

            View contentView = findViewById(android.R.id.content);
            if (contentView != null) {
                contentView.setBackgroundColor(topColor);
            }

            Bridge activeBridge = getBridge();
            if (activeBridge != null && activeBridge.getWebView() != null) {
                WebView webView = activeBridge.getWebView();
                webView.setBackgroundColor(topColor);
                ViewParent parent = webView.getParent();
                while (parent instanceof View) {
                    ((View) parent).setBackgroundColor(topColor);
                    parent = parent.getParent();
                }
            }
        });
    }

    private final class LocalBoxNativeBridge {

        @JavascriptInterface
        public void setActiveHost(String host) {
            setActiveState(host, activeLang);
        }

        @JavascriptInterface
        public void setActiveState(String host, String lang) {
            if (host != null && !host.trim().isEmpty()) {
                applyModuleTheme(host.trim().toLowerCase(Locale.ROOT));
            }
            String normalizedLang = normalizeLang(lang);
            if (normalizedLang != null) {
                activeLang = normalizedLang;
            }
        }

        @JavascriptInterface
        public void setSystemColors(String topHex, String bottomHex) {
            applySystemBarColors(topHex, bottomHex);
        }

        @JavascriptInterface
        public void prepareModuleLoad(String host, String lang) {
            if (host != null && !host.trim().isEmpty()) {
                String normalizedHost = host.trim().toLowerCase(Locale.ROOT);
                pendingShellLoadHost = normalizedHost;
                pendingShellLoadTimestamp = System.currentTimeMillis();
                applyModuleTheme(normalizedHost);
            }
            String normalizedLang = normalizeLang(lang);
            if (normalizedLang != null) {
                activeLang = normalizedLang;
            }
        }
    }

    private String normalizeLang(String rawLang) {
        if (rawLang == null || rawLang.trim().isEmpty()) {
            return null;
        }
        String lower = rawLang.trim().toLowerCase(Locale.ROOT);
        if (lower.startsWith("it")) {
            return "it";
        }
        if (lower.startsWith("en")) {
            return "en";
        }
        return null;
    }

    private String extractLangFromUri(Uri uri) {
        if (uri == null) {
            return activeLang;
        }
        try {
            String langParam = normalizeLang(uri.getQueryParameter("lang"));
            if (langParam != null) {
                return langParam;
            }
        } catch (UnsupportedOperationException ex) {
            // Ignora URI non gerarchici
        }
        return activeLang;
    }

    private boolean isLocalShellHost(String host) {
        return "localhost".equals(host) || "127.0.0.1".equals(host);
    }

    private boolean isLocalBoxHost(String host) {
        if (host == null || host.isEmpty()) {
            return false;
        }
        return (
            LOCALBOX_MODULE_HOSTS.contains(host) ||
            "localbox.app".equals(host) ||
            host.endsWith(".localbox.app")
        );
    }

    private boolean isBobGandolfiHost(String host) {
        if (host == null || host.isEmpty()) {
            return false;
        }
        return "bobgandolfi.com".equals(host) || host.endsWith(".bobgandolfi.com");
    }

    private boolean isRootModuleDocument(Uri uri) {
        if (uri == null) {
            return false;
        }
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";
        if (!LOCALBOX_MODULE_HOSTS.contains(host)) {
            return false;
        }
        String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.ROOT) : "";
        return path.isEmpty() || "/".equals(path) || "/index.html".equals(path);
    }

    private boolean isHtmlModuleNavigation(Uri uri, WebResourceRequest request) {
        if (uri == null || request == null) {
            return false;
        }
        if (!"GET".equalsIgnoreCase(request.getMethod())) {
            return false;
        }
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";
        if (!LOCALBOX_MODULE_HOSTS.contains(host)) {
            return false;
        }
        if (isRootModuleDocument(uri)) {
            return true;
        }
        String accept = getHeaderIgnoreCase(request, "Accept");
        return accept != null && accept.toLowerCase(Locale.ROOT).contains("text/html");
    }

    /**
     * Riconosce vecchi percorsi o redirect di bobgandolfi.com legati a InfoPoint/ProLoco,
     * Sentieri o Hub (incluso il redirect di gatekeeper.js senza gesto utente) e li rimappa
     * sull'URL del modulo LocalBox preservando ?lang=.
     */
    private String mapBobGandolfiToLocalBoxUrl(Uri uri, boolean hasGesture) {
        if (uri == null) {
            return null;
        }
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";
        if (!isBobGandolfiHost(host)) {
            return null;
        }

        String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.ROOT) : "";
        String query = uri.getQuery() != null ? uri.getQuery().toLowerCase(Locale.ROOT) : "";
        String combined = path + " " + query;
        String lang = extractLangFromUri(uri);

        if (
            combined.contains("infopoint") ||
            combined.contains("proloco") ||
            combined.contains("pro-loco") ||
            combined.contains("eventi")
        ) {
            return "https://infopoint.localbox.app/?lang=" + lang;
        }

        if (combined.contains("sentieri") || combined.contains("trails")) {
            return "https://sentieri.localbox.app/?lang=" + lang;
        }

        if (combined.contains("hub")) {
            return "https://hub.localbox.app/?lang=" + lang;
        }

        boolean isRootPath = path.isEmpty() || "/".equals(path);
        if (isRootPath && !hasGesture) {
            return "https://infopoint.localbox.app/?lang=" + lang;
        }

        return null;
    }

    private String getHeaderIgnoreCase(WebResourceRequest request, String headerName) {
        Map<String, String> headers = request.getRequestHeaders();
        if (headers == null || headers.isEmpty()) {
            return null;
        }
        String direct = headers.get(headerName);
        if (direct != null) {
            return direct;
        }
        for (Map.Entry<String, String> entry : headers.entrySet()) {
            if (entry.getKey() != null && entry.getKey().equalsIgnoreCase(headerName)) {
                return entry.getValue();
            }
        }
        return null;
    }

    private String extractRefererHost(WebResourceRequest request) {
        String referer = getHeaderIgnoreCase(request, "Referer");
        if (referer == null || referer.isEmpty()) {
            return null;
        }
        try {
            Uri refUri = Uri.parse(referer);
            String refHost = refUri.getHost();
            return refHost != null ? refHost.toLowerCase(Locale.ROOT) : null;
        } catch (Exception ex) {
            return null;
        }
    }

    private boolean isInitiatedByShell(String targetHost, String refererHost, boolean isMainFrame) {
        if (isMainFrame) {
            return false;
        }
        if (refererHost != null && isLocalShellHost(refererHost)) {
            return true;
        }
        long elapsed = System.currentTimeMillis() - pendingShellLoadTimestamp;
        return targetHost.equals(pendingShellLoadHost) && elapsed >= 0L && elapsed <= SHELL_LOAD_WINDOW_MS;
    }

    private WebResourceResponse interceptCrossModuleHtmlRequest(WebView view, WebResourceRequest request) {
        if (request == null || request.getUrl() == null) {
            return null;
        }
        Uri uri = request.getUrl();
        if (!isHtmlModuleNavigation(uri, request)) {
            return null;
        }

        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";
        String refererHost = extractRefererHost(request);
        if (isInitiatedByShell(host, refererHost, request.isForMainFrame())) {
            return null;
        }

        if (!host.equals(activeModuleHost)) {
            openInShell(view, uri.toString());
            // HTTP 204 lascia invariato l'iframe di partenza mentre la shell attiva quello corretto
            return new WebResourceResponse(
                "text/plain",
                "utf-8",
                204,
                "No Content",
                null,
                new ByteArrayInputStream(new byte[0])
            );
        }

        return null;
    }

    private void openInShell(WebView view, String rawUrl) {
        if (view == null || rawUrl == null || rawUrl.isEmpty()) {
            return;
        }

        try {
            Uri targetUri = Uri.parse(rawUrl);
            String targetHost = targetUri.getHost() != null ? targetUri.getHost().toLowerCase(Locale.ROOT) : "";
            if (LOCALBOX_MODULE_HOSTS.contains(targetHost)) {
                applyModuleTheme(targetHost);
            }
        } catch (Exception ex) {
            // Ignora errori di parsing URI
        }

        String js =
            "window.LocalBoxShell && window.LocalBoxShell.openInternalUrl(" +
            JSONObject.quote(rawUrl) +
            ");";
        view.post(() -> view.evaluateJavascript(js, null));
    }

    private void openExternalUri(Uri uri) {
        if (uri == null) {
            return;
        }
        String scheme = uri.getScheme();
        String lowerScheme = scheme != null ? scheme.toLowerCase(Locale.ROOT) : "";

        try {
            Intent intent;
            if ("intent".equals(lowerScheme)) {
                intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                if (intent.resolveActivity(getPackageManager()) == null) {
                    String fallbackUrl = intent.getStringExtra("browser_fallback_url");
                    if (fallbackUrl != null && !fallbackUrl.isEmpty()) {
                        intent = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl));
                    }
                }
            } else {
                intent = new Intent(Intent.ACTION_VIEW, uri);
            }

            if ("http".equals(lowerScheme) || "https".equals(lowerScheme)) {
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException | URISyntaxException | SecurityException ex) {
            Log.w(TAG, "Impossibile aprire URL esterno: " + uri, ex);
        }
    }

    private void handlePopupUrl(WebView parentWebView, Uri uri, boolean isUserGesture) {
        if (uri == null) {
            return;
        }
        String rawUrl = uri.toString();
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";

        if ("about".equals(scheme) || "javascript".equals(scheme)) {
            return;
        }

        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            openExternalUri(uri);
            return;
        }

        if (isLocalShellHost(host)) {
            return;
        }

        String remappedLocalBoxUrl = mapBobGandolfiToLocalBoxUrl(uri, isUserGesture);
        if (remappedLocalBoxUrl != null) {
            openInShell(parentWebView, remappedLocalBoxUrl);
            return;
        }

        if (isLocalBoxHost(host)) {
            openInShell(parentWebView, rawUrl);
            return;
        }

        openExternalUri(uri);
    }

    private final class LocalBoxWebViewClient extends BridgeWebViewClient {

        LocalBoxWebViewClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            WebResourceResponse intercepted = interceptCrossModuleHtmlRequest(view, request);
            if (intercepted != null) {
                return intercepted;
            }
            return super.shouldInterceptRequest(view, request);
        }

        @Override
        public void onLoadResource(WebView view, String url) {
            super.onLoadResource(view, url);
            if (url == null || url.isEmpty()) {
                return;
            }
            try {
                Uri uri = Uri.parse(url);
                if (!isRootModuleDocument(uri)) {
                    return;
                }
                String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";
                if (!host.equals(activeModuleHost) && !isInitiatedByShell(host, null, false)) {
                    openInShell(view, url);
                }
            } catch (Exception ex) {
                // Ignora URL non validi
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request == null || request.getUrl() == null) {
                return false;
            }

            Uri uri = request.getUrl();
            String rawUrl = uri.toString();
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
            String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";

            if ("about".equals(scheme) || "data".equals(scheme) || "blob".equals(scheme) || "javascript".equals(scheme)) {
                return false;
            }

            if (!"http".equals(scheme) && !"https".equals(scheme)) {
                openExternalUri(uri);
                return true;
            }

            if (isLocalShellHost(host)) {
                return false;
            }

            String remappedLocalBoxUrl = mapBobGandolfiToLocalBoxUrl(uri, request.hasGesture());
            if (remappedLocalBoxUrl != null) {
                openInShell(view, remappedLocalBoxUrl);
                return true;
            }

            if (isLocalBoxHost(host)) {
                if (request.isForMainFrame()) {
                    openInShell(view, rawUrl);
                    return true;
                }

                if (LOCALBOX_MODULE_HOSTS.contains(host)) {
                    String refererHost = extractRefererHost(request);
                    if (isInitiatedByShell(host, refererHost, false)) {
                        return false;
                    }

                    boolean crossModuleByReferer =
                        refererHost != null &&
                        LOCALBOX_MODULE_HOSTS.contains(refererHost) &&
                        !refererHost.equals(host);
                    boolean crossModuleByActiveHost =
                        activeModuleHost != null && !activeModuleHost.equals(host);

                    if (crossModuleByReferer || crossModuleByActiveHost) {
                        openInShell(view, rawUrl);
                        return true;
                    }
                }

                return false;
            }

            if (request.isForMainFrame() || request.hasGesture()) {
                openExternalUri(uri);
                return true;
            }

            return false;
        }
    }

    private final class LocalBoxWebChromeClient extends BridgeWebChromeClient {

        LocalBoxWebChromeClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public boolean onCreateWindow(
            WebView parentWebView,
            boolean isDialog,
            boolean isUserGesture,
            Message resultMsg
        ) {
            if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                return false;
            }

            final WebView popupWebView = new WebView(parentWebView.getContext());
            final boolean[] handled = { false };

            popupWebView.setWebViewClient(
                new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        if (!handled[0] && request != null && request.getUrl() != null) {
                            handled[0] = true;
                            handlePopupUrl(parentWebView, request.getUrl(), isUserGesture || request.hasGesture());
                        }
                        view.post(view::destroy);
                        return true;
                    }
                }
            );

            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(popupWebView);
            resultMsg.sendToTarget();
            return true;
        }
    }
}
