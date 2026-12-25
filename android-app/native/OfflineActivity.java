package pt.meteofox.visual;

import android.os.Bundle;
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
        android.widget.Toast.makeText(this, "Interface de reserva: confirma o RUN e a disponibilidade dos dados.", android.widget.Toast.LENGTH_LONG).show();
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
