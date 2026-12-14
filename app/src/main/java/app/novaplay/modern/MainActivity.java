package app.novaplay.modern;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.PictureInPictureParams;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Rational;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * NovaReel: a thin native shell. The whole UI lives in assets/ui (HTML, CSS, JS) and is served from the site's own
 * origin (https://site/__nova/...), so the page's requests to the site are same-origin: they carry the site's
 * cookies and Referer and need no CORS permission.
 * The shell adds what a web page cannot do on its own: downloads, picture-in-picture, fullscreen/orientation,
 * background playback, network-level ad blocking, a window onto the real site (Cloudflare check, login), a hidden
 * page that finds a video's address when the page's own parsing cannot, and the video fetched with the site's own
 * headers when the plain request is refused (see MediaProxy).
 */
public class MainActivity extends Activity {
    private static final int BG_DARK = 0xFF0D0D0F;

    /** The WebView's cookies for a URL, for the video requests MediaProxy makes. */
    private static final MediaProxy.Cookies COOKIES = new MediaProxy.Cookies() {
        @Override
        public String get(String url) {
            try {
                return CookieManager.getInstance().getCookie(url);
            } catch (Exception e) {
                return null;
            }
        }
    };

    private static final String PAGE = SiteConfig.UI_PAGE;

    private FrameLayout root;
    private WebView web;
    private String ua = "";
    /** Hands the video to the player over plain HTTP on 127.0.0.1 (see LocalMediaServer). */
    private LocalMediaServer media;
    /** The real site in a window of its own, above the app's page (Cloudflare check, login); null when closed. */
    private FrameLayout overlayBox;
    private WebView overlay;
    /** The hidden page that looks for a video's address (see startSniff); null when idle. */
    private WebView sniffer;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ArrayList<String> sniffFound = new ArrayList<String>();
    private String sniffId = "";
    /** When the page was last rebuilt after its process died (to give up if that keeps happening). */
    private final ArrayList<Long> rebuilds = new ArrayList<Long>();
    private volatile boolean playing = false;
    private volatile boolean autoPip = true;
    private boolean foreground = false;
    private boolean immersive = false;
    private boolean lightIcons = true;
    private int barsBg = BG_DARK;

    @Override
    protected void onCreate(Bundle state) {
        CrashLog.install(this); // first of all: a crash from here on leaves a report the next start can show
        super.onCreate(state);
        CrashLog.checkLastExit(this);
        AdBlock.init(getApplicationContext());

        root = new FrameLayout(this);
        root.setBackgroundColor(BG_DARK);
        setContentView(root);
        applyBars();

        web = createWebView();
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        media = new LocalMediaServer(ua, COOKIES);
        media.fetcher = new LocalMediaServer.Fetcher() {
            @Override
            public MediaProxy.Reply fetch(String url, Map<String, String> headers) {
                if (url.startsWith("file:///")) return LocalFile.reply(url, headers, downloadDir());
                return MediaProxy.fetch(url, headers, ua, COOKIES);
            }
        };
        web.loadUrl(PAGE);

        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
    }

    /** A WebView set up for the app's page (made again when the page's process dies, see recoverFromRenderGone). */
    private WebView createWebView() {
        WebView w = new WebView(this);
        w.setBackgroundColor(barsBg);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        if (ua.isEmpty()) ua = s.getUserAgentString();
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);

        w.addJavascriptInterface(new Bridge(), "NovaNative");
        w.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                try {
                    return intercept(request);
                } catch (RuntimeException e) {
                    // a request must never take the app down: the WebView then makes it itself
                    MediaLog.add("request filter error: " + LocalMediaServer.describe(e));
                    return null;
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                // the app page never navigates away; block redirects and pop-unders
                Uri u = request.getUrl();
                String path = u.getPath();
                return !(SiteConfig.isUiHost(u.getHost()) && path != null && path.startsWith(SiteConfig.UI_PATH));
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                recoverFromRenderGone(view, detail != null && detail.didCrash());
                return true; // handled: the app stays up
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override
            public Bitmap getDefaultVideoPoster() {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
            }

            /** Script errors of the app's page go into the log the "Page report" shows. */
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                if (m != null && m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    String src = m.sourceId() == null ? "" : m.sourceId().replaceFirst("^.*/", "");
                    MediaLog.add("js error: " + m.message() + " (" + src + ":" + m.lineNumber() + ")");
                }
                return true;
            }
        });
        return w;
    }

    /** The app's own pages, served as if the site sent them; everything else passes the ad filter. */
    private WebResourceResponse intercept(WebResourceRequest request) {
        Uri u = request.getUrl();
        String scheme = u.getScheme();
        if (!"http".equals(scheme) && !"https".equals(scheme)) return null;
        String host = u.getHost();
        // the app's own video server is an ordinary HTTP server to the network stack; leave it alone
        if (LocalMediaServer.isLoopback(host)) return null;
        String path = u.getPath();
        if (SiteConfig.isUiHost(host) && path != null && path.startsWith(SiteConfig.UI_PATH)) {
            return asset(path.substring(SiteConfig.UI_PATH.length()));
        }
        if (AdBlock.isBlocked(host)) return emptyResponse();
        return null;
    }

    private static WebResourceResponse emptyResponse() {
        return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
    }

    /** A file of assets/ui, answered the way a web server would. */
    private WebResourceResponse asset(String name) {
        Map<String, String> h = new HashMap<String, String>();
        h.put("Cache-Control", "no-store");
        if (name.isEmpty() || name.endsWith("/")) name += "index.html";
        if (name.contains("..") || name.startsWith("/")) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
        }
        try {
            InputStream in = getAssets().open("ui/" + name);
            String mime = mimeOf(name);
            return new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("javascript") || mime.endsWith("json")
                    ? "utf-8" : null, 200, "OK", h, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
        }
    }

    private static String mimeOf(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".html")) return "text/html";
        if (n.endsWith(".js")) return "text/javascript";
        if (n.endsWith(".css")) return "text/css";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    /** Where the downloads go (the one folder the app's own video server may serve files from). */
    private File downloadDir() {
        return new File(getExternalFilesDir(Environment.DIRECTORY_MOVIES), "NovaReel");
    }

    /**
     * The page's process died: it crashed, or the system took it back for memory. Left alone that takes the whole app
     * down with it ("NovaReel has stopped"); instead the page is built again and reloaded, and a crash is written down
     * for the report sheet.
     */
    private void recoverFromRenderGone(WebView dead, boolean crashed) {
        if (dead != web) return; // a view that was already replaced
        // the system taking a backgrounded page back for memory is routine and worth no report
        if (crashed || foreground) {
            CrashLog.record(crashed ? "The page's rendering process crashed"
                    : "The system stopped the page's process (memory) while the app was open", null);
        }
        MediaLog.add("page process " + (crashed ? "crashed" : "was stopped by the system") + "; loading it again");
        playing = false;
        stopService(new Intent(this, PlayService.class));
        long now = SystemClock.elapsedRealtime();
        rebuilds.add(now);
        while (!rebuilds.isEmpty() && now - rebuilds.get(0) > 60000L) rebuilds.remove(0);
        root.removeView(dead);
        web = null;
        try {
            dead.destroy();
        } catch (RuntimeException ignored) {
            // already gone
        }
        if (rebuilds.size() > 3) { // it dies as soon as it loads: stop here instead of looping
            Toast.makeText(this, "NovaReel's page keeps crashing. Close the app and open it again.", Toast.LENGTH_LONG).show();
            return;
        }
        web = createWebView();
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        web.loadUrl(PAGE);
    }

    /* ---------- system bars / fullscreen ---------- */

    @SuppressWarnings("deprecation")
    private void applyBars() {
        Window w = getWindow();
        View d = w.getDecorView();
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = immersive
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
            w.setAttributes(lp);
        }
        w.setStatusBarColor(barsBg);
        w.setNavigationBarColor(barsBg);
        int f = View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
        if (immersive) {
            f |= View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
        } else if (!lightIcons) {
            f |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) f |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        d.setSystemUiVisibility(f);
    }

    /* ---------- picture-in-picture ---------- */

    private void enterPip() {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            enterPictureInPictureMode(new PictureInPictureParams.Builder()
                    .setAspectRatio(new Rational(16, 9)).build());
        } catch (Exception ignored) {
            // PiP not available on this device
        }
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (playing && autoPip) enterPip();
    }

    @Override
    public void onPictureInPictureModeChanged(boolean inPip, Configuration config) {
        super.onPictureInPictureModeChanged(inPip, config);
        if (web != null) web.evaluateJavascript("window.__onPip&&window.__onPip(" + inPip + ")", null);
    }

    /* ---------- what the network looks like (for the page report) ---------- */

    /** One line: app version, phone, which network, another VPN, the DNS servers in use. */
    @SuppressWarnings("deprecation")
    private String netInfo() {
        StringBuilder sb = new StringBuilder();
        sb.append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append(", Android ")
                .append(Build.VERSION.RELEASE).append(" (API ").append(Build.VERSION.SDK_INT).append(')');
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                Network act = cm.getActiveNetwork();
                NetworkCapabilities nc = act == null ? null : cm.getNetworkCapabilities(act);
                String kind = "none";
                if (nc != null) {
                    if (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) kind = "Wi-Fi";
                    else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) kind = "mobile data";
                    else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) kind = "ethernet";
                    else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) kind = "VPN";
                    else kind = "other";
                }
                sb.append(", network: ").append(kind);
                boolean vpn = false;
                for (Network n : cm.getAllNetworks()) {
                    NetworkCapabilities c = cm.getNetworkCapabilities(n);
                    if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) vpn = true;
                }
                sb.append(", VPN: ").append(vpn ? "yes" : "no");
                LinkProperties lp = act == null ? null : cm.getLinkProperties(act);
                if (lp != null) {
                    sb.append(", DNS:");
                    int count = 0;
                    for (InetAddress a : lp.getDnsServers()) {
                        if (count++ >= 3) break;
                        sb.append(' ').append(a.getHostAddress());
                    }
                    if (Build.VERSION.SDK_INT >= 28 && lp.isPrivateDnsActive()) {
                        String pn = lp.getPrivateDnsServerName();
                        sb.append(" (private DNS: ").append(pn == null ? "automatic" : pn).append(')');
                    }
                }
            }
        } catch (RuntimeException ignored) {
            // the rest is still useful
        }
        return sb.toString();
    }

    /* ---------- lifecycle ---------- */

    @Override
    public void onBackPressed() {
        if (overlayBox != null) { // the real site's window: back goes through its pages, then closes it
            if (overlay != null && overlay.canGoBack()) overlay.goBack();
            else closeSite();
            return;
        }
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript(
                "(function(){try{return window.__nativeBack?window.__nativeBack():false}catch(e){return false}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String v) {
                        if ("true".equals(v)) return;
                        if (playing) moveTaskToBack(true);
                        else finish();
                    }
                });
    }

    @Override
    protected void onResume() {
        super.onResume();
        foreground = true;
        if (!playing) stopService(new Intent(this, PlayService.class));
    }

    @Override
    protected void onPause() {
        foreground = false;
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        stopSniff();
        closeSiteQuietly();
        stopService(new Intent(this, PlayService.class));
        if (media != null) {
            media.stop();
            media = null;
        }
        if (web != null) {
            web.removeAllViews();
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /* ---------- the real site in a window of its own ---------- */

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void openSiteWindow(String url) {
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) url = SiteConfig.ROOT;
        if (overlayBox != null && overlay != null) {
            overlay.loadUrl(url);
            return;
        }
        final FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(BG_DARK);
        box.setClickable(true);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(0xFF1A1A1A);
        TextView label = new TextView(this);
        label.setText("The site itself. Finish what it asks, then tap Done.");
        label.setTextColor(0xFFFFFFFF);
        label.setTextSize(13);
        label.setPadding(dp(16), 0, dp(8), 0);
        label.setMaxLines(2);
        TextView done = new TextView(this);
        done.setText("DONE");
        done.setTextColor(0xFFFF4D5E);
        done.setTextSize(15);
        done.setTypeface(null, android.graphics.Typeface.BOLD);
        done.setPadding(dp(18), dp(14), dp(18), dp(14));
        done.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                closeSite();
            }
        });
        bar.addView(label, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        bar.addView(done, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        col.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52)));

        WebView w = new WebView(this);
        w.setBackgroundColor(BG_DARK);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setAllowFileAccess(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                try {
                    Uri u = request.getUrl();
                    if (u != null && AdBlock.isBlocked(u.getHost())) return emptyResponse();
                } catch (RuntimeException ignored) {
                    // the WebView makes the request itself
                }
                return null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri u = request.getUrl();
                String sc = u.getScheme();
                // pages of the site (and its sign-in / challenge steps) only; pop-unders and ad redirects go nowhere
                return !(("http".equals(sc) || "https".equals(sc)) && SiteConfig.isSite(u.getHost()));
            }
        });
        w.setWebChromeClient(new WebChromeClient());
        col.addView(w, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        box.addView(col, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        root.addView(box, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        overlayBox = box;
        overlay = w;
        w.loadUrl(url);
    }

    private void closeSite() {
        if (overlayBox == null) return;
        closeSiteQuietly();
        if (web != null) web.evaluateJavascript("window.__onSite&&window.__onSite()", null);
    }

    private void closeSiteQuietly() {
        FrameLayout box = overlayBox;
        WebView w = overlay;
        overlayBox = null;
        overlay = null;
        try {
            CookieManager.getInstance().flush();
        } catch (RuntimeException ignored) {
            // cookies are saved anyway a little later
        }
        if (box != null && root != null) root.removeView(box);
        if (w != null) {
            try {
                w.stopLoading();
                w.destroy();
            } catch (RuntimeException ignored) {
                // already gone
            }
        }
    }

    /* ---------- finding a video's address the page could not read ---------- */

    private static boolean looksLikeVideo(String url) {
        String p = url.toLowerCase(Locale.ROOT);
        int q = p.indexOf('?');
        String path = q < 0 ? p : p.substring(0, q);
        if (path.contains("preview") || path.contains("trailer") || path.contains("thumb") || path.contains("/screenshots/")
                || path.contains("/contents/videos_screenshots/")) {
            return false;
        }
        return path.endsWith(".mp4") || path.endsWith(".m3u8") || path.endsWith(".webm") || path.endsWith(".m4v")
                || path.endsWith(".mov") || path.endsWith(".mpd") || path.contains("/get_file/");
    }

    private void startSniff(String id, String pageUrl) {
        stopSniff();
        if (pageUrl == null || !SiteConfig.isSite(Uri.parse(pageUrl).getHost())) {
            reportSniff(id, new ArrayList<String>());
            return;
        }
        sniffId = id == null ? "" : id;
        synchronized (sniffFound) {
            sniffFound.clear();
        }
        WebView w = new WebView(this);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setAllowFileAccess(false);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                try {
                    Uri u = request.getUrl();
                    if (AdBlock.isBlocked(u.getHost())) return emptyResponse();
                    String url = u.toString();
                    if (looksLikeVideo(url)) {
                        boolean fresh;
                        synchronized (sniffFound) {
                            fresh = !sniffFound.contains(url) && sniffFound.size() < 8;
                            if (fresh) sniffFound.add(url);
                        }
                        if (fresh) {
                            ui.post(new Runnable() {
                                @Override
                                public void run() {
                                    // the player usually asks for several files at once: wait a moment for the rest
                                    ui.removeCallbacks(sniffDone);
                                    ui.postDelayed(sniffDone, 1500);
                                }
                            });
                        }
                    }
                } catch (RuntimeException ignored) {
                    // the WebView makes the request itself
                }
                return null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && !SiteConfig.isSite(request.getUrl().getHost());
            }

            @Override
            public void onPageFinished(final WebView view, String url) {
                long[] at = {500, 2500, 5500};
                for (long ms : at) {
                    ui.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            if (view == sniffer) view.evaluateJavascript(SNIFF_KICK, null);
                        }
                    }, ms);
                }
            }
        });
        w.setWebChromeClient(new WebChromeClient());
        sniffer = w;
        w.setAlpha(0.01f);
        root.addView(w, new FrameLayout.LayoutParams(2, 2));
        w.loadUrl(pageUrl);
        ui.postDelayed(sniffDone, 14000);
    }

    /** Presses play on whatever player the page has (muted), so that it asks for the video file. */
    private static final String SNIFF_KICK = "(function(){try{"
            + "var g=document.querySelector('[class*=age] button,[class*=age] .btn,#age_ok,.age-gate__enter,.enter-btn');if(g)g.click();"
            + "var v=document.querySelector('video');if(v){v.muted=true;var p=v.play();if(p&&p.catch)p.catch(function(){});}"
            + "var b=document.querySelector('.fp-play,.fp-ui,.kt-play,.vjs-big-play-button,.jw-icon-display,.plyr__control--overlaid,"
            + ".play-button,[class*=big-play],[class*=play-btn],[class*=playBtn]');if(b)b.click();"
            + "}catch(e){}})();";

    private final Runnable sniffDone = new Runnable() {
        @Override
        public void run() {
            ArrayList<String> found;
            synchronized (sniffFound) {
                found = new ArrayList<String>(sniffFound);
            }
            String id = sniffId;
            stopSniff();
            reportSniff(id, found);
        }
    };

    private void reportSniff(String id, ArrayList<String> found) {
        if (web == null) return;
        JSONArray arr = new JSONArray();
        for (String f : found) arr.put(f);
        web.evaluateJavascript("window.__onSniff&&window.__onSniff(" + JSONObject.quote(id == null ? "" : id) + "," + arr + ")", null);
    }

    private void stopSniff() {
        ui.removeCallbacks(sniffDone);
        WebView w = sniffer;
        sniffer = null;
        if (w == null) return;
        try {
            if (root != null) root.removeView(w);
            w.stopLoading();
            w.destroy();
        } catch (RuntimeException ignored) {
            // already gone
        }
    }

    /* ---------- JavaScript bridge (window.NovaNative) ---------- */

    public class Bridge {
        @JavascriptInterface
        public void setPlaying(final boolean p, final String title) {
            playing = p;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent i = new Intent(MainActivity.this, PlayService.class);
                    if (p) {
                        i.putExtra("t", title == null ? "" : title);
                        try {
                            startForegroundService(i);
                        } catch (Exception ignored) {
                            // not allowed from the background; the service keeps running if it was started
                        }
                    } else if (foreground) {
                        stopService(i);
                    }
                }
            });
        }

        @JavascriptInterface
        public void keepAwake(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public void immersive(final boolean on) {
            immersive = on;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    applyBars();
                }
            });
        }

        @JavascriptInterface
        public void orientation(final String mode) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    setRequestedOrientation("landscape".equals(mode)
                            ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                            : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                }
            });
        }

        @JavascriptInterface
        public void setBars(final String hex, final boolean light) {
            try {
                barsBg = Color.parseColor(hex);
            } catch (Exception ignored) {
                barsBg = BG_DARK;
            }
            lightIcons = light;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (web != null) web.setBackgroundColor(barsBg);
                    applyBars();
                }
            });
        }

        @JavascriptInterface
        public void setAutoPip(boolean on) {
            autoPip = on;
        }

        /** The page is about to play or download [url]: its host is never ad-blocked from now on. */
        @JavascriptInterface
        public void allowMedia(String url) {
            try {
                String h = MediaProxy.registrable(Uri.parse(url).getHost());
                if (h != null && !h.isEmpty()) AdBlock.allow(h);
            } catch (Exception ignored) {
                // not a usable URL
            }
        }

        /**
         * The address on the app's own video server that serves [url] to the player, or "" when that is not
         * available (the player then loads [url] itself).
         */
        @JavascriptInterface
        public String proxyUrl(String url) {
            try {
                LocalMediaServer m = media;
                String u = m == null ? null : m.register(url);
                return u == null ? "" : u;
            } catch (Exception e) {
                return "";
            }
        }

        /** What the video connection did lately, one line per event (Settings shows it). */
        @JavascriptInterface
        public String mediaLog() {
            return MediaLog.dump();
        }

        @JavascriptInterface
        public void logMedia(String line) {
            MediaLog.add("page: " + line);
        }

        /** The real site in a window of its own (Cloudflare check, login); the page hears about it closing (__onSite). */
        @JavascriptInterface
        public void openSite(final String url) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openSiteWindow(url);
                }
            });
        }

        @JavascriptInterface
        public void closeSite() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.closeSite();
                }
            });
        }

        /**
         * Loads the site's page [pageUrl] out of sight and watches for the video address its own player asks for;
         * the answer comes back as window.__onSniff(id, [addresses]) (an empty list when nothing was found).
         */
        @JavascriptInterface
        public void sniff(final String id, final String pageUrl) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    startSniff(id, pageUrl);
                }
            });
        }

        @JavascriptInterface
        public void sniffStop() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    stopSniff();
                }
            });
        }

        /** The names (never the values) of the site's cookies the WebView holds, comma separated. */
        @JavascriptInterface
        public String cookieNames() {
            try {
                String ck = CookieManager.getInstance().getCookie(SiteConfig.ROOT);
                if (ck == null) return "";
                StringBuilder sb = new StringBuilder();
                for (String part : ck.split(";")) {
                    int eq = part.indexOf('=');
                    String n = (eq < 0 ? part : part.substring(0, eq)).trim();
                    if (n.isEmpty()) continue;
                    if (sb.length() > 0) sb.append(',');
                    sb.append(n);
                }
                return sb.toString();
            } catch (Exception e) {
                return "";
            }
        }

        /** {"name","version","code","adblockHosts","blocked","ua","sdk"} for About and the page report. */
        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public String appInfo() {
            try {
                JSONObject o = new JSONObject();
                o.put("name", "NovaReel");
                try {
                    PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                    o.put("version", pi.versionName);
                    o.put("code", Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode);
                } catch (Exception ignored) {
                    o.put("version", "?");
                }
                o.put("adblockHosts", AdBlock.listSize());
                o.put("blocked", AdBlock.blockedCount());
                o.put("ua", ua);
                o.put("sdk", Build.VERSION.SDK_INT);
                o.put("device", Build.MANUFACTURER + " " + Build.MODEL);
                o.put("net", netInfo());
                return o.toString();
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void pip() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    enterPip();
                }
            });
        }

        /**
         * The last problem report as {"text": "...", "fresh": true|false} ("fresh": not shown to the person yet), or
         * "" when there is none.
         */
        @JavascriptInterface
        public String crashReport() {
            try {
                String t = CrashLog.read();
                if (t == null || t.isEmpty()) return "";
                JSONObject o = new JSONObject();
                o.put("text", t);
                o.put("fresh", CrashLog.fresh());
                return o.toString();
            } catch (Exception e) {
                return "";
            }
        }

        /** The report was shown: stop announcing it at start (it stays available in Settings). */
        @JavascriptInterface
        public void crashSeen() {
            CrashLog.markSeen();
        }

        @JavascriptInterface
        public void crashClear() {
            CrashLog.clear();
        }

        /** True when this build can take feedback (a private build has a mail login, the public one has none). */
        @JavascriptInterface
        public boolean feedbackReady() {
            return FeedbackMail.configured();
        }

        /**
         * Sends feedback ({"id","kind","message","contact","tech","source"}) in the background. Returns "" when it started;
         * the result follows through window.__onFeedback(id, ok, code). Otherwise it returns at once "off", "bad", "busy",
         * "wait" or "limit".
         */
        @JavascriptInterface
        public String sendFeedback(String json) {
            return FeedbackMail.submit(MainActivity.this, json, new FeedbackMail.Done() {
                @Override
                public void done(final String id, final boolean ok, final String code) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (web != null) {
                                web.evaluateJavascript("window.__onFeedback&&window.__onFeedback(" + JSONObject.quote(id == null ? "" : id)
                                        + "," + ok + "," + JSONObject.quote(code == null ? "" : code) + ")", null);
                            }
                        }
                    });
                }
            });
        }

        @JavascriptInterface
        public void copy(final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                        if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("NovaReel", text == null ? "" : text));
                    } catch (RuntimeException ignored) {
                        // the clipboard is not available
                    }
                }
            });
        }

        @JavascriptInterface
        public void share(final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_SEND);
                        i.setType("text/plain");
                        i.putExtra(Intent.EXTRA_TEXT, text);
                        startActivity(Intent.createChooser(i, null));
                    } catch (RuntimeException e) {
                        Toast.makeText(MainActivity.this, "Sharing isn’t available", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }

        @JavascriptInterface
        public void toast(final String message) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    finish();
                }
            });
        }

        @JavascriptInterface
        public String download(String url, String name, String title) {
            try {
                String clean = (name == null ? "video.mp4" : name.replaceAll("[\\\\/:*?\"<>|]+", " ").trim());
                if (clean.isEmpty()) clean = "video.mp4";
                allowMedia(url);
                DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
                r.addRequestHeader("Referer", SiteConfig.ROOT);
                r.addRequestHeader("User-Agent", ua);
                String ck = COOKIES.get(url);
                if (ck != null && !ck.isEmpty()) r.addRequestHeader("Cookie", ck);
                r.setTitle(title == null ? "NovaReel" : title);
                r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setAllowedOverMetered(true);
                r.setAllowedOverRoaming(true);
                r.setDestinationInExternalFilesDir(MainActivity.this, Environment.DIRECTORY_MOVIES, "NovaReel/" + clean);
                return String.valueOf(dm.enqueue(r));
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public String downloads() {
            JSONArray arr = new JSONArray();
            Cursor c = null;
            try {
                DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                c = dm.query(new DownloadManager.Query());
                while (c != null && c.moveToNext()) {
                    JSONObject o = new JSONObject();
                    o.put("id", c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_ID)));
                    o.put("title", c.getString(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TITLE)));
                    o.put("status", c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)));
                    o.put("bytes", c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)));
                    o.put("total", c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)));
                    o.put("uri", c.getString(c.getColumnIndexOrThrow(DownloadManager.COLUMN_LOCAL_URI)));
                    arr.put(o);
                }
            } catch (Exception ignored) {
                // return whatever was read
            } finally {
                if (c != null) c.close();
            }
            return arr.toString();
        }

        @JavascriptInterface
        public void removeDownload(String id) {
            try {
                DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                dm.remove(Long.parseLong(id));
            } catch (Exception ignored) {
                // nothing to remove
            }
        }
    }
}
