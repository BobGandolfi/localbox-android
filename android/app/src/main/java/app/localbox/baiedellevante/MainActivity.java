package app.localbox.baiedellevante;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "LocalBoxMainActivity";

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

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Bridge activeBridge = getBridge();
        if (activeBridge != null) {
            WebView webView = activeBridge.getWebView();
            if (webView != null) {
                webView.addJavascriptInterface(new LocalBoxNativeBridge(), "LocalBoxNative");
            }
            activeBridge.setWebViewClient(new LocalBoxWebViewClient(activeBridge));
        }
    }

    private final class LocalBoxNativeBridge {

        @JavascriptInterface
        public void setActiveHost(String host) {
            if (host != null && !host.trim().isEmpty()) {
                activeModuleHost = host.trim().toLowerCase(Locale.ROOT);
            }
        }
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

    private String extractRefererHost(WebResourceRequest request) {
        Map<String, String> headers = request.getRequestHeaders();
        if (headers == null || headers.isEmpty()) {
            return null;
        }
        String referer = headers.get("Referer");
        if (referer == null) {
            referer = headers.get("referer");
        }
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

    private void openInShell(WebView view, String rawUrl) {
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

    private final class LocalBoxWebViewClient extends BridgeWebViewClient {

        LocalBoxWebViewClient(Bridge bridge) {
            super(bridge);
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

            // Permette URL tecnici interni del motore WebView
            if ("about".equals(scheme) || "data".equals(scheme) || "blob".equals(scheme) || "javascript".equals(scheme)) {
                return false;
            }

            // Schemi esterni dedicati (tel:, mailto:, geo:, sms:, whatsapp:, intent:, ecc.)
            if (!"http".equals(scheme) && !"https".equals(scheme)) {
                openExternalUri(uri);
                return true;
            }

            // Shell locale Capacitor (https://localhost)
            if (isLocalShellHost(host)) {
                return false;
            }

            // Navigazione interna ecosistema LocalBox (sentieri, infopoint, futuro hub)
            if (isLocalBoxHost(host)) {
                if (request.isForMainFrame()) {
                    // Evita che un link _top sostituisca la shell: attiva l'iframe corrispondente
                    openInShell(view, rawUrl);
                    return true;
                }

                if (LOCALBOX_MODULE_HOSTS.contains(host)) {
                    String refererHost = extractRefererHost(request);

                    // Caricamento avviato direttamente dalla shell (https://localhost) -> lascia caricare l'iframe
                    if (refererHost != null && isLocalShellHost(refererHost)) {
                        return false;
                    }

                    // Click su pulsante/FAB interno verso un ALTRO modulo LocalBox:
                    // intercetta e attiva l'iframe persistente corrispondente mantenendo ?lang=.
                    boolean crossModuleByReferer =
                        refererHost != null &&
                        LOCALBOX_MODULE_HOSTS.contains(refererHost) &&
                        !refererHost.equals(host);
                    boolean crossModuleByActiveHost =
                        refererHost == null &&
                        request.hasGesture() &&
                        activeModuleHost != null &&
                        !activeModuleHost.equals(host);

                    if (crossModuleByReferer || crossModuleByActiveHost) {
                        openInShell(view, rawUrl);
                        return true;
                    }
                }

                return false;
            }

            // Link esterni (Trenitalia, Google Maps, prenotazioni, social, ecc.)
            if (request.isForMainFrame() || request.hasGesture()) {
                openExternalUri(uri);
                return true;
            }

            // Sub-frame embedded automatici di terze parti caricati senza interazione utente
            return false;
        }
    }
}
