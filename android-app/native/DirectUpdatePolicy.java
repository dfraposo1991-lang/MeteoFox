package pt.meteofox.visual;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Only the project's designated stable release and canonical versioned APK assets. */
final class DirectUpdatePolicy {
    static final String TAG = "android-stable";
    static final String API = "https://api.github.com/repos/dfraposo1991-lang/MeteoFox/releases/tags/" + TAG;
    private static final String DOWNLOAD = "https://github.com/dfraposo1991-lang/MeteoFox/releases/download/" + TAG + "/";
    private static final Pattern NAME = Pattern.compile("MeteoFox-((?:0|[1-9][0-9]{0,5})\\.(?:0|[1-9][0-9]{0,5})\\.(?:0|[1-9][0-9]{0,5}))-c([1-9][0-9]{0,9})\\.apk");

    static boolean stable(String tag, boolean draft, boolean prerelease) {
        return TAG.equals(tag) && !draft && !prerelease;
    }

    static Candidate candidate(String name, String url, String state, long currentCode) {
        if (name == null || url == null || !"uploaded".equals(state) || currentCode < 1) return null;
        Matcher match = NAME.matcher(name);
        if (!match.matches() || !(DOWNLOAD + name).equals(url)) return null;
        try {
            long code = Long.parseLong(match.group(2));
            if (code > 2100000000L || code <= currentCode) return null;
            return new Candidate(match.group(1), code, url);
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    static final class Candidate {
        final String version;
        final long code;
        final String url;
        Candidate(String version, long code, String url) {
            this.version = version;
            this.code = code;
            this.url = url;
        }
    }

    private DirectUpdatePolicy() {}
}
