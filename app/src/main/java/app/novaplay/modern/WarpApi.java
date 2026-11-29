package app.novaplay.modern;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import java.security.cert.CertificateParsingException;
import java.security.cert.X509Certificate;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Random;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSession;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Cloudflare WARP, the way its own 1.1.1.1 app starts: the phone makes up a WireGuard key, tells Cloudflare's API
 * about its public half, and gets back the address it may use inside the tunnel and the server to connect to.
 * (This is the same registration the open-source "wgcf" tool performs.)
 *
 * Nothing here can be tested against the real service from where the app is built, so every step writes a line to
 * {@link WarpLog} and every answer is checked before it is used.
 */
final class WarpApi {
    /** Where the API lives. Tests point this at a local fake. */
    static volatile String baseUrl = "https://api.cloudflareclient.com";
    /** Where the "is this really WARP?" page lives. Tests point this at a local fake. */
    static volatile String traceUrl = "https://1.1.1.1/cdn-cgi/trace";
    /** When the phone's own DNS does not know the API's name, ask a public DNS-over-HTTPS server instead. */
    static volatile boolean dohFallback = true;

    static final int PROBE_NONE = -1;
    static final int PROBE_DIRECT = 0;
    static final int PROBE_WARP = 1;

    private static final int MAX_BODY = 64 * 1024;
    /** Public DNS-over-HTTPS servers, reached by their own addresses (tests point this at a local fake). */
    static volatile String[] dohServers = {
            "https://1.1.1.1/dns-query?type=A&name=",
            "https://1.0.0.1/dns-query?type=A&name=",
            "https://8.8.8.8/resolve?type=A&name="
    };

    /** One way of introducing the phone to the API; the first that Cloudflare accepts is used. */
    private static final class Client {
        final String version;
        final String userAgent;
        final String cfVersion;
        final boolean modern;

        Client(String version, String userAgent, String cfVersion, boolean modern) {
            this.version = version;
            this.userAgent = userAgent;
            this.cfVersion = cfVersion;
            this.modern = modern;
        }
    }

    private static final Client[] CLIENTS = {
            new Client("v0a5641", "1.1.1.1/6.38.9-5641 (Android 16.0.0)", "a-6.38.9-5641", true),
            new Client("v0a2158", "okhttp/3.12.1", "a-6.3-2158", false)
    };

    /** What Cloudflare answered when the phone registered. */
    static final class Registration {
        final String id;
        final String token;
        final String peerKey;
        final String v4;
        final String v6;
        final String endpoint;
        final int[] ports;

        Registration(String id, String token, String peerKey, String v4, String v6, String endpoint, int[] ports) {
            this.id = id;
            this.token = token;
            this.peerKey = peerKey;
            this.v4 = v4;
            this.v6 = v6;
            this.endpoint = endpoint;
            this.ports = ports;
        }
    }

    private static final class Response {
        final int code;
        final String text;

        Response(int code, String text) {
            this.code = code;
            this.text = text;
        }
    }

    private WarpApi() {
    }

    /* ---------- registering ---------- */

    /** Registers a phone whose WireGuard public key is [publicKey] (base64). */
    static Registration register(String publicKey) throws IOException {
        IOException last = null;
        boolean answered = false; // some answer came back (an HTTP code, or text that was no use), not only failed connections
        StringBuilder why = new StringBuilder();
        for (Client c : CLIENTS) {
            WarpLog.add("registering with Cloudflare (" + c.version + ")");
            try {
                Registration r = registerWith(c, publicKey);
                WarpLog.add(c.version + ": registered; server " + r.endpoint + ", ports " + portsText(r.ports));
                return r;
            } catch (NoConnection e) {
                last = e;
                WarpLog.add(c.version + ": " + e.getMessage());
                if (why.length() > 0) why.append("; ");
                why.append(c.version).append(": ").append(e.getMessage());
            } catch (IOException e) {
                last = e;
                answered = true;
                WarpLog.add(c.version + ": " + e.getMessage());
                if (why.length() > 0) why.append("; ");
                why.append(c.version).append(": ").append(e.getMessage());
            }
        }
        throw new IOException((answered ? "Cloudflare did not accept the registration (" : "Could not reach Cloudflare's registration service (") + why + ")", last);
    }

    /** The request got no answer at all: no connection, no name, a time-out, a handshake that failed. */
    private static final class NoConnection extends IOException {
        private static final long serialVersionUID = 1L;

        NoConnection(IOException cause) {
            super(cause.getClass() == IOException.class && cause.getMessage() != null ? cause.getMessage() : brief(cause), cause);
        }
    }

    private static Response sendOrNoConnection(String method, String url, Client c, String bearer, String json) throws IOException {
        try {
            return send(method, url, c, bearer, json);
        } catch (IOException e) {
            throw new NoConnection(e);
        }
    }

    private static Registration registerWith(Client c, String publicKey) throws IOException {
        String base = baseUrl + "/" + c.version + "/reg";
        Response r = sendOrNoConnection("POST", base, c, null, requestBody(c, publicKey));
        if (r.code != 200 && r.code != 201) throw new IOException("HTTP " + r.code + excerpt(r.text));
        JSONObject root = parseObject(r.text);
        Registration reg = fromAnswer(root, null, null);
        if (reg != null) return reg;
        // some answers hold the account only; its settings are one more call away
        String id = root.optString("id", "");
        String token = root.optString("token", "");
        if (WarpAccount.validId(id) && !id.isEmpty() && WarpAccount.validId(token) && !token.isEmpty()) {
            WarpLog.add(c.version + ": the answer had no settings; asking for them");
            Response g = sendOrNoConnection("GET", base + "/" + id, c, token, null);
            if (g.code != 200) throw new IOException("HTTP " + g.code + " when asking for the settings" + excerpt(g.text));
            reg = fromAnswer(parseObject(g.text), id, token);
            if (reg != null) return reg;
        }
        throw new IOException("the answer had no WireGuard settings");
    }

    private static String requestBody(Client c, String publicKey) throws IOException {
        try {
            JSONObject b = new JSONObject();
            b.put("key", publicKey);
            b.put("install_id", "");
            b.put("fcm_token", "");
            b.put("tos", new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US).format(new Date()));
            b.put("model", "PC");
            b.put("serial_number", "");
            b.put("locale", "en_US");
            if (c.modern) {
                b.put("os_version", "16.0.0");
                b.put("key_type", "curve25519");
                b.put("tunnel_type", "wireguard");
            } else {
                b.put("type", "Android");
            }
            return b.toString();
        } catch (JSONException e) {
            throw new IOException("could not build the request");
        }
    }

    private static JSONObject parseObject(String text) throws IOException {
        try {
            return new JSONObject(text);
        } catch (JSONException e) {
            throw new IOException("the answer was not readable");
        }
    }

    /** The settings in an answer, or null when it holds none. Every value that ends up in a config is checked. */
    static Registration fromAnswer(JSONObject root, String fallbackId, String fallbackToken) throws IOException {
        String id = root.optString("id", fallbackId == null ? "" : fallbackId);
        String token = root.optString("token", fallbackToken == null ? "" : fallbackToken);
        JSONObject cfg = root.optJSONObject("config");
        if (cfg == null) return null;
        JSONArray peers = cfg.optJSONArray("peers");
        JSONObject peer = peers == null ? null : peers.optJSONObject(0);
        JSONObject iface = cfg.optJSONObject("interface");
        JSONObject addr = iface == null ? null : iface.optJSONObject("addresses");
        if (peer == null || addr == null) return null;

        String peerKey = peer.optString("public_key", "");
        if (!WarpAccount.validKey(peerKey)) throw new IOException("the server's key looked wrong");
        String v4 = addr.optString("v4", "");
        if (!WarpAccount.validV4(v4)) throw new IOException("the tunnel address looked wrong");
        String v6 = addr.optString("v6", "");
        if (!v6.isEmpty() && !WarpAccount.validV6(v6)) v6 = ""; // IPv4 alone works
        if (!WarpAccount.validId(id)) id = "";
        if (!WarpAccount.validId(token)) token = "";

        // where to connect: the server's IPv4 address (a name would need the phone's DNS before the tunnel is up, which
        // is the very thing that may be blocked), else the well-known address; the port is separate
        String endpoint = "";
        int hostPort = 0;
        JSONObject ep = peer.optJSONObject("endpoint");
        List<Integer> ports = new ArrayList<Integer>();
        if (ep != null) {
            String v4ep = ep.optString("v4", "");
            String host = ep.optString("host", "");
            String ip = stripPort(v4ep);
            if (WarpAccount.validV4(ip)) endpoint = ip;
            int p = portOf(host);
            if (p > 0) hostPort = p;
            JSONArray pa = ep.optJSONArray("ports");
            for (int i = 0; pa != null && i < pa.length(); i++) {
                int x = pa.optInt(i, 0);
                if (x > 0 && x < 65536 && !ports.contains(x)) ports.add(x);
            }
        }
        if (endpoint.isEmpty()) endpoint = WarpAccount.DEFAULT_ENDPOINT;
        // the port the API names first, then the usual ones, then whatever else it listed
        List<Integer> order = new ArrayList<Integer>();
        if (hostPort > 0) order.add(hostPort);
        for (int x : WarpAccount.DEFAULT_PORTS) {
            if (!order.contains(x)) order.add(x);
        }
        for (int x : ports) {
            if (!order.contains(x) && order.size() < 6) order.add(x);
        }
        int[] arr = new int[order.size()];
        for (int i = 0; i < arr.length; i++) arr[i] = order.get(i);
        return new Registration(id, token, peerKey, v4, v6, endpoint, arr);
    }

    /** "162.159.192.1:0" gives "162.159.192.1"; "[2606::1]:0" gives "2606::1"; "host:2408" gives "host". */
    static String stripPort(String s) {
        if (s == null) return "";
        s = s.trim();
        if (s.startsWith("[")) {
            int e = s.indexOf(']');
            return e > 0 ? s.substring(1, e) : "";
        }
        int c = s.lastIndexOf(':');
        if (c > 0 && s.indexOf(':') == c) return s.substring(0, c); // exactly one colon: host:port
        return s;
    }

    /** The port in "host:2408" / "[::1]:2408", or 0 when there is none. */
    static int portOf(String s) {
        if (s == null) return 0;
        s = s.trim();
        int c = s.lastIndexOf(':');
        if (c < 0 || (s.indexOf(':') != c && !s.startsWith("["))) return 0;
        try {
            int p = Integer.parseInt(s.substring(c + 1));
            return p > 0 && p < 65536 ? p : 0;
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static String portsText(int[] ports) {
        StringBuilder sb = new StringBuilder();
        for (int p : ports) sb.append(sb.length() == 0 ? "" : ",").append(p);
        return sb.toString();
    }

    /* ---------- is the traffic really going through WARP? ---------- */

    /**
     * Asks Cloudflare's own "trace" page which way this request came: {@link #PROBE_WARP} when it says WARP is on,
     * {@link #PROBE_DIRECT} when the network works but not through WARP, {@link #PROBE_NONE} when nothing answered.
     * The first request also makes the tunnel do its handshake, so this is what finds out whether Cloudflare can be
     * reached over the network the phone is on.
     */
    static int probe() {
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(traceUrl).openConnection();
            h.setConnectTimeout(6000);
            h.setReadTimeout(5000);
            h.setUseCaches(false);
            h.setInstanceFollowRedirects(false);
            int code = h.getResponseCode();
            String text = code == 200 ? read(h.getInputStream()) : "";
            if (text.contains("warp=on") || text.contains("warp=plus")) {
                WarpLog.add("check: Cloudflare says the traffic comes through WARP");
                return PROBE_WARP;
            }
            if (text.contains("warp=off")) {
                WarpLog.add("check: the network works, but Cloudflare says this traffic is not coming through WARP");
                return PROBE_DIRECT;
            }
            WarpLog.add("check: unexpected answer (HTTP " + code + ")");
            return PROBE_NONE;
        } catch (IOException e) {
            WarpLog.add("check: no answer (" + e.getClass().getSimpleName() + ")");
            return PROBE_NONE;
        } finally {
            if (h != null) h.disconnect();
        }
    }

    /* ---------- why can't Cloudflare be reached? ---------- */

    /** Names the network check looks up. Tests point these at local sockets. */
    static volatile String[] checkHosts = {"api.cloudflareclient.com", "engage.cloudflareclient.com"};
    /** "host:port" pairs the network check connects to over TCP. */
    static volatile String[] tcpTargets = {"api.cloudflareclient.com:443", "1.1.1.1:443", "162.159.198.1:443"};
    /** "host:port" pairs the network check sends a QUIC probe to over UDP (1.1.1.1 is the plain Cloudflare web address). */
    static volatile String[] quicTargets = {"1.1.1.1:443", "162.159.198.1:443"};
    /** Sites the network check looks at the way the app does (name, then a TLS handshake), to see how a block on them works. */
    static volatile String[] siteHosts = {"www.eporner.com"};
    /** The port of those sites (tests point it at a local server). */
    static volatile int sitePort = 443;
    /** How long connecting and the TLS handshake may take, each, in milliseconds (tests make it short). */
    static volatile int tlsStepMs = 4000;

    private static final ExecutorService CHECKS = Executors.newCachedThreadPool(new ThreadFactory() {
        @Override
        public Thread newThread(Runnable r) {
            Thread t = new Thread(r, "nova-warp-check");
            t.setDaemon(true);
            return t;
        }
    });

    /** Runs [c] on its own thread and gives up waiting after [ms] (a lookup that hangs must not hold the connection up). */
    static <T> T within(long ms, Callable<T> c) throws Exception {
        Future<T> f = CHECKS.submit(c);
        try {
            return f.get(ms, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            f.cancel(true);
            throw e;
        } catch (ExecutionException e) {
            Throwable t = e.getCause();
            if (t instanceof Exception) throw (Exception) t;
            throw e;
        }
    }

    /**
     * Writes what this network lets through to the log: whether the names resolve, whether Cloudflare's addresses answer
     * over TCP, and whether the UDP port that carries the newer WARP protocol (QUIC on 443) answers. This is what tells a
     * blocked network from a broken app when the connection does not come up. Never throws.
     */
    static void diagnose() {
        WarpLog.add("network check:");
        try {
            // All the checks run at the same time, so a network that answers nothing costs about 10 seconds, not minutes.
            final List<String> names = new ArrayList<String>();
            final List<Future<String>> results = new ArrayList<Future<String>>();
            for (final String h : checkHosts) queue(names, results, "  dns " + h + ": ", () -> dnsCheck(h));
            for (final String t : tcpTargets) queue(names, results, "  tcp " + t + ": ", () -> tcpCheck(t));
            for (final String t : quicTargets) queue(names, results, "  quic " + t + ": ", () -> quicCheck(t));
            for (final String h : siteHosts) {
                queue(names, results, "  site dns " + h + ": ", () -> dnsCheck(h));
                queue(names, results, "  site doh " + h + ": ", () -> dohCheck(h));
                queue(names, results, "  site tls " + h + ", phone DNS: ", () -> tlsCheck(h, false));
                queue(names, results, "  site tls " + h + ", DoH: ", () -> tlsCheck(h, true));
            }
            for (int i = 0; i < results.size(); i++) {
                String line;
                try {
                    line = results.get(i).get(15, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt(); // the caller is being stopped: say so and stop waiting
                    WarpLog.add(names.get(i) + "stopped");
                    for (Future<String> f : results) f.cancel(true);
                    return;
                } catch (TimeoutException e) {
                    line = "no result in 15 s";
                } catch (ExecutionException e) {
                    line = "failed (" + e.getCause().getClass().getSimpleName() + ")";
                }
                WarpLog.add(names.get(i) + line);
            }
        } catch (RuntimeException e) {
            WarpLog.add("  the check itself failed (" + e.getClass().getSimpleName() + ")");
        }
    }

    private static void queue(List<String> names, List<Future<String>> results, String name, Callable<String> c) {
        names.add(name);
        results.add(CHECKS.submit(c));
    }

    private static long msSince(long t0) {
        return (System.nanoTime() - t0) / 1000000L;
    }

    static String dnsCheck(final String host) {
        long t0 = System.nanoTime();
        try {
            InetAddress[] a = within(4000, new Callable<InetAddress[]>() {
                @Override
                public InetAddress[] call() throws Exception {
                    return InetAddress.getAllByName(host);
                }
            });
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < a.length && i < 3; i++) sb.append(i == 0 ? "" : ", ").append(a[i].getHostAddress());
            return sb + " (" + msSince(t0) + " ms)";
        } catch (TimeoutException e) {
            return "no answer in 4 s";
        } catch (Exception e) {
            return "failed (" + e.getClass().getSimpleName() + ")";
        }
    }

    static String tcpCheck(String target) {
        final String host = hostPart(target);
        final int port = portPart(target);
        long t0 = System.nanoTime();
        try {
            String ip = within(5000, new Callable<String>() {
                @Override
                public String call() throws Exception {
                    InetAddress a = InetAddress.getByName(host);
                    Socket s = new Socket();
                    try {
                        s.connect(new InetSocketAddress(a, port), 3000);
                    } finally {
                        try {
                            s.close();
                        } catch (IOException ignored) {
                            // nothing to do
                        }
                    }
                    return a.getHostAddress();
                }
            });
            return "connected to " + ip + " (" + msSince(t0) + " ms)";
        } catch (TimeoutException e) {
            return "no answer in 5 s";
        } catch (Exception e) {
            return "failed (" + e.getClass().getSimpleName() + ")";
        }
    }

    /**
     * Sends a QUIC packet with a version number nobody speaks. A QUIC server has to answer that with a "version
     * negotiation" packet (RFC 9000, section 6), which makes it a way to see whether UDP to a QUIC server gets through
     * without any handshake. No answer can also mean the server ignores such packets, so it is read next to the others.
     */
    static String quicCheck(String target) {
        final String host = hostPart(target);
        long t0 = System.nanoTime();
        DatagramSocket s = null;
        try {
            InetAddress a = within(4000, new Callable<InetAddress>() {
                @Override
                public InetAddress call() throws Exception {
                    return InetAddress.getByName(host);
                }
            });
            byte[] p = new byte[1200];
            new Random().nextBytes(p);
            p[0] = (byte) (0xC0 | (p[0] & 0x0F)); // long header, fixed bit set
            p[1] = 0x1a;
            p[2] = 0x2a;
            p[3] = 0x3a;
            p[4] = 0x4a;
            p[5] = 8; // destination connection id: 8 bytes
            p[14] = 8; // source connection id: 8 bytes
            s = new DatagramSocket();
            s.setSoTimeout(2500);
            s.send(new DatagramPacket(p, p.length, a, portPart(target)));
            byte[] buf = new byte[1500];
            DatagramPacket in = new DatagramPacket(buf, buf.length);
            s.receive(in);
            boolean vn = in.getLength() >= 7 && (buf[0] & 0x80) != 0 && buf[1] == 0 && buf[2] == 0 && buf[3] == 0 && buf[4] == 0;
            return (vn ? "answered (version negotiation" : "answered (" + in.getLength() + " bytes, not a version negotiation") + ", " + msSince(t0) + " ms)";
        } catch (SocketTimeoutException e) {
            return "no answer in 2.5 s";
        } catch (TimeoutException e) {
            return "no answer to the name lookup in 4 s";
        } catch (Exception e) {
            return "failed (" + e.getClass().getSimpleName() + ")";
        } finally {
            if (s != null) s.close();
        }
    }

    /** What a public DNS-over-HTTPS server says the address of [host] is (a network that blocks a site often lies to the phone's own DNS). */
    static String dohCheck(final String host) {
        long t0 = System.nanoTime();
        try {
            String ip = within(8000, () -> resolveOverHttps(host));
            return ip == null ? "no answer" : ip + " (" + msSince(t0) + " ms)";
        } catch (TimeoutException e) {
            return "no answer in 8 s";
        } catch (Exception e) {
            return "failed (" + brief(e) + ")";
        }
    }

    /**
     * A TLS handshake with [host] (its name in the handshake, so the certificate is checked for it), to the address the
     * phone's DNS gives or, with [viaDoh], to the one a DNS-over-HTTPS server gives. A block that works on the name shows
     * as a failing handshake on the first and a working one on the second; a block that reads the name in the handshake
     * fails both.
     */
    static String tlsCheck(final String host, final boolean viaDoh) {
        final long t0 = System.nanoTime();
        final String[] at = {""};
        try {
            return within(2L * tlsStepMs + 9000, () -> {
                String ip = viaDoh ? resolveOverHttps(host) : InetAddress.getByName(host).getHostAddress();
                if (ip == null) return "skipped (DNS-over-HTTPS gave no address)";
                at[0] = ip;
                Socket plain = new Socket();
                SSLSocket s = null;
                try {
                    plain.connect(new InetSocketAddress(InetAddress.getByName(ip), sitePort), tlsStepMs);
                    plain.setSoTimeout(tlsStepMs);
                    // layered on the connection, so the handshake carries the site's name (not the address) and the chain is checked by the system
                    s = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault()).createSocket(plain, host, sitePort, true);
                    s.setSoTimeout(tlsStepMs);
                    s.startHandshake();
                    SSLSession session = s.getSession();
                    Certificate[] chain = session.getPeerCertificates();
                    if (chain.length > 0 && chain[0] instanceof X509Certificate && !certCovers((X509Certificate) chain[0], host)) {
                        String who = ((X509Certificate) chain[0]).getSubjectX500Principal().getName();
                        return ip + " handshake done, but the certificate is for " + (who.length() > 60 ? who.substring(0, 60) : who) + ", not " + host;
                    }
                    return ip + " handshake ok (" + session.getProtocol() + ", " + msSince(t0) + " ms)";
                } finally {
                    try {
                        if (s != null) s.close();
                        else plain.close();
                    } catch (IOException ignored) {
                        // nothing to do
                    }
                }
            });
        } catch (TimeoutException e) {
            return (at[0].isEmpty() ? "" : at[0] + " ") + "no answer in time";
        } catch (Exception e) {
            return (at[0].isEmpty() ? "" : at[0] + " ") + "failed (" + brief(e) + ")";
        }
    }

    /** True when the certificate names [host] among its DNS names (a "*." name stands for exactly one label). */
    static boolean certCovers(X509Certificate c, String host) {
        try {
            Collection<List<?>> names = c.getSubjectAlternativeNames();
            if (names == null) return false;
            String h = host.toLowerCase(Locale.ROOT);
            for (List<?> n : names) {
                if (n.size() < 2 || !Integer.valueOf(2).equals(n.get(0)) || !(n.get(1) instanceof String)) continue;
                String p = ((String) n.get(1)).toLowerCase(Locale.ROOT);
                if (p.equals(h)) return true;
                int dot = h.indexOf('.');
                if (p.startsWith("*.") && dot > 0 && h.substring(dot + 1).equals(p.substring(2))) return true;
            }
        } catch (CertificateParsingException e) {
            // unreadable names: not covered
        }
        return false;
    }

    /** An exception as one short phrase: its name and the start of its message. */
    private static String brief(Throwable e) {
        String m = e.getMessage();
        return e.getClass().getSimpleName() + (m == null || m.isEmpty() ? "" : ": " + (m.length() > 70 ? m.substring(0, 70) : m));
    }

    private static String hostPart(String target) {
        int c = target.lastIndexOf(':');
        return c > 0 ? target.substring(0, c) : target;
    }

    private static int portPart(String target) {
        int c = target.lastIndexOf(':');
        try {
            return c > 0 ? Integer.parseInt(target.substring(c + 1)) : 443;
        } catch (NumberFormatException e) {
            return 443;
        }
    }

    /* ---------- HTTP ---------- */

    private static Response send(String method, String url, Client c, String bearer, String json) throws IOException {
        try {
            return sendOnce(method, url, null, c, bearer, json);
        } catch (IOException first) {
            if (!dohFallback) throw first;
            // A network that blocks a site often answers its DNS question with a wrong address, which fails later (in TLS or
            // as a time-out) instead of in the lookup. So any failure gets one more try, with the address a public
            // DNS-over-HTTPS server gives, when that differs from what the phone's own DNS says.
            String host = hostOf(url);
            String ip = resolveOverHttps(host);
            boolean dnsMissing = first instanceof UnknownHostException;
            if (ip == null) {
                if (dnsMissing) throw new IOException("the phone's DNS does not know " + host + " and DNS-over-HTTPS did not help");
                throw first;
            }
            if (!dnsMissing && systemKnows(host, ip)) throw first; // the same address again would fail the same way
            WarpLog.add((dnsMissing ? "the phone's DNS does not know " + host : first.getClass().getSimpleName() + " reaching " + host)
                    + "; trying " + ip + " from DNS-over-HTTPS");
            return sendOnce(method, url, ip, c, bearer, json);
        }
    }

    /** True when the phone's own DNS gives [ip] among the addresses of [host] (false when it gives none in time). */
    private static boolean systemKnows(final String host, String ip) {
        try {
            InetAddress[] all = within(4000, new Callable<InetAddress[]>() {
                @Override
                public InetAddress[] call() throws Exception {
                    return InetAddress.getAllByName(host);
                }
            });
            for (InetAddress a : all) {
                if (ip.equals(a.getHostAddress())) return true;
            }
        } catch (Exception ignored) {
            // no answer: it does not know it
        }
        return false;
    }

    private static Response sendOnce(String method, String url, String ip, Client c, String bearer, String json) throws IOException {
        final String host = hostOf(url);
        String target = url;
        if (ip != null) {
            URL u = new URL(url);
            target = u.getProtocol() + "://" + ip + (u.getPort() >= 0 ? ":" + u.getPort() : "") + u.getFile();
        }
        HttpURLConnection h = (HttpURLConnection) new URL(target).openConnection();
        try {
            h.setConnectTimeout(12000);
            h.setReadTimeout(20000);
            h.setUseCaches(false);
            h.setInstanceFollowRedirects(false);
            h.setRequestMethod(method);
            h.setRequestProperty("User-Agent", c.userAgent);
            h.setRequestProperty("CF-Client-Version", c.cfVersion);
            if (bearer != null) h.setRequestProperty("Authorization", "Bearer " + bearer);
            if (ip != null) {
                int up = new URL(url).getPort();
                h.setRequestProperty("Host", up >= 0 ? host + ":" + up : host);
                if (h instanceof HttpsURLConnection) {
                    HttpsURLConnection s = (HttpsURLConnection) h;
                    s.setSSLSocketFactory(new SniFactory(host));
                    s.setHostnameVerifier(new HostnameVerifier() {
                        @Override
                        public boolean verify(String hostname, SSLSession session) {
                            return HttpsURLConnection.getDefaultHostnameVerifier().verify(host, session);
                        }
                    });
                }
            }
            if (json != null) {
                byte[] b = json.getBytes(StandardCharsets.UTF_8);
                h.setDoOutput(true);
                h.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                h.setFixedLengthStreamingMode(b.length);
                OutputStream out = h.getOutputStream();
                try {
                    out.write(b);
                    out.flush();
                } finally {
                    out.close();
                }
            }
            int code = h.getResponseCode();
            InputStream in = code >= 400 ? h.getErrorStream() : h.getInputStream();
            return new Response(code, in == null ? "" : read(in));
        } finally {
            h.disconnect();
        }
    }

    /** An IPv4 address for [host] from a public DNS-over-HTTPS server (reached by its own address), or null. */
    static String resolveOverHttps(String host) {
        for (String base : dohServers) {
            HttpURLConnection h = null;
            try {
                h = (HttpURLConnection) new URL(base + host).openConnection();
                h.setConnectTimeout(5000);
                h.setReadTimeout(5000);
                h.setUseCaches(false);
                h.setRequestProperty("Accept", "application/dns-json");
                if (h.getResponseCode() != 200) continue;
                JSONObject o = new JSONObject(read(h.getInputStream()));
                JSONArray a = o.optJSONArray("Answer");
                for (int i = 0; a != null && i < a.length(); i++) {
                    JSONObject x = a.optJSONObject(i);
                    if (x != null && x.optInt("type", 0) == 1 && WarpAccount.validV4(x.optString("data", ""))) {
                        return x.optString("data", "");
                    }
                }
            } catch (IOException e) {
                // try the next server
            } catch (JSONException e) {
                // try the next server
            } finally {
                if (h != null) h.disconnect();
            }
        }
        return null;
    }

    /** Connects to an address but speaks to it as [sni]: the name the certificate is for. */
    private static final class SniFactory extends SSLSocketFactory {
        private final SSLSocketFactory d = (SSLSocketFactory) SSLSocketFactory.getDefault();
        private final String sni;

        SniFactory(String sni) {
            this.sni = sni;
        }

        @Override
        public String[] getDefaultCipherSuites() {
            return d.getDefaultCipherSuites();
        }

        @Override
        public String[] getSupportedCipherSuites() {
            return d.getSupportedCipherSuites();
        }

        @Override
        public Socket createSocket(Socket s, String host, int port, boolean autoClose) throws IOException {
            return d.createSocket(s, sni, port, autoClose);
        }

        @Override
        public Socket createSocket(String host, int port) throws IOException {
            return d.createSocket(host, port);
        }

        @Override
        public Socket createSocket(String host, int port, java.net.InetAddress local, int localPort) throws IOException {
            return d.createSocket(host, port, local, localPort);
        }

        @Override
        public Socket createSocket(java.net.InetAddress host, int port) throws IOException {
            return d.createSocket(host, port);
        }

        @Override
        public Socket createSocket(java.net.InetAddress host, int port, java.net.InetAddress local, int localPort) throws IOException {
            return d.createSocket(host, port, local, localPort);
        }
    }

    private static String hostOf(String url) throws IOException {
        return new URL(url).getHost();
    }

    private static String read(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while (bo.size() < MAX_BODY && (n = in.read(buf)) > 0) bo.write(buf, 0, n);
            return new String(bo.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            in.close();
        }
    }

    /** " (first words of the answer)" for a log line, or "". */
    private static String excerpt(String text) {
        if (text == null) return "";
        String t = text.replaceAll("\\s+", " ").trim();
        if (t.isEmpty()) return "";
        return " (" + (t.length() > 90 ? t.substring(0, 90) + "..." : t) + ")";
    }
}
