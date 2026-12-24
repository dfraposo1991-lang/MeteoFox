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
import java.net.URI;
import java.net.URISyntaxException;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;

public class MainActivity extends BridgeActivity {
    private static final String FORECAST_SITE = "https://dfraposo1991-lang.github.io/MeteoFox";
    private static final Pattern WEATHER_PATH = Pattern.compile(
        "/(?:(?:data|produtos_area_b|produtos_experimentais)/|forecast_)"
            + "[a-zA-Z0-9_./-]+\\.(?:json|json\\.gz|png|jpg|webp)|/meteofox_ecmwf_manifest\\.json"
    );

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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
            for (int hops = 0; ; hops++) {
                connection = (HttpURLConnection) url.openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(5000);
                connection.setReadTimeout(10000);
                connection.setRequestProperty("Accept-Encoding", "identity");
                connection.setRequestProperty("Cache-Control", "no-cache");
                int status = connection.getResponseCode();
                if (status == HttpURLConnection.HTTP_OK) break;
                String location = connection.getHeaderField("Location");
                connection.disconnect();
                url = WeatherRedirect.next(url, location, status, hops, path, query);
                if (url == null) return null;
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

// Keep the Pages URL as bootstrap until the custom domain is active.
// A redirect may change the origin and strip the project prefix only.
final class WeatherRedirect {
    static URL next(URL current, String location, int status, int hops,
                    String path, String query) throws IOException {
        if (hops >= 3 || location == null || location.isEmpty()
                || (status != 301 && status != 302 && status != 307 && status != 308)) return null;
        try {
            URI target = current.toURI().resolve(new URI(location));
            String host = target.getHost();
            if (!"https".equalsIgnoreCase(target.getScheme()) || host == null
                    || target.getRawUserInfo() != null || target.getRawFragment() != null
                    || (target.getPort() != -1 && target.getPort() != 443)) return null;
            boolean pages = "dfraposo1991-lang.github.io".equalsIgnoreCase(host);
            if (!pages && !"meteofox.pt".equalsIgnoreCase(host)
                    && !"www.meteofox.pt".equalsIgnoreCase(host)) return null;
            String expected = (pages ? "/MeteoFox" : "") + path;
            if (!expected.equals(target.getRawPath())) return null;
            URL next = new URL("https://" + host + expected + (query == null ? "" : "?" + query));
            return next.toExternalForm().equals(current.toExternalForm()) ? null : next;
        } catch (URISyntaxException | IllegalArgumentException invalid) {
            return null;
        }
    }
}
