package pt.meteofox.visual;

import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.FilterInputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;

public class OfflineActivity extends BridgeActivity {
    private static final String FORECAST_SITE = "https://meteofox.pt";
    private static final Pattern WEATHER_PATH = Pattern.compile(
        "/(?:(?:data|produtos_area_b|produtos_experimentais)/|(?:forecast_|meteofox_ecmwf_manifest))"
            + "[a-zA-Z0-9_./-]+\\.(?:json|json\\.gz|png|jpg|webp)"
    );

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Never allow device location in the local reserve WebView.
        getBridge().getWebView().getSettings().setGeolocationEnabled(false);
        attachReserveBanner();
        getBridge().getWebView().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                var uri = request.getUrl();
                String path = uri.getEncodedPath();
                if (request.isForMainFrame() || !"GET".equals(request.getMethod())
                    || !"https".equals(uri.getScheme()) || !"localhost".equals(uri.getHost())
                    || path == null || path.contains("..") || !WEATHER_PATH.matcher(path).matches()) {
                    return super.shouldInterceptRequest(view, request);
                }

                WebResourceResponse live = fetchWeather(path, uri.getEncodedQuery());
                return live != null ? live : super.shouldInterceptRequest(view, request);
            }
        });
    }

    /** A native status/navigation strip remains visible even if the bundled WebView
     * is waiting for online libraries or data. No claim that forecasts work offline. */
    private void attachReserveBanner() {
        ViewGroup content = findViewById(android.R.id.content);
        if (content == null || content.getChildCount() != 1) {
            new androidx.appcompat.app.AlertDialog.Builder(this)
                .setTitle("Interface de reserva")
                .setMessage("Os dados e bibliotecas em linha podem não estar disponíveis.")
                .setPositiveButton("Voltar à ligação em linha", (d, w) -> finish())
                .setNegativeButton("Continuar", null).show();
            return;
        }
        View original = content.getChildAt(0);
        content.removeView(original);
        LinearLayout shell = new LinearLayout(this);
        shell.setOrientation(LinearLayout.VERTICAL);
        LinearLayout banner = new LinearLayout(this);
        banner.setOrientation(LinearLayout.VERTICAL);
        banner.setGravity(Gravity.CENTER_HORIZONTAL);
        int px = Math.round(8 * getResources().getDisplayMetrics().density);
        banner.setPadding(px, px, px, px);
        banner.setBackgroundColor(0xff174b75);
        TextView status = new TextView(this);
        status.setText("Interface de reserva · Dados em linha podem estar indisponíveis. Confirma o RUN.");
        status.setTextColor(0xffffffff);
        status.setGravity(Gravity.CENTER);
        status.setTextSize(13);
        banner.addView(status, new LinearLayout.LayoutParams(-1, -2));
        Button back = new Button(this);
        back.setText("Voltar à ligação em linha");
        back.setOnClickListener(v -> finish());
        banner.addView(back, new LinearLayout.LayoutParams(-2, -2));
        shell.addView(banner, new LinearLayout.LayoutParams(-1, -2));
        FrameLayout body = new FrameLayout(this);
        body.addView(original, new FrameLayout.LayoutParams(-1, -1));
        shell.addView(body, new LinearLayout.LayoutParams(-1, 0, 1));
        content.addView(shell, new FrameLayout.LayoutParams(-1, -1));
    }

    private static WebResourceResponse fetchWeather(String path, String query) {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(FORECAST_SITE + path + (query == null ? "" : "?" + query));
            connection = (HttpURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(10000);
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("Cache-Control", "no-cache");
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                connection.disconnect();
                return null;
            }

            String mimeType = connection.getContentType();
            if (mimeType != null) mimeType = mimeType.split(";", 2)[0].trim();
            else mimeType = "application/octet-stream";
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            if (connection.getContentEncoding() != null) headers.put("Content-Encoding", connection.getContentEncoding());
            HttpURLConnection upstream = connection;
            var stream = new FilterInputStream(upstream.getInputStream()) {
                @Override public void close() throws IOException {
                    try {
                        super.close();
                    } finally {
                        upstream.disconnect();
                    }
                }
            };
            return new WebResourceResponse(mimeType, null, 200, "OK", headers, stream);
        } catch (IOException error) {
            if (connection != null) connection.disconnect();
            return null;
        }
    }
}
