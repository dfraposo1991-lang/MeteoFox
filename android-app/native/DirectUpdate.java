package pt.meteofox.visual;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.net.URL;
import java.nio.charset.StandardCharsets;

import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * An optional notice for manually distributed APKs. Nothing is downloaded or
 * installed by the app. Failures never interrupt startup or map navigation.
 */
final class DirectUpdate {
    private static final long INTERVAL = 24 * 60 * 60 * 1000L;
    private static final int MAX_BYTES = 64 * 1024;
    private static final String PREFS = "meteofox_direct_update";
    private static final String LAST_ATTEMPT = "last_attempt";
    private static final String PLAY = "com.android.vending";
    private static final int TIMEOUT = 5000;

    static synchronized void check(Activity activity) {
        final Context context = activity.getApplicationContext();
        final PackageManager manager = context.getPackageManager();
        final String app = context.getPackageName();
        // Direct stable identity only; debug/rehearsal parallel packages never receive offers.
        if (!"pt.meteofox.app".equals(app)) return;
        try {
            String installer;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                installer = manager.getInstallSourceInfo(app).getInstallingPackageName();
            } else {
                installer = manager.getInstallerPackageName(app);
            }
            if (PLAY.equals(installer)) return;
            PackageInfo info = manager.getPackageInfo(app, 0);
            final long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode() : info.versionCode;
            if (code < 1) return;
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            long now = System.currentTimeMillis();
            long last = prefs.getLong(LAST_ATTEMPT, 0L);
            if (last > 0 && now >= last && now - last < INTERVAL) return;
            // Throttle attempts, not just successes: no retry loops when offline.
            prefs.edit().putLong(LAST_ATTEMPT, now).apply();
            WeakReference<Activity> ref = new WeakReference<>(activity);
            Thread worker = new Thread(() -> {
                DirectUpdatePolicy.Candidate latest = fetch(code);
                if (latest == null) return;
                Activity active = ref.get();
                if (active == null) return;
                active.runOnUiThread(() -> offer(ref.get(), latest));
            }, "MeteoFox-Update");
            worker.setDaemon(true);
            worker.start();
        } catch (Exception ignored) {
            // Installer/version identification unavailable: do not offer an update.
        }
    }

    private static DirectUpdatePolicy.Candidate fetch(long currentCode) {
        HttpsURLConnection connection = null;
        try {
            connection = (HttpsURLConnection) new URL(DirectUpdatePolicy.API).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(TIMEOUT);
            connection.setReadTimeout(TIMEOUT);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("User-Agent", "MeteoFox-Android");
            if (connection.getResponseCode() != 200) return null;
            if (connection.getContentLength() > MAX_BYTES) return null;
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            long deadline = android.os.SystemClock.elapsedRealtime() + TIMEOUT;
            try (InputStream input = connection.getInputStream()) {
                byte[] buffer = new byte[4096];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (bytes.size() + count > MAX_BYTES || android.os.SystemClock.elapsedRealtime() > deadline) return null;
                    bytes.write(buffer, 0, count);
                }
            }
            JSONObject release = new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
            // Reject missing or ill-typed metadata rather than treating it as stable.
            if (!(release.opt("draft") instanceof Boolean) || !(release.opt("prerelease") instanceof Boolean)
                || !DirectUpdatePolicy.stable(release.optString("tag_name", ""), release.getBoolean("draft"), release.getBoolean("prerelease"))) return null;
            JSONArray assets = release.getJSONArray("assets");
            DirectUpdatePolicy.Candidate best = null;
            // Ambiguous equal version code means release metadata is not safe to use.
            boolean ambiguous = false;
            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.optJSONObject(i);
                if (asset == null) continue;
                DirectUpdatePolicy.Candidate candidate = DirectUpdatePolicy.candidate(
                    asset.optString("name", ""), asset.optString("browser_download_url", ""), asset.optString("state", ""), currentCode);
                if (candidate == null) continue;
                if (best == null || candidate.code > best.code) {
                    best = candidate;
                    ambiguous = false;
                } else if (candidate.code == best.code) {
                    ambiguous = true;
                }
            }
            return ambiguous ? null : best;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static void offer(Activity activity, DirectUpdatePolicy.Candidate candidate) {
        if (activity == null || activity.isFinishing() || activity.isDestroyed() || !activity.hasWindowFocus()) return;
        new AlertDialog.Builder(activity)
            .setTitle("Nova versão disponível")
            .setMessage("O MeteoFox " + candidate.version + " está disponível. Podes descarregar o APK e confirmar a instalação no Android, sem desinstalar a aplicação.")
            .setNegativeButton("Mais tarde", null)
            .setPositiveButton("Descarregar", (dialog, which) -> {
                // A user tapping this button opens the verified release URL.
                // No REQUEST_INSTALL_PACKAGES permission, no background installs.
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(candidate.url));
                    intent.addCategory(Intent.CATEGORY_BROWSABLE);
                    activity.startActivity(intent);
                } catch (Exception ignored) {}
            })
            .show();
    }

    private DirectUpdate() {}
}
