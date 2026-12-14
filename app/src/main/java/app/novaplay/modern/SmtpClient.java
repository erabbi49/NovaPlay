package app.novaplay.modern;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import java.security.cert.CertificateParsingException;
import java.security.cert.X509Certificate;
import java.util.Base64;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.SSLException;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLPeerUnverifiedException;
import javax.net.ssl.SSLSession;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * A small SMTP client for one job: log in to a mail server over an encrypted connection (TLS from the first byte,
 * the usual port 465) and hand it one finished message. No libraries, and no Android classes, so the same code runs
 * in the JVM tests.
 *
 * The server's certificate is always checked: it must be trusted by the platform and must be issued for the server's
 * name (checked by the TLS layer and again here). Nothing is sent before the encrypted connection is up, and the
 * password is only ever sent over it.
 */
final class SmtpClient {
    private SmtpClient() {
    }

    /** Where to connect and who to log in as. */
    static final class Config {
        String host = "";
        int port = 465;
        String user = "";
        String password = "";
        /** Time allowed to reach one address of the server. */
        int connectMs = 7000;
        /** Time allowed to wait for one answer. */
        int readMs = 20000;
        /** Time allowed for the whole job. */
        int totalMs = 60000;
        /** The platform's own sockets when null (tests hand in one that trusts their test certificate). */
        SSLSocketFactory factory;
    }

    /** The server refused something. {@code code} is its reply code; 0 when the reply made no sense. */
    static final class SmtpException extends IOException {
        private static final long serialVersionUID = 1L;
        final int code;

        SmtpException(int code, String message) {
            super(message);
            this.code = code;
        }
    }

    private static final Pattern ADDRESS = Pattern.compile("^[A-Za-z0-9._%+'\\-]{1,64}@[A-Za-z0-9.\\-]{1,253}$");
    private static final int MAX_LINE = 2000;
    private static final int MAX_REPLY = 16 * 1024;

    /** True for an address that is safe to put into a command (no spaces, quotes, brackets or line breaks). */
    static boolean validAddress(String a) {
        return a != null && ADDRESS.matcher(a).matches() && a.indexOf("..") < 0 && a.indexOf('@') == a.lastIndexOf('@');
    }

    /** Logs in and sends {@code message} (a complete RFC 5322 message, lines ended by CRLF) from one address to the others. */
    static void send(Config c, String from, List<String> to, byte[] message) throws IOException {
        if (c == null || c.host.isEmpty() || c.user.isEmpty() || c.password.isEmpty()) throw new IllegalArgumentException("not configured");
        if (!validAddress(from) || to == null || to.isEmpty()) throw new IllegalArgumentException("bad address");
        for (String t : to) if (!validAddress(t)) throw new IllegalArgumentException("bad address");
        long deadline = System.nanoTime() + c.totalMs * 1000000L;
        Socket raw = open(c, deadline);
        SSLSocket tls = null;
        try {
            tls = secure(c, raw);
            Dialog d = new Dialog(tls, deadline);
            d.expect(d.read(), 220, "greeting");
            Reply caps = d.cmd("EHLO localhost", "EHLO", 250);
            login(d, c, caps);
            d.cmd("MAIL FROM:<" + from + ">", "MAIL", 250);
            for (String t : to) d.cmd("RCPT TO:<" + t + ">", "RCPT", 250, 251);
            d.cmd("DATA", "DATA", 354);
            d.data(message);
            d.expect(d.read(), 250, "message");
            try {
                d.cmd("QUIT", "QUIT", 221);
            } catch (IOException ignored) {
                // the message was accepted; how the server says goodbye does not matter
            }
        } finally {
            closeQuietly(tls);
            closeQuietly(raw);
        }
    }

    /* ---------- connecting ---------- */

    /** Connects to the first address of the server that answers (a name can have several, some of them unreachable). */
    private static Socket open(Config c, long deadline) throws IOException {
        InetAddress[] all = InetAddress.getAllByName(c.host);
        IOException last = null;
        int tried = 0;
        for (InetAddress a : all) {
            if (tried++ >= 4) break;
            Socket s = new Socket();
            try {
                int ms = (int) Math.max(1000, Math.min(c.connectMs, left(deadline)));
                s.connect(new InetSocketAddress(a, c.port), ms);
                s.setSoTimeout(c.readMs);
                s.setTcpNoDelay(true);
                return s;
            } catch (IOException e) {
                last = e;
                closeQuietly(s);
            }
        }
        if (last != null) throw last;
        throw new UnknownHostException(c.host);
    }

    private static SSLSocket secure(Config c, Socket raw) throws IOException {
        SSLSocketFactory f = c.factory != null ? c.factory : (SSLSocketFactory) SSLSocketFactory.getDefault();
        SSLSocket t = (SSLSocket) f.createSocket(raw, c.host, c.port, true);
        try {
            t.setUseClientMode(true);
            SSLParameters p = t.getSSLParameters();
            p.setEndpointIdentificationAlgorithm("HTTPS");
            t.setSSLParameters(p);
            t.setSoTimeout(c.readMs);
            t.startHandshake();
            verifyHost(c.host, t.getSession());
            return t;
        } catch (IOException e) {
            closeQuietly(t);
            throw e;
        } catch (RuntimeException e) {
            closeQuietly(t);
            throw e;
        }
    }

    /** The name the server's certificate was issued for must be the name that was asked for. */
    static void verifyHost(String host, SSLSession session) throws SSLException {
        Certificate[] chain = session.getPeerCertificates();
        if (chain == null || chain.length == 0 || !(chain[0] instanceof X509Certificate)) {
            throw new SSLPeerUnverifiedException("the server sent no certificate");
        }
        if (!hostMatches(host, (X509Certificate) chain[0])) {
            throw new SSLPeerUnverifiedException("the server's certificate is not for " + host);
        }
    }

    /** Does the certificate name {@code host}? Subject alternative names first; the old common name only when there are none. */
    static boolean hostMatches(String host, X509Certificate cert) {
        String h = normalName(host);
        if (h.isEmpty()) return false;
        Collection<List<?>> alt;
        try {
            alt = cert.getSubjectAlternativeNames();
        } catch (CertificateParsingException e) {
            return false;
        }
        boolean hasDns = false;
        if (alt != null) {
            for (List<?> e : alt) {
                if (e == null || e.size() < 2 || !(e.get(0) instanceof Integer) || !(e.get(1) instanceof String)) continue;
                if ((Integer) e.get(0) != 2) continue; // 2 = a DNS name
                hasDns = true;
                if (nameMatches(h, normalName((String) e.get(1)))) return true;
            }
        }
        if (hasDns) return false;
        Matcher m = Pattern.compile("(?:^|,)CN=([^,]+)").matcher(cert.getSubjectX500Principal().getName(javax.security.auth.x500.X500Principal.RFC2253));
        return m.find() && nameMatches(h, normalName(m.group(1)));
    }

    private static String normalName(String s) {
        String n = s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
        return n.endsWith(".") ? n.substring(0, n.length() - 1) : n;
    }

    /** "mail.example.com" against "mail.example.com" or "*.example.com" (one label only, never "*.com"). */
    private static boolean nameMatches(String host, String pattern) {
        if (pattern.isEmpty()) return false;
        if (!pattern.startsWith("*.")) return host.equals(pattern);
        String rest = pattern.substring(1); // ".example.com"
        if (rest.indexOf('.', 1) < 0 || rest.indexOf('*') >= 0) return false;
        int dot = host.indexOf('.');
        return dot > 0 && host.substring(dot).equals(rest);
    }

    /* ---------- the conversation ---------- */

    private static void login(Dialog d, Config c, Reply caps) throws IOException {
        Set<String> ways = new HashSet<String>();
        for (String line : caps.lines) {
            String u = line.toUpperCase(Locale.ROOT);
            if (u.startsWith("AUTH ") || u.startsWith("AUTH=")) {
                for (String w : u.substring(5).split("[ =]+")) if (!w.isEmpty()) ways.add(w);
            }
        }
        Base64.Encoder b64 = Base64.getEncoder();
        if (ways.contains("PLAIN")) {
            byte[] id = ("\0" + c.user + "\0" + c.password).getBytes(StandardCharsets.UTF_8);
            d.cmd("AUTH PLAIN " + b64.encodeToString(id), "AUTH", 235);
        } else if (ways.contains("LOGIN")) {
            d.cmd("AUTH LOGIN", "AUTH", 334);
            d.cmd(b64.encodeToString(c.user.getBytes(StandardCharsets.UTF_8)), "AUTH", 334);
            d.cmd(b64.encodeToString(c.password.getBytes(StandardCharsets.UTF_8)), "AUTH", 235);
        } else {
            throw new SmtpException(0, "the server offers no password login");
        }
    }

    /** One answer of the server: a code and its text lines. */
    private static final class Reply {
        final int code;
        final List<String> lines;

        Reply(int code, List<String> lines) {
            this.code = code;
            this.lines = lines;
        }

        String first() {
            String s = lines.isEmpty() ? "" : lines.get(0);
            return s.length() > 160 ? s.substring(0, 160) : s;
        }
    }

    private static final class Dialog {
        private final InputStream in;
        private final OutputStream out;
        private final long deadline;

        Dialog(SSLSocket s, long deadline) throws IOException {
            this.in = new BufferedInputStream(s.getInputStream(), 4096);
            this.out = s.getOutputStream();
            this.deadline = deadline;
        }

        /** Sends one command and checks the answer. {@code what} names the step in an error (never the command itself: it may hold the password). */
        Reply cmd(String line, String what, int... ok) throws IOException {
            line(line);
            return expect(read(), ok, what);
        }

        void line(String text) throws IOException {
            if (text.indexOf('\r') >= 0 || text.indexOf('\n') >= 0) throw new IllegalArgumentException("line break in a command");
            out.write((text + "\r\n").getBytes(StandardCharsets.US_ASCII));
            out.flush();
        }

        Reply expect(Reply r, int code, String what) throws IOException {
            return expect(r, new int[] {code}, what);
        }

        Reply expect(Reply r, int[] ok, String what) throws IOException {
            for (int c : ok) if (r.code == c) return r;
            throw new SmtpException(r.code, what + " refused: " + r.code + " " + r.first());
        }

        Reply read() throws IOException {
            List<String> lines = new java.util.ArrayList<String>();
            int total = 0;
            while (true) {
                String l = readLine();
                total += l.length();
                if (total > MAX_REPLY) throw new SmtpException(0, "reply too long");
                if (l.length() < 3 || !Character.isDigit(l.charAt(0)) || !Character.isDigit(l.charAt(1)) || !Character.isDigit(l.charAt(2))) {
                    throw new SmtpException(0, "unexpected reply");
                }
                char sep = l.length() > 3 ? l.charAt(3) : ' ';
                lines.add(l.length() > 4 ? l.substring(4) : "");
                if (sep == ' ') return new Reply(Integer.parseInt(l.substring(0, 3)), lines);
                if (sep != '-') throw new SmtpException(0, "unexpected reply");
            }
        }

        private String readLine() throws IOException {
            if (System.nanoTime() > deadline) throw new SocketTimeoutException("the mail server was too slow");
            ByteArrayOutputStream b = new ByteArrayOutputStream(80);
            while (true) {
                int ch = in.read();
                if (ch < 0) throw new IOException("the mail server closed the connection");
                if (ch == '\n') break;
                if (b.size() >= MAX_LINE) throw new SmtpException(0, "reply line too long");
                if (ch != '\r') b.write(ch);
            }
            return new String(b.toByteArray(), StandardCharsets.ISO_8859_1);
        }

        /** The message after DATA: every line ends in CRLF, lines starting with a dot get a second one, then a lone dot ends it. */
        void data(byte[] m) throws IOException {
            ByteArrayOutputStream o = new ByteArrayOutputStream(m.length + m.length / 40 + 16);
            boolean lineStart = true;
            for (int i = 0; i < m.length; i++) {
                int b = m[i] & 0xff;
                if (b == '\r') {
                    if (i + 1 < m.length && m[i + 1] == '\n') i++;
                    o.write('\r');
                    o.write('\n');
                    lineStart = true;
                } else if (b == '\n') {
                    o.write('\r');
                    o.write('\n');
                    lineStart = true;
                } else {
                    if (lineStart && b == '.') o.write('.');
                    o.write(b);
                    lineStart = false;
                }
            }
            if (!lineStart) {
                o.write('\r');
                o.write('\n');
            }
            o.write('.');
            o.write('\r');
            o.write('\n');
            out.write(o.toByteArray());
            out.flush();
        }
    }

    private static long left(long deadline) {
        return Math.max(0, (deadline - System.nanoTime()) / 1000000L);
    }

    private static void closeQuietly(Socket s) {
        if (s == null) return;
        try {
            s.close();
        } catch (IOException ignored) {
            // already closed
        }
    }
}
