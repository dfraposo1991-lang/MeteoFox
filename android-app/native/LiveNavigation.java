package pt.meteofox.visual;

import java.net.URI;

/** Exact, HTTPS-only top-level origin. No arbitrary intent or native bridge. */
final class LiveNavigation {
    static final String ORIGIN = "https://meteofox.pt";
    static final String START = ORIGIN + "/mapa.html";

    static boolean owned(String url) {
        try {
            URI uri = URI.create(url);
            return "https".equalsIgnoreCase(uri.getScheme())
                && "meteofox.pt".equalsIgnoreCase(uri.getHost())
                && uri.getRawUserInfo() == null
                && (uri.getPort() == -1 || uri.getPort() == 443);
        } catch (IllegalArgumentException | NullPointerException ex) {
            return false;
        }
    }

    static boolean externalHttps(String url) {
        try {
            URI uri = URI.create(url);
            return "https".equalsIgnoreCase(uri.getScheme())
                && uri.getHost() != null && uri.getRawUserInfo() == null
                && !owned(url);
        } catch (IllegalArgumentException | NullPointerException ex) {
            return false;
        }
    }

    private LiveNavigation() {}
}
