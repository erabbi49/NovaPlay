package app.novaplay.modern;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * The built-in Cloudflare WARP (what the 1.1.1.1 app does): registers this phone with Cloudflare once, then brings a
 * WireGuard tunnel up and checks that the traffic really goes through it. All the slow work (network, tunnel) runs on one
 * worker thread; every request from the screen only changes the wanted state and queues work, so the screen never waits.
 *
 * The pieces that talk to the system are behind small interfaces so the whole flow can be tested without a phone.
 */
final class WarpController {
    /** The WireGuard side: makes keys and brings the tunnel up or down. */
    interface Engine {
        /** A new private key, base64. */
        String newPrivateKey() throws Exception;

        /** The public key (base64) that belongs to a private key (base64). */
        String publicKeyOf(String privateKey) throws Exception;

        /** Brings the tunnel up from a wg-quick style configuration (replacing one that is already up). */
        void up(String wgQuick) throws Exception;

        void down() throws Exception;

        /**
         * What the running tunnel has done so far: {bytes received, bytes sent, time of the last handshake with the
         * server in epoch milliseconds (0 = none yet)}. Null when that cannot be read.
         */
        long[] stats();
    }

    /** The network side: Cloudflare's API and the "is this really WARP?" check. */
    interface Net {
        WarpApi.Registration register(String publicKey) throws IOException;

        /** {@link WarpApi#PROBE_WARP}, {@link WarpApi#PROBE_DIRECT} or {@link WarpApi#PROBE_NONE}. */
        int probe();

        /** Writes what this network lets through (names, TCP, QUIC) to the {@link WarpLog}. Never throws. */
        void diagnose();
    }

    /** The screen that is showing now. */
    interface Host {
        /** True when the system's "allow this app to set up a VPN" question has been answered yes. */
        boolean vpnGranted();

        /** Shows that question; the answer comes back through {@link #permissionResult}. */
        void askVpn();

        /** True when the phone has some network to try. */
        boolean online();

        /** The state changed (may be called from any thread). */
        void changed();

        /** One line about the phone and its network, for the log. */
        String info();
    }

    /** What every failure that the log can explain ends with. */
    static final String SEND_LOG = "Open Settings > WARP details > Copy log and send it.";

    static final String OFF = "off";
    static final String CONNECTING = "connecting";
    static final String REGISTERING = "registering";
    static final String PERMISSION = "permission";
    static final String ON = "on";
    static final String ERROR = "error";

    /** The real network side. */
    static final Net NET = new Net() {
        @Override
        public WarpApi.Registration register(String publicKey) throws IOException {
            return WarpApi.register(publicKey);
        }

        @Override
        public int probe() {
            return WarpApi.probe();
        }

        @Override
        public void diagnose() {
            WarpApi.diagnose();
        }
    };

    /** How long a port gets to answer with a WireGuard handshake before the next one is tried (tests make it short). */
    static volatile long handshakeWaitMs = 6000;

    private final WarpStore store;
    private final Engine engine;
    private final Net net;
    private final String appId;
    private final ExecutorService worker;
    private volatile Host host;

    private final Object lock = new Object();
    private String state = OFF;
    private String message = "";
    private int port;
    private int gen; // bumped by every start, stop and restart; work that finds it changed gives up

    WarpController(WarpStore store, Engine engine, Net net, String appId) {
        this(store, engine, net, appId, Executors.newSingleThreadExecutor(new ThreadFactory() {
            @Override
            public Thread newThread(Runnable r) {
                Thread t = new Thread(r, "nova-warp");
                t.setDaemon(true);
                return t;
            }
        }));
    }

    WarpController(WarpStore store, Engine engine, Net net, String appId, ExecutorService worker) {
        this.store = store;
        this.engine = engine;
        this.net = net;
        this.appId = appId;
        this.worker = worker;
    }

    void setHost(Host h) {
        host = h;
    }

    /** The screen is going away; forgets it unless a newer screen has taken its place already. */
    void clearHost(Host h) {
        if (host == h) host = null;
    }

    /* ---------- what the screen asks for ---------- */

    /** At app start: brings WARP up again when the person left it on. Never shows the permission question by itself. */
    void autoStart() {
        if (store.wanted()) run(false, false);
    }

    /** The person turned WARP on (or asked to try again). */
    void turnOn() {
        store.setWanted(true);
        run(true, false);
    }

    /** Starts again from the beginning, even when WARP is on (the "Reconnect" button). */
    void retry() {
        store.setWanted(true);
        run(true, true);
    }

    /** The person turned WARP off. */
    void turnOff() {
        store.setWanted(false);
        synchronized (lock) {
            gen++;
            setLocked(OFF, "");
        }
        changed();
        worker.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    engine.down();
                } catch (Throwable t) {
                    WarpLog.add("turning off: " + describe(t));
                }
            }
        });
    }

    /** The answer to the system's VPN question. */
    void permissionResult(boolean granted) {
        final int g;
        synchronized (lock) {
            if (!PERMISSION.equals(state)) return;
            g = ++gen;
            if (granted) setLocked(CONNECTING, "Connecting…");
            else setLocked(OFF, "The VPN request was not allowed");
        }
        if (!granted) {
            WarpLog.add("the VPN request was not allowed");
            store.setWanted(false);
            changed();
            return;
        }
        WarpLog.add("the VPN request was allowed");
        changed();
        worker.execute(new Runnable() {
            @Override
            public void run() {
                connect(g, false);
            }
        });
    }

    /** Throws away the account Cloudflare gave this phone; a new one is made the next time WARP starts. */
    void forget() {
        synchronized (lock) {
            gen++;
        }
        worker.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    engine.down();
                } catch (Throwable t) {
                    WarpLog.add("stopping the tunnel: " + describe(t));
                }
            }
        });
        store.forgetAccount();
        WarpLog.add("the saved WARP account was deleted");
        if (store.wanted()) {
            run(true, true);
        } else {
            synchronized (lock) {
                setLocked(OFF, "");
            }
            changed();
        }
    }

    /** Runs the network check on request (Settings > WARP details); the result is written to the log. */
    void checkNetwork() {
        worker.execute(new Runnable() {
            @Override
            public void run() {
                Host h = host;
                WarpLog.add("--- network check asked for" + (h == null ? "" : " · " + h.info()));
                try {
                    net.diagnose();
                } catch (Throwable t) {
                    WarpLog.add("network check: " + describe(t));
                }
                changed();
            }
        });
    }

    /** Whether the tunnel carries the whole phone (true) or only this app (false). Applied at once when WARP is on. */
    void setWholePhone(boolean all) {
        store.setWholePhone(all);
        boolean active;
        synchronized (lock) {
            active = ON.equals(state) || CONNECTING.equals(state) || REGISTERING.equals(state);
        }
        if (active && store.wanted()) run(false, true);
    }

    /** The tunnel went down without being asked to (another VPN app took over, or the system stopped it). */
    void onTunnelDown() {
        boolean was;
        synchronized (lock) {
            was = ON.equals(state);
            if (was) {
                gen++;
                setLocked(ERROR, "WARP was stopped (another VPN app may have taken over). Tap to turn it on again.");
            }
        }
        if (was) {
            WarpLog.add("the tunnel went down by itself");
            changed();
        }
    }

    /** The state for the page, as JSON. Never holds keys or tokens. */
    String json() {
        String s, m;
        int p;
        synchronized (lock) {
            s = state;
            m = message;
            p = port;
        }
        try {
            JSONObject o = new JSONObject();
            o.put("state", s);
            o.put("msg", m);
            o.put("wanted", store.wanted());
            o.put("all", store.wholePhone());
            o.put("port", p);
            return o.toString();
        } catch (JSONException e) {
            return "{\"state\":\"" + s + "\"}";
        }
    }

    String state() {
        synchronized (lock) {
            return state;
        }
    }

    String message() {
        synchronized (lock) {
            return message;
        }
    }

    /** Waits until the work queued so far has run (for tests). */
    void drain(long ms) throws InterruptedException, ExecutionException, TimeoutException {
        worker.submit(new Runnable() {
            @Override
            public void run() {
                // nothing: it only has to get its turn
            }
        }).get(ms, TimeUnit.MILLISECONDS);
    }

    /* ---------- the work ---------- */

    private void run(boolean mayAsk, boolean force) {
        final int g;
        final boolean ask = mayAsk;
        synchronized (lock) {
            if (!force && (ON.equals(state) || CONNECTING.equals(state) || REGISTERING.equals(state))) return;
            g = ++gen;
            setLocked(CONNECTING, "Connecting…");
        }
        changed();
        worker.execute(new Runnable() {
            @Override
            public void run() {
                connect(g, ask);
            }
        });
    }

    private void connect(int g, boolean mayAsk) {
        try {
            if (stale(g)) return;
            Host h = host;
            WarpLog.add("--- connecting" + (h == null ? "" : " · " + h.info()));
            if (h != null && !h.online()) {
                fail(g, "No internet connection. Connect to Wi-Fi or mobile data, then try again.");
                return;
            }
            WarpAccount acct = store.account();
            if (acct == null) {
                set(g, REGISTERING, "Registering with Cloudflare…");
                String priv = engine.newPrivateKey();
                String pub = engine.publicKeyOf(priv);
                WarpApi.Registration r;
                try {
                    r = net.register(pub);
                } catch (IOException e) {
                    diagnose(g); // is the API reachable at all from this network?
                    throw new IOException((e.getMessage() == null ? "Could not reach Cloudflare." : e.getMessage()) + " " + SEND_LOG, e);
                }
                acct = new WarpAccount(priv, r.peerKey, r.v4, r.v6, r.endpoint, r.ports, r.id, r.token);
                store.saveAccount(acct); // kept even when the person turned WARP off meanwhile
                if (stale(g)) return;
            }
            h = host;
            if (h == null || !h.vpnGranted()) {
                if (!set(g, PERMISSION, mayAsk ? "Allow the VPN request to continue" : "WARP needs your OK for the VPN request. Tap to continue.")) return;
                WarpLog.add("waiting for the system's VPN request to be allowed");
                if (mayAsk && h != null) h.askVpn();
                return;
            }
            tunnel(g, acct);
        } catch (IOException e) {
            fail(g, e.getMessage() == null ? "Could not reach Cloudflare" : e.getMessage());
        } catch (Throwable t) {
            fail(g, "WARP could not start (" + describe(t) + ")");
        }
    }

    /** What one try on one port found out. */
    private static final class Check {
        int probe = WarpApi.PROBE_NONE;
        /** True when the server answered the handshake (or the counters cannot be read, so it is not known). */
        boolean shook;
        /** True when the counters could be read. */
        boolean counted;
    }

    private void tunnel(int g, WarpAccount acct) throws Exception {
        boolean all = store.wholePhone();
        boolean anyShake = false;
        boolean anyCounted = false;
        int lastProbe = WarpApi.PROBE_NONE;
        StringBuilder tried = new StringBuilder();
        int[] ports = acct.ports;
        for (int i = 0; i < ports.length; i++) {
            int p = ports[i];
            if (stale(g)) return;
            set(g, CONNECTING, i == 0 ? "Connecting…" : "Connecting (port " + p + ")…");
            WarpLog.add("starting the tunnel to " + acct.endpoint + ":" + p + (all ? " (whole phone)" : " (this app only)"));
            tried.append(tried.length() == 0 ? "" : ", ").append(p);
            engine.up(acct.wgQuick(all ? "" : appId, p));
            Check c = check(g, p);
            if (stale(g)) return;
            if (c.probe == WarpApi.PROBE_DIRECT && !all) {
                // the tunnel is up, but this app's own traffic does not use it: widen it to the whole phone
                WarpLog.add("this app's traffic does not use the tunnel; trying it for the whole phone");
                all = true;
                store.setWholePhone(true);
                engine.up(acct.wgQuick("", p));
                c = check(g, p);
                if (stale(g)) return;
            }
            anyShake |= c.shook && c.counted;
            anyCounted |= c.counted;
            lastProbe = c.probe;
            if (c.probe == WarpApi.PROBE_WARP) {
                synchronized (lock) {
                    if (g != gen) return;
                    port = p;
                    setLocked(ON, all ? "Connected · whole phone" : "Connected · NovaPlay only");
                }
                WarpLog.add("connected through " + acct.endpoint + ":" + p + (all ? " (whole phone)" : " (this app only)"));
                changed();
                return;
            }
            WarpLog.add("port " + p + ": " + (c.probe == WarpApi.PROBE_DIRECT ? "Cloudflare says this traffic does not use WARP"
                    : c.counted && !c.shook ? "no handshake" : "the check page did not answer"));
            try {
                engine.down();
            } catch (Throwable t) {
                WarpLog.add("stopping the tunnel: " + describe(t));
            }
        }
        diagnose(g); // the tunnel is down again: what does this network let through?
        String why;
        if (anyCounted && !anyShake) {
            why = "Cloudflare did not answer on ports " + tried + ". This network may be blocking WARP.";
        } else if (lastProbe == WarpApi.PROBE_DIRECT) {
            why = "Cloudflare says this traffic does not use WARP.";
        } else if (anyShake) {
            why = "The tunnel came up but Cloudflare's check page did not answer.";
        } else {
            why = "No answer from Cloudflare on ports " + tried + ".";
        }
        fail(g, "Couldn’t connect to WARP. " + why + " " + SEND_LOG);
    }

    /**
     * Waits for the server to answer the handshake (the counters say), then asks Cloudflare's check page which way the
     * traffic goes. A port that never gets an answer is given up on after a few seconds instead of waiting for a web
     * request to time out.
     */
    private Check check(int g, int p) {
        Check c = new Check();
        long[] s = waitHandshake(g);
        if (stale(g)) return c;
        c.counted = s != null;
        if (s != null && s[2] == 0) {
            WarpLog.add("port " + p + ": no handshake from Cloudflare in " + handshakeWaitMs / 1000.0 + " s (" + describeStats(s) + ")");
            return c;
        }
        c.shook = true;
        if (s != null) WarpLog.add("port " + p + ": handshake done (" + describeStats(s) + ")");
        c.probe = net.probe();
        long[] after = readStats();
        if (after != null) WarpLog.add("port " + p + ": after the check page " + describeStats(after));
        return c;
    }

    private long[] waitHandshake(int g) {
        long end = System.currentTimeMillis() + handshakeWaitMs;
        for (;;) {
            long[] s = readStats();
            if (s == null || s[2] > 0 || stale(g)) return s;
            long left = end - System.currentTimeMillis();
            if (left <= 0) return s;
            try {
                Thread.sleep(Math.min(250, left));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return s;
            }
        }
    }

    private long[] readStats() {
        try {
            long[] s = engine.stats();
            return s != null && s.length >= 3 ? s : null;
        } catch (Throwable t) {
            return null;
        }
    }

    static String describeStats(long[] s) {
        String h = s[2] > 0 ? "handshake " + Math.max(0, (System.currentTimeMillis() - s[2]) / 1000) + " s ago" : "no handshake yet";
        return "received " + size(s[0]) + ", sent " + size(s[1]) + ", " + h;
    }

    private static String size(long b) {
        if (b < 1024) return b + " B";
        if (b < 1024 * 1024) return (b / 102) / 10.0 + " KB";
        return (b / (1024 * 102)) / 10.0 + " MB";
    }

    /** The network check, with the screen told what is going on. */
    private void diagnose(int g) {
        if (stale(g)) return;
        set(g, CONNECTING, "Checking the network…");
        try {
            net.diagnose();
        } catch (Throwable t) {
            WarpLog.add("network check: " + describe(t));
        }
    }

    private boolean stale(int g) {
        synchronized (lock) {
            return g != gen;
        }
    }

    /** Sets the state if this work is still the current one; tells the screen. */
    private boolean set(int g, String s, String m) {
        synchronized (lock) {
            if (g != gen) return false;
            setLocked(s, m);
        }
        changed();
        return true;
    }

    private void fail(int g, String m) {
        synchronized (lock) {
            if (g != gen) return;
            setLocked(ERROR, m);
        }
        WarpLog.add("failed: " + m);
        changed();
    }

    private void setLocked(String s, String m) {
        state = s;
        message = m == null ? "" : m;
        if (!ON.equals(s)) port = 0;
    }

    private void changed() {
        Host h = host;
        if (h != null) h.changed();
    }

    static String describe(Throwable t) {
        String n = t.getClass().getSimpleName();
        String m = t.getMessage();
        if (m == null || m.isEmpty()) return n;
        return n + ": " + (m.length() > 160 ? m.substring(0, 160) : m);
    }
}
