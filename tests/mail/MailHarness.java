package app.novaplay.modern;

import java.io.FileInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;

/**
 * Test driver for FeedbackEmail and SmtpClient (they have no Android dependencies, so they run on a desktop JVM).
 *   build  OUT_DIR BANNER_PNG            writes every sample as NAME.eml / NAME.html / NAME.txt / NAME.subject
 *   send   HOST PORT USER PASS FROM TO SAMPLE BANNER_PNG [TRUST_P12]   sends one sample and prints a JSON result
 */
public class MailHarness {
    static final long WHEN = 1797171243000L; // 2026-12-13 20:14:03 in Dhaka

    static FeedbackEmail.Input base() {
        FeedbackEmail.Input in = new FeedbackEmail.Input();
        in.id = "NR-7F3A9C";
        in.appVersion = "1.1.0";
        in.appCode = 2;
        in.phone = "Samsung SM-A546E";
        in.android = "14 (API 34)";
        in.screen = "412 × 915 dp · 2.6×";
        in.network = "Wi-Fi";
        in.language = "en-US · Asia/Dhaka";
        in.installId = "3f9a21c0";
        in.timeMs = WHEN;
        return in;
    }

    static Map<String, FeedbackEmail.Input> samples() {
        Map<String, FeedbackEmail.Input> m = new LinkedHashMap<String, FeedbackEmail.Input>();
        FeedbackEmail.Input a = base();
        a.kind = "problem";
        a.source = "report";
        a.contact = "someone+nr@example.com";
        a.message = "The home page shows only 4 videos and page 2 never loads.\n\nSteps:\n  1. Open Home\n  2. Scroll down\n  3. Tap 2 in the pager\n\n"
                + "Also <script>alert(1)</script> & \"quotes\" 'single' should show as plain text.";
        a.tech = "NovaReel 1.1.0 (2)\nSamsung SM-A546E, Android 14 (API 34), network: Wi-Fi, VPN: no, DNS: 8.8.8.8\n"
                + "settings: {\"autoplay\":true,\"muted\":true,\"feedQ\":\"480\",\"layout\":\"big\"}\n\n— last problem report —\n"
                + "java.lang.IllegalStateException: boom\n    at app.novaplay.modern.MainActivity.run(MainActivity.java:123)\n    at android.os.Handler.handleCallback(Handler.java:938)\n\n"
                + "— video —\n12:01:05  GET cdn.example.net 206 0-1048575\n12:01:06  GET cdn.example.net 206 1048576-2097151\n.leading dot line\n";
        m.put("problem", a);
        FeedbackEmail.Input b = base();
        b.kind = "idea";
        b.message = "Please add a sleep timer.";
        m.put("idea", b);
        FeedbackEmail.Input c = base();
        c.kind = "other";
        c.contact = "+8801712345678";
        c.message = "অ্যাপটা অনেক সুন্দর! 😍 ডাউনলোড করার পর ভিডিও খুঁজে পাই না। "
                + "Thank you for the great app, it is really smooth and the autoplay feels like a real streaming service.";
        m.put("other-bn", c);
        FeedbackEmail.Input d = base();
        d.kind = "problem";
        d.contact = "not an email@";
        d.source = "crash";
        StringBuilder sb = new StringBuilder("\r\n.starts with a dot\r\n..two dots\r\n\tTabbed line\r\nBidi ‮ override and ctrl \u0001\u0007 chars\r\n");
        for (int i = 0; i < 300; i++) sb.append('w');
        sb.append("\r\n\r\n\r\n\r\nafter many blank lines");
        d.message = sb.toString();
        m.put("edge", d);
        FeedbackEmail.Input e = base();
        e.kind = "weird";
        e.message = "";
        e.contact = "";
        e.source = "unknown";
        m.put("empty", e);
        return m;
    }

    static Path write(Path dir, String name, byte[] data) throws Exception {
        return Files.write(dir.resolve(name), data);
    }

    public static void main(String[] a) throws Exception {
        if (a.length == 0) throw new IllegalArgumentException("mode");
        if ("build".equals(a[0])) {
            Path out = Paths.get(a[1]);
            Files.createDirectories(out);
            byte[] banner = Files.readAllBytes(Paths.get(a[2]));
            for (Map.Entry<String, FeedbackEmail.Input> e : samples().entrySet()) {
                FeedbackEmail.Result r = FeedbackEmail.build(e.getValue(), "sender@gmail.example", "dev@gmail.example", banner);
                write(out, e.getKey() + ".eml", r.mime);
                write(out, e.getKey() + ".html", r.html.getBytes(StandardCharsets.UTF_8));
                write(out, e.getKey() + ".txt", r.text.getBytes(StandardCharsets.UTF_8));
                write(out, e.getKey() + ".subject", r.subject.getBytes(StandardCharsets.UTF_8));
                FeedbackEmail.Result nb = FeedbackEmail.build(e.getValue(), "sender@gmail.example", "dev@gmail.example", null);
                write(out, e.getKey() + "-nobanner.eml", nb.mime);
                write(out, e.getKey() + "-nobanner.html", nb.html.getBytes(StandardCharsets.UTF_8));
            }
            return;
        }
        if ("send".equals(a[0])) {
            SmtpClient.Config c = new SmtpClient.Config();
            c.host = a[1];
            c.port = Integer.parseInt(a[2]);
            c.user = a[3];
            c.password = a[4];
            c.connectMs = 3000;
            c.readMs = 5000;
            c.totalMs = 20000;
            String from = a[5], to = a[6];
            FeedbackEmail.Input in = samples().get(a[7]);
            byte[] banner = "none".equals(a[8]) ? null : Files.readAllBytes(Paths.get(a[8]));
            if (a.length > 9) {
                KeyStore ks = KeyStore.getInstance("PKCS12");
                try (InputStream is = new FileInputStream(a[9])) {
                    ks.load(is, "changeit".toCharArray());
                }
                TrustManagerFactory tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
                tmf.init(ks);
                SSLContext ctx = SSLContext.getInstance("TLS");
                ctx.init(null, tmf.getTrustManagers(), null);
                c.factory = ctx.getSocketFactory();
            }
            FeedbackEmail.Result r = FeedbackEmail.build(in, from, to, banner);
            List<String> rcpt = new ArrayList<String>(Collections.singletonList(to));
            try {
                SmtpClient.send(c, from, rcpt, r.mime);
                System.out.println("{\"ok\":true}");
            } catch (Exception ex) {
                int code = ex instanceof SmtpClient.SmtpException ? ((SmtpClient.SmtpException) ex).code : -1;
                System.out.println("{\"ok\":false,\"class\":\"" + ex.getClass().getName() + "\",\"code\":" + code + ",\"msg\":\""
                        + String.valueOf(ex.getMessage()).replace("\\", "\\\\").replace("\"", "'").replace("\n", " ") + "\"}");
            }
            return;
        }
        if ("raw".equals(a[0])) {
            // raw HOST PORT USER PASS FROM TO TRUST_P12: a hand-made message with lines that start with a dot, lone line feeds and no final line break
            SmtpClient.Config c = new SmtpClient.Config();
            c.host = a[1];
            c.port = Integer.parseInt(a[2]);
            c.user = a[3];
            c.password = a[4];
            c.readMs = 5000;
            KeyStore ks = KeyStore.getInstance("PKCS12");
            try (InputStream is = new FileInputStream(a[7])) {
                ks.load(is, "changeit".toCharArray());
            }
            TrustManagerFactory tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tmf.init(ks);
            SSLContext ctx = SSLContext.getInstance("TLS");
            ctx.init(null, tmf.getTrustManagers(), null);
            c.factory = ctx.getSocketFactory();
            String msg = "From: <" + a[5] + ">\r\nTo: <" + a[6] + ">\r\nSubject: dots\r\n\r\n.first dot\r\n..two dots\nlone line feed\r\n.\r\nlast line without a line break";
            try {
                SmtpClient.send(c, a[5], Collections.singletonList(a[6]), msg.getBytes(StandardCharsets.US_ASCII));
                System.out.println("{\"ok\":true}");
            } catch (Exception ex) {
                System.out.println("{\"ok\":false,\"class\":\"" + ex.getClass().getName() + "\",\"msg\":\"" + String.valueOf(ex.getMessage()).replace("\"", "'") + "\"}");
            }
            return;
        }
        throw new IllegalArgumentException("unknown mode " + a[0]);
    }
}
