import java.net.URL;

// Run with assertions enabled against the standalone WeatherRedirect class.
public class WeatherRedirectTest {
    public static void main(String[] args) throws Exception {
        String path = "/data/avisos.json";
        String query = "t=42&name=a%2Bb";
        URL old = new URL("https://dfraposo1991-lang.github.io/MeteoFox" + path + "?" + query);
        for (String host : new String[]{"meteofox.pt", "www.meteofox.pt"}) {
            String dest = "https://" + host + path;
            for (int code : new int[]{301, 302, 307, 308}) {
                URL next = WeatherRedirect.next(old, dest, code, 0, path, query);
                assert next.toExternalForm().equals(dest + "?" + query);
                assert WeatherRedirect.next(next, dest, code, 1, path, query) == null;
                assert WeatherRedirect.next(next, old.toString(), code, 2, path, query)
                    .toExternalForm().equals(old.toString());
                assert WeatherRedirect.next(old, dest, code, 3, path, query) == null;
            }
            for (int code : new int[]{200, 303, 404, 500})
                assert WeatherRedirect.next(old, dest, code, 0, path, query) == null;
        }
        for (String bad : new String[]{null, "", "http://meteofox.pt", "https://meteofox.pt.example",
                "https://meteofox.pt:8443", "https://user@meteofox.pt", "https://meteofox.pt/other",
                "https://meteofox.pt/%2e%2e", "https://[bad", "https://example.org"})
            assert WeatherRedirect.next(old, bad == null ? null : bad + path, 302, 0, path, query) == null;
        System.out.println("WeatherRedirect OK");
    }
}
