package app.novaplay.modern;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.util.DisplayMetrics;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.ConnectException;
import java.net.NoRouteToHostException;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.text.SimpleDateFormat;
import java.util.Collections;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;

/**
 * Takes the feedback a person typed into the app and sends it to the developer in the background. The form never says
 * how: it shows "sent" or "could not send". A build without a mail login (the public build) has no feedback at all
 * ({@link #configured()} is false and the page hides the form).
 *
 * The login comes from the build (BuildConfig.FB_*), which gets it from the environment of a private build and never
 * from the repository.
 */
final class FeedbackMail {
    private FeedbackMail() {
    }

    /** Called on a background thread when a send ends. {@code code} is "" on success, "offline" or "failed". */
    interface Done {
        void done(String id, boolean ok, String code);
    }

    private static final long WAIT_MS = 20000;
    private static final int PER_DAY = 12;
    private static final Object LOCK = new Object();
    private static boolean busy;
    private static long lastOk;
    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor(new ThreadFactory() {
        @Override
        public Thread newThread(Runnable r) {
            Thread t = new Thread(r, "feedback");
            t.setDaemon(true);
            return t;
        }
    });

    /** Does this build have a mail login? */
    static boolean configured() {
        return !BuildConfig.FB_HOST.isEmpty() && !BuildConfig.FB_USER.isEmpty() && !BuildConfig.FB_PASS.isEmpty() && !BuildConfig.FB_TO.isEmpty();
    }

    /**
     * Starts sending. Returns "" when it started (the answer follows through {@code done}); otherwise at once
     * "off" (no feedback in this build), "bad" (nothing to send), "busy" (one is on its way), "wait" (one was just sent)
     * or "limit" (a lot was sent today).
     */
    static String submit(final Context context, String json, final Done done) {
        if (!configured()) return "off";
        final Context app = context.getApplicationContext();
        final String callId;
        final FeedbackEmail.Input in = new FeedbackEmail.Input();
        try {
            JSONObject o = new JSONObject(json == null ? "{}" : json);
            callId = o.optString("id", "");
            in.kind = o.optString("kind", "other");
            in.message = o.optString("message", "");
            in.contact = o.optString("contact", "");
            in.tech = o.optString("tech", "");
            in.source = o.optString("source", "settings");
        } catch (Exception e) {
            return "bad";
        }
        if (FeedbackEmail.block(in.message, FeedbackEmail.MAX_MESSAGE).length() < 5) return "bad";
        SharedPreferences sp = app.getSharedPreferences("nr_feedback", Context.MODE_PRIVATE);
        String today = new SimpleDateFormat("yyyyMMdd", Locale.US).format(new Date());
        synchronized (LOCK) {
            if (busy) return "busy";
            if (System.currentTimeMillis() - lastOk < WAIT_MS) return "wait";
            if (today.equals(sp.getString("day", "")) && sp.getInt("n", 0) >= PER_DAY) return "limit";
            busy = true;
        }
        fill(app, sp, in);
        WORKER.execute(new Runnable() {
            @Override
            public void run() {
                boolean ok = false;
                String code = "failed";
                try {
                    send(app, in);
                    ok = true;
                    code = "";
                    MediaLog.add("feedback: sent");
                } catch (IOException e) {
                    code = offline(e) ? "offline" : "failed";
                    MediaLog.add("feedback: not sent (" + e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage()) + ")");
                } catch (RuntimeException e) {
                    MediaLog.add("feedback: not sent (" + e.getClass().getSimpleName() + ")");
                }
                synchronized (LOCK) {
                    busy = false;
                    if (ok) lastOk = System.currentTimeMillis();
                }
                if (ok) count(app);
                try {
                    done.done(callId, ok, code);
                } catch (RuntimeException ignored) {
                    // the page is gone; the message was sent anyway
                }
            }
        });
        return "";
    }

    private static void send(Context app, FeedbackEmail.Input in) throws IOException {
        FeedbackEmail.Result r = FeedbackEmail.build(in, BuildConfig.FB_USER, BuildConfig.FB_TO, banner(app));
        SmtpClient.Config c = new SmtpClient.Config();
        c.host = BuildConfig.FB_HOST;
        c.port = BuildConfig.FB_PORT;
        c.user = BuildConfig.FB_USER;
        c.password = BuildConfig.FB_PASS;
        SmtpClient.send(c, BuildConfig.FB_USER, Collections.singletonList(BuildConfig.FB_TO), r.mime);
    }

    /** No connection (or none that reaches the mail server) rather than a refusal. */
    private static boolean offline(IOException e) {
        return e instanceof UnknownHostException || e instanceof ConnectException || e instanceof NoRouteToHostException
                || e instanceof SocketTimeoutException || e instanceof SocketException;
    }

    private static byte[] banner(Context app) {
        InputStream in = null;
        try {
            in = app.getAssets().open("mail/banner.png");
            ByteArrayOutputStream out = new ByteArrayOutputStream(80 * 1024);
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toByteArray();
        } catch (IOException e) {
            return null; // the mail then carries a plain text banner
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (IOException ignored) {
                    // nothing to do
                }
            }
        }
    }

    private static void count(Context app) {
        SharedPreferences sp = app.getSharedPreferences("nr_feedback", Context.MODE_PRIVATE);
        String today = new SimpleDateFormat("yyyyMMdd", Locale.US).format(new Date());
        int n = today.equals(sp.getString("day", "")) ? sp.getInt("n", 0) : 0;
        sp.edit().putString("day", today).putInt("n", n + 1).apply();
    }

    /* ---------- what the mail says about the phone ---------- */

    @SuppressWarnings("deprecation")
    private static void fill(Context app, SharedPreferences sp, FeedbackEmail.Input in) {
        in.id = "NR-" + UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
        in.timeMs = System.currentTimeMillis();
        try {
            PackageInfo pi = app.getPackageManager().getPackageInfo(app.getPackageName(), 0);
            in.appVersion = pi.versionName == null ? "" : pi.versionName;
            in.appCode = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception ignored) {
            in.appVersion = "";
        }
        String make = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.trim();
        String model = Build.MODEL == null ? "" : Build.MODEL.trim();
        if (!make.isEmpty()) make = make.substring(0, 1).toUpperCase(Locale.ROOT) + make.substring(1);
        in.phone = model.toLowerCase(Locale.ROOT).startsWith(make.toLowerCase(Locale.ROOT)) ? model : (make + " " + model).trim();
        in.android = Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")";
        try {
            DisplayMetrics dm = app.getResources().getDisplayMetrics();
            in.screen = Math.round(dm.widthPixels / dm.density) + " \u00d7 " + Math.round(dm.heightPixels / dm.density) + " dp \u00b7 " + dm.densityDpi + " dpi";
        } catch (RuntimeException ignored) {
            in.screen = "";
        }
        in.network = network(app);
        in.language = Locale.getDefault().toLanguageTag() + " \u00b7 " + TimeZone.getDefault().getID();
        String iid = sp.getString("iid", "");
        if (iid.isEmpty()) {
            iid = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
            sp.edit().putString("iid", iid).apply();
        }
        in.installId = iid;
    }

    @SuppressWarnings("deprecation")
    private static String network(Context app) {
        try {
            ConnectivityManager cm = (ConnectivityManager) app.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return "";
            Network act = cm.getActiveNetwork();
            NetworkCapabilities nc = act == null ? null : cm.getNetworkCapabilities(act);
            String kind = "Offline";
            if (nc != null) {
                if (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) kind = "Wi-Fi";
                else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) kind = "Mobile data";
                else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) kind = "Ethernet";
                else kind = "Other";
            }
            boolean vpn = false;
            for (Network n : cm.getAllNetworks()) {
                NetworkCapabilities c = cm.getNetworkCapabilities(n);
                if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) vpn = true;
            }
            return vpn ? kind + " \u00b7 VPN on" : kind;
        } catch (RuntimeException e) {
            return "";
        }
    }
}
