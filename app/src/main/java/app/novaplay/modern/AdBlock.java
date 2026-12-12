package app.novaplay.modern;

import android.content.Context;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Network-level ad/tracker blocking. assets/hosts.txt is built from EasyList, EasyPrivacy and
 * uBlock Origin filter lists (domain rules only). Requests to a listed host, or to any of its
 * sub-domains, are answered with an empty response before they leave the phone.
 *
 * The site's own hosts are never blocked, and neither is any host the page said it is about to play or download
 * video from (see {@link #allow}): a block list must not be able to break the video the person asked for.
 */
final class AdBlock {
    private static final HashSet<String> HOSTS = new HashSet<String>(1 << 17);
    private static final Set<String> ALLOWED = Collections.newSetFromMap(new ConcurrentHashMap<String, Boolean>());
    private static volatile boolean ready = false;
    private static volatile int blocked = 0;

    private AdBlock() {
    }

    static void init(final Context ctx) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    BufferedReader r = new BufferedReader(new InputStreamReader(ctx.getAssets().open("hosts.txt"), "UTF-8"));
                    HashSet<String> tmp = new HashSet<String>(1 << 17);
                    String line;
                    while ((line = r.readLine()) != null) {
                        line = line.trim();
                        if (!line.isEmpty()) tmp.add(line);
                    }
                    r.close();
                    HOSTS.addAll(tmp);
                    ready = true;
                } catch (Exception ignored) {
                    // blocking stays off if the list cannot be read
                }
            }
        }, "adblock-init").start();
    }

    /** Never block [host] (nor its sub-domains) from now on: it serves the video the page is about to play. */
    static void allow(String host) {
        if (host == null || host.isEmpty()) return;
        ALLOWED.add(host.toLowerCase(Locale.ROOT));
    }

    /** How many requests were answered with an empty response since the app started. */
    static int blockedCount() {
        return blocked;
    }

    static int listSize() {
        return HOSTS.size();
    }

    static boolean isBlocked(String host) {
        if (!ready || host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        if (SiteConfig.isSite(h) || inAllowed(h)) return false;
        while (true) {
            if (HOSTS.contains(h)) {
                blocked++;
                return true;
            }
            int i = h.indexOf('.');
            if (i < 0) return false;
            String rest = h.substring(i + 1);
            if (rest.indexOf('.') < 0) return false; // never test a bare TLD
            h = rest;
        }
    }

    private static boolean inAllowed(String host) {
        if (ALLOWED.isEmpty()) return false;
        String x = host;
        while (true) {
            if (ALLOWED.contains(x)) return true;
            int i = x.indexOf('.');
            if (i < 0) return false;
            x = x.substring(i + 1);
            if (x.indexOf('.') < 0) return ALLOWED.contains(x);
        }
    }
}
