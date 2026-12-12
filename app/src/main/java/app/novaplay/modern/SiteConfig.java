package app.novaplay.modern;

import java.util.Locale;

/**
 * The one website this app is a front end for.
 *
 * The app's own pages are served from {@code https://<site>/__nova/...} (see MainActivity.intercept), so the page's
 * requests to the site are same-origin: they carry the site's cookies and Referer, and need no CORS permission.
 */
final class SiteConfig {
    static final String HOST = "www.freepornvideos.xxx";
    /** The registrable domain: the site itself and everything under it count as the site. */
    static final String DOMAIN = "freepornvideos.xxx";
    static final String ORIGIN = "https://" + HOST;
    /** What a visitor on the site's own pages sends as Referer. */
    static final String ROOT = ORIGIN + "/";
    /** Requests for this path on the site's host are answered from the app's assets, never from the network. */
    static final String UI_PATH = "/__nova/";
    static final String UI_PAGE = ORIGIN + UI_PATH + "index.html";

    private SiteConfig() {
    }

    /** True for the site's own host names (the site and any sub-domain). */
    static boolean isSite(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals(DOMAIN) || h.endsWith("." + DOMAIN);
    }

    /** True for the host that serves the app's own pages. */
    static boolean isUiHost(String host) {
        return host != null && (host.equalsIgnoreCase(HOST) || host.equalsIgnoreCase(DOMAIN));
    }
}
