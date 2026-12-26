package pt.meteofox.visual;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.GeolocationPermissions;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import org.json.JSONObject;

/**
 * Live web interface in an ordinary WebView, without a Capacitor/JS native bridge.
 * The bundled interface is a separate internal Activity and does not load in parallel.
 */
public class MainActivity extends AppCompatActivity {
    private static final String LOCAL = "https://localhost/";
    private static final String LIVE = LiveNavigation.ORIGIN + "/";
    private static final String EMPTY = "<!doctype html><meta charset=utf-8><title>MeteoFox</title>";
    private static final String MIGRATION = "live_preferences_v1";
    private static final int REQUEST_LOCATION = 241;
    private static final String LOCATION_PROMPTED = "summary_location_prompted_v1";
    private static final String[] PREFERENCES = {
        "meteofox.language", "meteofox.main-map.camera.v1", "meteofox.relief.legend.v1",
        "meteofox.mobile.timeline.controls.v1", "mf-fir-visible", "mf-map-tour-completed"
    };
    private static final int READ = 1, WRITE = 2, BROWSE = 3, ERROR = 4;
    private static final long MIGRATION_TIMEOUT_MS = 3000, LOAD_TIMEOUT_MS = 15000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private FrameLayout root, webContainer;
    private LinearLayout status;
    private ProgressBar spinner;
    private TextView message;
    private Button retry, reserve;
    private WebView web;
    private int phase;
    private boolean phaseHandled, firstCommit, disposed;
    private JSONObject migrated = new JSONObject();
    private GeolocationPermissions.Callback locationCallback;
    private WebView locationView;
    private String locationOrigin;
    private boolean locationPermissionInFlight;

    @Override public void onCreate(Bundle state) {
        setTheme(R.style.AppTheme_NoActionBar);
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        root = new FrameLayout(this);
        webContainer = new FrameLayout(this);
        root.addView(webContainer, new FrameLayout.LayoutParams(-1, -1));
        status = new LinearLayout(this);
        status.setOrientation(LinearLayout.VERTICAL);
        status.setGravity(Gravity.CENTER);
        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        status.setPadding(padding, padding, padding, padding);
        status.setBackgroundColor(0xfffafafa);
        spinner = new ProgressBar(this);
        message = new TextView(this);
        message.setTextColor(0xff263238);
        message.setTextSize(17);
        message.setGravity(Gravity.CENTER);
        message.setPadding(0, padding, 0, padding);
        retry = new Button(this);
        retry.setText("Tentar novamente");
        retry.setOnClickListener(v -> start());
        reserve = new Button(this);
        reserve.setText("Abrir interface de reserva");
        reserve.setOnClickListener(v -> {
            stopWeb();
            status.setVisibility(View.VISIBLE);
            startActivity(new Intent(this, OfflineActivity.class));
        });
        status.addView(spinner);
        status.addView(message);
        status.addView(retry);
        status.addView(reserve);
        root.addView(status, new FrameLayout.LayoutParams(-1, -1));
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            int system = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
            int ime = WindowInsetsCompat.Type.ime();
            Insets bars = insets.getInsets(system);
            Insets keyboard = insets.getInsets(ime);
            v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard.bottom));
            // The native container owns these margins. Modern WebView versions
            // also expose them to the website via CSS safe-area-inset-*, so
            // forward zero for handled types, not the original insets or a
            // blanket CONSUMED (which would suppress future notifications).
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(system | ime, Insets.NONE)
                .build();
        });
        setContentView(root);
        ViewCompat.requestApplyInsets(root);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (web != null && phase == BROWSE && web.canGoBack()) web.goBack();
                else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
        start();
    }

    private void start() {
        if (disposed) return;
        stopWeb();
        phase = READ;
        firstCommit = false;
        phaseHandled = false;
        migrated = new JSONObject();
        message.setText("A abrir MeteoFox…");
        spinner.setVisibility(View.VISIBLE);
        retry.setVisibility(View.GONE);
        reserve.setVisibility(View.GONE);
        status.setVisibility(View.VISIBLE);
        WebView view = new WebView(this);
        web = view;
        webContainer.addView(view, new FrameLayout.LayoutParams(-1, -1));
        ViewCompat.requestApplyInsets(root);
        // Render behind the opaque native progress panel. A hidden WebView
        // can defer page-commit callbacks on some devices.
        view.setVisibility(View.VISIBLE);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setGeolocationEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        WebView.setWebContentsDebuggingEnabled(false);
        view.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                // No location access for embedded third-party origins, local reserve,
                // migration pages, map or external navigation. Never retain a web grant.
                requestSummaryLocation(view, origin, callback);
            }
            @Override public void onGeolocationPermissionsHidePrompt() { clearLocationCallback(view); }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                String url = request.getUrl().toString();
                if (phase == BROWSE && LiveNavigation.owned(url)) return false;
                // External redirects are never launched; only an explicit HTTPS link.
                if (phase == BROWSE && request.hasGesture() && LiveNavigation.externalHttps(url)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (ActivityNotFoundException ex) {
                        Toast.makeText(MainActivity.this, "Não foi possível abrir a ligação.", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }

            @Override public void onPageStarted(WebView w, String url, android.graphics.Bitmap icon) {
                if (w != web) return;
                if (phase == BROWSE && !LiveNavigation.owned(url)) {
                    fail(w, "A navegação foi interrompida por segurança.");
                }
            }

            @Override public void onPageFinished(WebView w, String url) {
                if (w != web) return;
                if (phase == BROWSE) {
                    applyPortalLayout(w, url);
                    return;
                }
                if (phaseHandled) return;
                if (phase == READ) readPreferences(w);
                else if (phase == WRITE) writePreferences(w);
            }

            @Override public void onPageCommitVisible(WebView w, String url) {
                if (w == web && phase == BROWSE && LiveNavigation.owned(url)
                    && (firstCommit || LiveNavigation.START.equals(url))) {
                    handler.removeCallbacksAndMessages(null);
                    if (!firstCommit) {
                        firstCommit = true;
                        android.util.Log.i("MeteoFoxLive", "live-ready");
                        w.clearHistory();
                        DirectUpdate.check(MainActivity.this);
                    }
                    applyPortalLayout(w, url);
                    w.setVisibility(View.VISIBLE);
                    status.setVisibility(View.GONE);
                }
            }

            @Override public void onReceivedError(WebView w, WebResourceRequest request, WebResourceError error) {
                if (w == web && phase == BROWSE && request.isForMainFrame())
                    fail(w, "Não foi possível abrir meteofox.pt.");
            }

            @Override public void onReceivedHttpError(WebView w, WebResourceRequest request, WebResourceResponse error) {
                if (w == web && phase == BROWSE && request.isForMainFrame())
                    fail(w, "O site está temporariamente indisponível.");
            }

            @Override public void onReceivedSslError(WebView w, SslErrorHandler ssl, SslError error) {
                ssl.cancel();
                if (w == web && phase == BROWSE && !firstCommit)
                    fail(w, "Não foi possível estabelecer uma ligação segura.");
            }

            @Override public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail detail) {
                if (w == web) {
                    clearLocationCallback(w);
                    web = null;
                    webContainer.removeView(w);
                    w.destroy();
                    showError("A interface foi interrompida.");
                }
                return true;
            }
        });

        if (getPreferences(MODE_PRIVATE).getBoolean(MIGRATION, false)) beginLive(view);
        else {
            // LocalStorage is origin-specific. Read only known UI preferences
            // from a synthetic empty page, never load the old map in parallel.
            phase = READ;
            view.loadDataWithBaseURL(LOCAL, EMPTY, "text/html", "UTF-8", LOCAL);
            handler.postDelayed(() -> { if (view == web && phase != BROWSE && phase != ERROR) beginLive(view); }, MIGRATION_TIMEOUT_MS);
        }
    }

    /**
     * The old mobile portal sets a zero scroll margin against a fixed masthead.
     * Keep tab headings below the actual masthead in our embedded Android
     * surface only. No site files or desktop behavior are modified.
     */
    private void applyPortalLayout(WebView view, String url) {
        if (view != web || !LiveNavigation.owned(url) || !LiveNavigation.owned(view.getUrl())) return;
        String path = Uri.parse(url).getPath();
        if (!"/index.html".equals(path) && !"/".equals(path)) return;
        String script = "(function(){if(location.origin!=='https://meteofox.pt'||"
            + "!(location.pathname==='/index.html'||location.pathname==='/'))return;"
            + "function apply(){const header=document.querySelector('.visual-masthead'),"
            + "dashboard=document.getElementById('visual-dados');if(!header||!dashboard)return;"
            + "if(document.getElementById('mf-native-portal-masthead'))return;"
            + "const st=document.createElement('style');st.id='mf-native-portal-masthead';"
            + "st.textContent='html.mf-android body.visual-trial #visual-dados{"
            + "scroll-margin-top:calc(var(--mf-native-masthead-height,var(--visual-nav-height,66px)) + 2px)!important}"
            + "html.mf-android body.visual-trial:not(:has(#overview.active,#models.active)) #mfPlaceBar{display:none!important}';"
            + "document.head.appendChild(st);"
            + "const sync=()=>document.documentElement.style.setProperty('--mf-native-masthead-height',"
            + "Math.ceil(header.getBoundingClientRect().height)+'px');sync();"
            + "if(window.ResizeObserver)new ResizeObserver(sync).observe(header);"
            + "window.addEventListener('resize',sync,{passive:true});}"
            + "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply,{once:true});"
            + "else apply();})()";
        view.evaluateJavascript(script, null);
    }

    private void readPreferences(WebView view) {
        phaseHandled = true;
        String keys = new org.json.JSONArray(java.util.Arrays.asList(PREFERENCES)).toString();
        String script = "(function(){if(location.origin!=='https://localhost')return null;"
            + "let o={};try{for(const k of " + keys + "){let v=localStorage.getItem(k);"
            + "if(v!==null&&v.length<=256)o[k]=v;}return o;}catch(e){return null;}})()";
        view.evaluateJavascript(script, result -> {
            if (view != web || phase != READ) return;
            try {
                JSONObject incoming = new JSONObject(result);
                for (String key : PREFERENCES) {
                    Object value = incoming.opt(key);
                    if (value instanceof String && ((String)value).length() <= 256)
                        migrated.put(key, value);
                }
                if (migrated.length() == 0) {
                    getPreferences(MODE_PRIVATE).edit().putBoolean(MIGRATION, true).apply();
                    android.util.Log.i("MeteoFoxLive", "preferences-empty");
                    beginLive(view);
                    return;
                }
                phase = WRITE;
                phaseHandled = false;
                view.loadDataWithBaseURL(LIVE, EMPTY, "text/html", "UTF-8", LIVE);
            } catch (Exception ex) {
                beginLive(view);
            }
        });
    }

    private void writePreferences(WebView view) {
        phaseHandled = true;
        // JSON string literal is escaped by JSONObject.quote. No forecast data,
        // warnings cache, cookies, or arbitrary storage entries are copied.
        String payload = JSONObject.quote(migrated.toString()).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        String script = "(function(){if(location.origin!=='https://meteofox.pt')return false;"
            + "try{const o=JSON.parse(" + payload + ");for(const k of Object.keys(o))"
            + "if(localStorage.getItem(k)===null)localStorage.setItem(k,o[k]);return true;}catch(e){return false;}})()";
        view.evaluateJavascript(script, result -> {
            if (view != web || phase != WRITE) return;
            if ("true".equals(result)) {
                getPreferences(MODE_PRIVATE).edit().putBoolean(MIGRATION, true).apply();
                android.util.Log.i("MeteoFoxLive", "preferences-migrated");
            }
            beginLive(view);
        });
    }

    private void beginLive(WebView view) {
        if (view != web || disposed || phase == ERROR) return;
        handler.removeCallbacksAndMessages(null);
        phase = BROWSE;
        phaseHandled = false;
        view.loadUrl(LiveNavigation.START);
        handler.postDelayed(() -> {
            if (view == web && phase == BROWSE && !firstCommit)
                fail(view, "A ligação está a demorar mais do que o esperado.");
        }, LOAD_TIMEOUT_MS);
    }

    private void fail(WebView view, String reason) {
        if (view != web || phase == ERROR) return;
        stopWeb();
        showError(reason);
    }

    private void showError(String reason) {
        phase = ERROR;
        android.util.Log.i("MeteoFoxLive", "live-unavailable");
        handler.removeCallbacksAndMessages(null);
        spinner.setVisibility(View.GONE);
        message.setText(reason + "\n\nPodes tentar novamente ou abrir a interface de reserva. Os dados podem estar desatualizados ou indisponíveis sem ligação.");
        retry.setVisibility(View.VISIBLE);
        reserve.setVisibility(View.VISIBLE);
        status.setVisibility(View.VISIBLE);
    }

    private boolean foregroundLocationGranted() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isSummaryLocationOrigin(WebView view, String origin) {
        if (disposed || view != web || phase != BROWSE || !LiveNavigation.locationOrigin(origin)
            || !LiveNavigation.owned(view.getUrl())) return false;
        Uri url = Uri.parse(view.getUrl());
        String path = url.getPath();
        String tab = url.getQueryParameter("tab");
        return ("/index.html".equals(path) || "/".equals(path))
            && (tab == null || "overview".equals(tab)) && !"auto".equals(url.getQueryParameter("avisos"));
    }

    private void requestSummaryLocation(WebView view, String origin, GeolocationPermissions.Callback callback) {
        boolean permittedPage = isSummaryLocationOrigin(view, origin);
        android.util.Log.i("MeteoFoxLocation", "request origin-ok=" + LiveNavigation.locationOrigin(origin)
            + " page-ok=" + permittedPage + " phase=" + phase);
        if (!permittedPage) { callback.invoke(origin, false, false); return; }
        if (foregroundLocationGranted()) { android.util.Log.i("MeteoFoxLocation", "foreground-already-granted"); callback.invoke(origin, true, false); return; }
        // Request the foreground system consent only once automatically. A denial
        // leaves the manual choices usable; system Settings can grant access later.
        if (locationPermissionInFlight || getPreferences(MODE_PRIVATE).getBoolean(LOCATION_PROMPTED, false)) {
            callback.invoke(origin, false, false);
            return;
        }
        locationCallback = callback;
        locationOrigin = origin;
        locationView = view;
        locationPermissionInFlight = true;
        getPreferences(MODE_PRIVATE).edit().putBoolean(LOCATION_PROMPTED, true).apply();
        android.util.Log.i("MeteoFoxLocation", "requesting-foreground-consent");
        requestPermissions(new String[] { Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION }, REQUEST_LOCATION);
    }

    private void clearLocationCallback(WebView view) {
        if (locationView != view) return;
        locationCallback = null;
        locationOrigin = null;
        locationView = null;
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != REQUEST_LOCATION) return;
        locationPermissionInFlight = false;
        GeolocationPermissions.Callback callback = locationCallback;
        WebView view = locationView;
        String origin = locationOrigin;
        if (callback != null) {
            boolean allow = view != null && isSummaryLocationOrigin(view, origin) && foregroundLocationGranted();
            clearLocationCallback(view);
            android.util.Log.i("MeteoFoxLocation", "foreground-result=" + allow);
            callback.invoke(origin, allow, false);
        }
    }

    private void stopWeb() {
        handler.removeCallbacksAndMessages(null);
        if (web != null) {
            WebView old = web;
            clearLocationCallback(old);
            web = null;
            old.stopLoading();
            webContainer.removeView(old);
            old.destroy();
        }
    }

    @Override protected void onDestroy() {
        disposed = true;
        stopWeb();
        super.onDestroy();
    }
}
