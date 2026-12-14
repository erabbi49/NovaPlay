package app.novaplay.modern;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Base64;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Turns one piece of feedback into the finished e-mail for the developer: a page that reads well on a phone (banner,
 * type label, the message, how to reply, details about the phone, optional technical notes), its plain-text twin and
 * the MIME wrapping that goes to the mail server. No Android classes, so the tests run it on a desktop JVM.
 */
final class FeedbackEmail {
    private FeedbackEmail() {
    }

    static final int MAX_MESSAGE = 2000;
    static final int MAX_CONTACT = 120;
    static final int MAX_TECH = 12000;
    static final String BANNER_CID = "nr-banner@novareel";

    private static final Pattern EMAIL = Pattern.compile(
            "^[A-Za-z0-9._%+'\\-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9\\-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9\\-]{0,61}[A-Za-z0-9])?)+$");
    private static final String FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,'Noto Sans','Noto Sans Bengali',sans-serif";
    private static final String MONO = "'SFMono-Regular',Menlo,Consolas,'Liberation Mono','Courier New',monospace";
    private static final String ACCENT = "#e11d48";

    /** What the person wrote and what the shell knows about the phone. Text is cleaned by {@link #build}. */
    static final class Input {
        /** A short reference (also in the subject), e.g. NR-7F3A9C. */
        String id = "";
        /** problem, idea or other. */
        String kind = "other";
        String message = "";
        /** What the person left for a reply: an address, a number, or nothing. */
        String contact = "";
        /** Technical notes the person agreed to send (or a page report); may be empty. */
        String tech = "";
        /** Where it was sent from: settings, report or crash. */
        String source = "settings";
        String appVersion = "";
        long appCode;
        String phone = "";
        String android = "";
        String screen = "";
        String network = "";
        String language = "";
        String installId = "";
        long timeMs;
    }

    /** The finished mail. */
    static final class Result {
        String subject = "";
        String html = "";
        String text = "";
        /** The address a reply should go to (the person's own, when they left one); empty otherwise. */
        String replyTo = "";
        /** The whole message as it goes over SMTP (ASCII, lines ended by CRLF). */
        byte[] mime = new byte[0];
    }

    /** Builds the mail. {@code banner} is the PNG shown on top; null shows a plain text banner instead. */
    static Result build(Input raw, String fromAddress, String toAddress, byte[] banner) {
        Input in = clean(raw);
        Result r = new Result();
        String kind = kindLabel(in.kind);
        boolean emailContact = EMAIL.matcher(in.contact).matches();
        r.replyTo = emailContact ? in.contact : "";
        r.subject = "[NovaReel] " + kind + ": " + snippet(in.message, 60);
        r.html = html(in, kind, emailContact, banner != null);
        r.text = text(in, kind, emailContact);
        r.mime = mime(r, in, fromAddress, toAddress, banner);
        return r;
    }

    /* ---------- cleaning ---------- */

    private static Input clean(Input s) {
        Input in = new Input();
        in.id = line(s.id, 24);
        in.kind = "problem".equals(s.kind) || "idea".equals(s.kind) ? s.kind : "other";
        in.message = block(s.message, MAX_MESSAGE);
        in.contact = line(s.contact, MAX_CONTACT);
        in.tech = block(s.tech, MAX_TECH);
        in.source = "report".equals(s.source) || "crash".equals(s.source) ? s.source : "settings";
        in.appVersion = line(s.appVersion, 40);
        in.appCode = s.appCode;
        in.phone = line(s.phone, 80);
        in.android = line(s.android, 60);
        in.screen = line(s.screen, 60);
        in.network = line(s.network, 60);
        in.language = line(s.language, 80);
        in.installId = line(s.installId, 16);
        in.timeMs = s.timeMs > 0 ? s.timeMs : System.currentTimeMillis();
        return in;
    }

    /** Text with its line breaks kept; control characters and text-direction overrides removed; cut at {@code max} characters. */
    static String block(String s, int max) {
        if (s == null) return "";
        String t = s.replace("\r\n", "\n").replace('\r', '\n');
        StringBuilder sb = new StringBuilder(Math.min(t.length(), max + 4));
        for (int i = 0; i < t.length(); i++) {
            char c = t.charAt(i);
            if (c == '\n' || c == '\t') sb.append(c == '\t' ? "    " : "\n");
            else if (c < 32 || c == 127 || (c >= 0x80 && c < 0xA0)) continue;
            else if ((c >= 0x202A && c <= 0x202E) || (c >= 0x2066 && c <= 0x2069) || c == 0xFEFF) continue;
            else sb.append(c);
        }
        String out = sb.toString().replaceAll("\n{3,}", "\n\n").trim();
        return cut(out, max);
    }

    /** One line of text, cut at {@code max} characters. */
    static String line(String s, int max) {
        return cut(block(s, max * 2).replaceAll("\\s+", " ").trim(), max);
    }

    private static String cut(String s, int max) {
        if (s.length() <= max) return s;
        int end = max;
        if (end > 0 && Character.isHighSurrogate(s.charAt(end - 1))) end--;
        return s.substring(0, end).trim() + "\u2026";
    }

    private static String snippet(String message, int max) {
        String one = message.replaceAll("\\s+", " ").trim();
        return one.isEmpty() ? "(no text)" : cut(one, max);
    }

    private static String kindLabel(String k) {
        if ("problem".equals(k)) return "Problem report";
        if ("idea".equals(k)) return "Idea";
        return "Other";
    }

    private static String sourceLabel(String s) {
        if ("report".equals(s)) return "Page report";
        if ("crash".equals(s)) return "Problem notice";
        return "Settings";
    }

    /* ---------- the page ---------- */

    private static String esc(String s) {
        StringBuilder sb = new StringBuilder(s.length() + 16);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '&': sb.append("&amp;"); break;
                case '<': sb.append("&lt;"); break;
                case '>': sb.append("&gt;"); break;
                case '"': sb.append("&quot;"); break;
                case '\'': sb.append("&#39;"); break;
                default: sb.append(c);
            }
        }
        return sb.toString();
    }

    /** Escaped text with its line breaks and indents kept (mail programs ignore white-space settings). */
    private static String para(String s) {
        String e = esc(s);
        StringBuilder sb = new StringBuilder(e.length() + 32);
        boolean lineStart = true;
        for (int i = 0; i < e.length(); i++) {
            char c = e.charAt(i);
            if (c == '\n') {
                sb.append("<br>");
                lineStart = true;
            } else if (c == ' ' && (lineStart || (i + 1 < e.length() && e.charAt(i + 1) == ' '))) {
                sb.append("&nbsp;");
            } else {
                sb.append(c);
                lineStart = false;
            }
        }
        return sb.toString();
    }

    private static String st(int size, int lh, int weight, String color) {
        return "font-family:" + FONT + ";font-size:" + size + "px;line-height:" + lh + "px;font-weight:" + weight + ";color:" + color + ";";
    }

    private static String stamp(long ms, String pattern) {
        SimpleDateFormat f = new SimpleDateFormat(pattern, Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("Asia/Dhaka"));
        return f.format(new Date(ms));
    }

    private static String label(String text) {
        return "<div style=\"" + st(11, 16, 700, "#64748b") + "letter-spacing:1.6px;padding:0 0 8px;\">" + esc(text) + "</div>";
    }

    private static void detail(StringBuilder sb, String name, String value, boolean last) {
        if (value.isEmpty()) return;
        String border = last ? "" : "border-bottom:1px solid #eef1f5;";
        sb.append("<tr><td width=\"34%\" valign=\"top\" style=\"padding:11px 6px 11px 16px;").append(border).append(st(13, 20, 400, "#64748b")).append("\">")
                .append(esc(name)).append("</td><td valign=\"top\" style=\"padding:11px 16px 11px 6px;").append(border).append(st(14, 20, 600, "#0f172a"))
                .append("word-break:break-word;overflow-wrap:anywhere;\">").append(esc(value)).append("</td></tr>");
    }

    private static String html(Input in, String kind, boolean emailContact, boolean banner) {
        String pillBg = "#ffe4ea", pillFg = "#be123c";
        if ("idea".equals(in.kind)) {
            pillBg = "#fff1cf";
            pillFg = "#a15c07";
        } else if ("other".equals(in.kind)) {
            pillBg = "#e6edf7";
            pillFg = "#334155";
        }
        String when = stamp(in.timeMs, "EEE, d MMM yyyy") + " \u00b7 " + stamp(in.timeMs, "h:mm a") + " (Bangladesh time)";
        StringBuilder h = new StringBuilder(8192);
        h.append("<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">")
                .append("<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">")
                .append("<meta http-equiv=\"Content-Type\" content=\"text/html; charset=UTF-8\">")
                .append("<meta name=\"x-apple-disable-message-reformatting\">")
                .append("<title>NovaReel feedback</title>")
                .append("<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table{border-collapse:separate}img{border:0;outline:none;text-decoration:none}")
                .append("@media only screen and (max-width:480px){.px{padding-left:18px!important;padding-right:18px!important}.hh{font-size:22px!important;line-height:28px!important}.bn a{display:block!important;text-align:center!important}}</style>")
                .append("</head><body style=\"margin:0;padding:0;background:#eceff4;\">");
        // text shown next to the subject in the inbox list
        h.append("<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;font-size:1px;line-height:1px;\">")
                .append(esc(kind + ": " + snippet(in.message, 110)));
        for (int i = 0; i < 60; i++) h.append("&nbsp;&zwnj;");
        h.append("</div>");
        h.append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"#eceff4\" style=\"background:#eceff4;\"><tr><td align=\"center\" style=\"padding:16px 10px 30px;\">");
        h.append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"#ffffff\" style=\"max-width:600px;width:100%;background:#ffffff;border:1px solid #dfe3ea;border-radius:16px;border-collapse:separate;overflow:hidden;\">");

        // banner
        if (banner) {
            h.append("<tr><td bgcolor=\"#0a0a0d\" style=\"background:#0a0a0d;line-height:0;font-size:0;\"><img src=\"cid:").append(BANNER_CID)
                    .append("\" width=\"600\" alt=\"NovaReel \u00b7 User feedback\" style=\"display:block;width:100%;max-width:600px;height:auto;")
                    .append(st(20, 28, 800, "#f3f3f6")).append("\"></td></tr>");
        } else {
            h.append("<tr><td class=\"px\" bgcolor=\"#0a0a0d\" style=\"background:#0a0a0d;padding:30px 28px;border-bottom:4px solid ").append(ACCENT).append(";\">")
                    .append("<span style=\"").append(st(32, 38, 800, "#f3f3f6")).append("\">Nova</span><span style=\"").append(st(32, 38, 800, "#ff3d6a")).append("\">Reel</span>")
                    .append("<div style=\"").append(st(12, 18, 600, "#b4b4c2")).append("letter-spacing:3px;\">USER FEEDBACK</div></td></tr>");
        }

        // type, title, time
        h.append("<tr><td class=\"px\" style=\"padding:26px 28px 4px;\">")
                .append("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td bgcolor=\"").append(pillBg).append("\" style=\"background:").append(pillBg)
                .append(";border-radius:999px;padding:6px 14px;").append(st(12, 16, 700, pillFg)).append("letter-spacing:1.2px;\">").append(esc(kind.toUpperCase(Locale.ROOT))).append("</td></tr></table>")
                .append("<div class=\"hh\" style=\"").append(st(24, 31, 700, "#0f172a")).append("padding:14px 0 6px;\">New feedback from a NovaReel user</div>")
                .append("<div style=\"").append(st(14, 21, 400, "#64748b")).append("\">").append(esc(when)).append("</div></td></tr>");

        // the message
        h.append("<tr><td class=\"px\" style=\"padding:22px 28px 4px;\">").append(label("MESSAGE"))
                .append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr>")
                .append("<td width=\"4\" bgcolor=\"").append(ACCENT).append("\" style=\"width:4px;background:").append(ACCENT).append(";border-radius:4px 0 0 4px;font-size:0;line-height:0;\">&nbsp;</td>")
                .append("<td bgcolor=\"#f8fafc\" style=\"background:#f8fafc;border:1px solid #e5e9f0;border-left:0;border-radius:0 12px 12px 0;padding:16px 18px;").append(st(16, 26, 400, "#0f172a"))
                .append("word-break:break-word;overflow-wrap:anywhere;\">").append(in.message.isEmpty() ? "<i style=\"color:#94a3b8;\">(no text)</i>" : para(in.message)).append("</td></tr></table></td></tr>");

        // how to reply
        h.append("<tr><td class=\"px\" style=\"padding:22px 28px 4px;\">").append(label("REPLY CONTACT"));
        if (in.contact.isEmpty()) {
            h.append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td bgcolor=\"#f8fafc\" style=\"background:#f8fafc;border:1px dashed #cbd5e1;border-radius:12px;padding:14px 16px;")
                    .append(st(14, 21, 400, "#64748b")).append("\">No contact was left, so this one cannot be answered.</td></tr></table>");
        } else {
            h.append("<div style=\"").append(st(17, 25, 700, "#0f172a")).append("word-break:break-word;overflow-wrap:anywhere;\">").append(esc(in.contact)).append("</div>");
            if (emailContact) {
                h.append("<div style=\"").append(st(13, 20, 400, "#64748b")).append("padding:2px 0 14px;\">Press Reply: the answer goes straight to this person.</div>")
                        .append("<table role=\"presentation\" class=\"bn\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td bgcolor=\"").append(ACCENT).append("\" style=\"background:").append(ACCENT)
                        .append(";border-radius:12px;text-align:center;\"><a href=\"mailto:").append(mailtoQuery(in.contact)).append("\" style=\"display:block;padding:15px 24px;")
                        .append(st(16, 22, 700, "#ffffff")).append("text-decoration:none;\">Reply to this user</a></td></tr></table>");
            } else {
                h.append("<div style=\"").append(st(13, 20, 400, "#64748b")).append("padding:2px 0 0;\">They asked to be reached here.</div>");
            }
        }
        h.append("</td></tr>");

        // the phone
        StringBuilder rows = new StringBuilder();
        String[][] d = {
            {"App", ("NovaReel " + in.appVersion + (in.appCode > 0 ? " (build " + in.appCode + ")" : "")).trim()},
            {"Phone", in.phone},
            {"Android", in.android},
            {"Screen", in.screen},
            {"Network", in.network},
            {"Language", in.language},
            {"Sent from", sourceLabel(in.source)},
            {"Install ID", in.installId},
            {"Reference", in.id}
        };
        int count = 0, shown = 0;
        for (String[] row : d) if (!row[1].isEmpty()) count++;
        for (String[] row : d) {
            if (row[1].isEmpty()) continue;
            shown++;
            detail(rows, row[0], row[1], shown == count);
        }
        h.append("<tr><td class=\"px\" style=\"padding:22px 28px 4px;\">").append(label("DETAILS"))
                .append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"border:1px solid #e5e9f0;border-radius:12px;border-collapse:separate;\">")
                .append(rows).append("</table></td></tr>");

        // technical notes
        if (!in.tech.isEmpty()) {
            h.append("<tr><td class=\"px\" style=\"padding:22px 28px 4px;\">").append(label("TECHNICAL NOTES"))
                    .append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td bgcolor=\"#0f172a\" style=\"background:#0f172a;border-radius:12px;padding:14px 16px;font-family:")
                    .append(MONO).append(";font-size:12px;line-height:18px;color:#e2e8f0;word-break:break-word;overflow-wrap:anywhere;\">").append(para(in.tech)).append("</td></tr></table>")
                    .append("<div style=\"").append(st(12, 18, 400, "#94a3b8")).append("padding:8px 2px 0;\">Sent along by the user. Contains no videos or watch history.</div></td></tr>");
        }

        // footer
        h.append("<tr><td style=\"height:26px;line-height:26px;font-size:0;\">&nbsp;</td></tr>");
        h.append("<tr><td class=\"px\" bgcolor=\"#f8fafc\" style=\"background:#f8fafc;border-top:1px solid #e5e9f0;padding:20px 28px 24px;\">")
                .append("<div style=\"").append(st(12, 19, 600, "#475569")).append("\">NovaReel ").append(esc(in.appVersion)).append(" \u00b7 automatic feedback notice</div>")
                .append("<div style=\"").append(st(12, 19, 400, "#94a3b8")).append("padding-top:2px;\">Sent by the app on ").append(esc(stamp(in.timeMs, "d MMM yyyy, h:mm:ss a"))).append(".</div></td></tr>");

        h.append("</table></td></tr></table></body></html>");
        return h.toString();
    }

    private static String mailtoQuery(String address) {
        try {
            String a = URLEncoder.encode(address, "UTF-8").replace("+", "%2B").replace("%40", "@");
            String subject = URLEncoder.encode("Re: NovaReel feedback", "UTF-8").replace("+", "%20");
            return esc(a + "?subject=" + subject);
        } catch (java.io.UnsupportedEncodingException e) {
            return esc(address);
        }
    }

    /* ---------- plain text ---------- */

    private static String text(Input in, String kind, boolean emailContact) {
        StringBuilder t = new StringBuilder(2048);
        t.append("NovaReel - new feedback (").append(kind).append(")\n")
                .append(stamp(in.timeMs, "EEE, d MMM yyyy, h:mm a")).append(" Bangladesh time\n");
        t.append("\nMESSAGE\n").append(in.message.isEmpty() ? "(no text)" : in.message).append('\n');
        t.append("\nREPLY CONTACT\n").append(in.contact.isEmpty() ? "None left - this one cannot be answered."
                : in.contact + (emailContact ? "\n(Press Reply to answer this person.)" : "")).append('\n');
        t.append("\nDETAILS\n");
        String[][] d = {
            {"App", ("NovaReel " + in.appVersion + (in.appCode > 0 ? " (build " + in.appCode + ")" : "")).trim()},
            {"Phone", in.phone}, {"Android", in.android}, {"Screen", in.screen}, {"Network", in.network},
            {"Language", in.language}, {"Sent from", sourceLabel(in.source)}, {"Install ID", in.installId}, {"Reference", in.id}
        };
        for (String[] row : d) if (!row[1].isEmpty()) t.append(row[0]).append(": ").append(row[1]).append('\n');
        if (!in.tech.isEmpty()) t.append("\nTECHNICAL NOTES\n").append(in.tech).append('\n');
        t.append("\n--\nSent automatically by NovaReel ").append(in.appVersion).append('\n');
        return t.toString();
    }

    /* ---------- MIME ---------- */

    private static String boundary(String tag) {
        return "=_nr_" + tag + "_" + UUID.randomUUID().toString().replace("-", "");
    }

    private static String b64(byte[] data) {
        return Base64.getMimeEncoder(76, new byte[] {'\r', '\n'}).encodeToString(data) + "\r\n";
    }

    private static String crlf(String s) {
        return s.replace("\r\n", "\n").replace("\n", "\r\n");
    }

    /** A header value as plain ASCII: words with other characters become =?UTF-8?B?...?= (each word short enough for one line). */
    static String headerWord(String v) {
        boolean ascii = true;
        for (int i = 0; i < v.length(); i++) {
            char c = v.charAt(i);
            if (c < 32 || c > 126) {
                ascii = false;
                break;
            }
        }
        if (ascii) return v;
        StringBuilder out = new StringBuilder();
        StringBuilder chunk = new StringBuilder();
        int bytes = 0;
        for (int i = 0; i < v.length(); ) {
            int cp = v.codePointAt(i);
            int len = Character.charCount(cp);
            int n = new String(Character.toChars(cp)).getBytes(StandardCharsets.UTF_8).length;
            if (bytes + n > 42) {
                appendWord(out, chunk.toString());
                chunk.setLength(0);
                bytes = 0;
            }
            chunk.appendCodePoint(cp);
            bytes += n;
            i += len;
        }
        if (chunk.length() > 0) appendWord(out, chunk.toString());
        return out.toString();
    }

    private static void appendWord(StringBuilder out, String s) {
        if (out.length() > 0) out.append("\r\n ");
        out.append("=?UTF-8?B?").append(Base64.getEncoder().encodeToString(s.getBytes(StandardCharsets.UTF_8))).append("?=");
    }

    private static byte[] mime(Result r, Input in, String from, String to, byte[] banner) {
        String domain = from.substring(from.indexOf('@') + 1);
        String alt = boundary("alt"), rel = boundary("rel");
        StringBuilder m = new StringBuilder(r.html.length() * 2 + (banner == null ? 0 : banner.length * 2) + 2048);
        m.append("Date: ").append(rfcDate(in.timeMs)).append("\r\n");
        m.append("From: NovaReel Feedback <").append(from).append(">\r\n");
        m.append("To: <").append(to).append(">\r\n");
        if (!r.replyTo.isEmpty()) m.append("Reply-To: <").append(r.replyTo).append(">\r\n");
        m.append("Subject: ").append(headerWord(r.subject)).append("\r\n");
        m.append("Message-ID: <").append(UUID.randomUUID().toString().replace("-", "")).append('@').append(domain).append(">\r\n");
        m.append("MIME-Version: 1.0\r\n");
        m.append("Auto-Submitted: auto-generated\r\n");
        m.append("X-Mailer: NovaReel ").append(in.appVersion.isEmpty() ? "app" : in.appVersion).append("\r\n");
        if (!in.id.isEmpty()) m.append("X-NovaReel-Feedback: ").append(in.id.replaceAll("[^A-Za-z0-9._-]", "")).append("\r\n");
        m.append("Content-Type: multipart/alternative;\r\n boundary=\"").append(alt).append("\"\r\n\r\n");
        m.append("This is a multi-part message in MIME format.\r\n\r\n");

        m.append("--").append(alt).append("\r\n");
        m.append("Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n");
        m.append(b64(crlf(r.text).getBytes(StandardCharsets.UTF_8))).append("\r\n");

        m.append("--").append(alt).append("\r\n");
        if (banner != null) {
            m.append("Content-Type: multipart/related; type=\"text/html\";\r\n boundary=\"").append(rel).append("\"\r\n\r\n");
            m.append("--").append(rel).append("\r\n");
        }
        m.append("Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n");
        m.append(b64(crlf(r.html).getBytes(StandardCharsets.UTF_8))).append("\r\n");
        if (banner != null) {
            m.append("--").append(rel).append("\r\n");
            m.append("Content-Type: image/png; name=\"novareel-banner.png\"\r\nContent-Transfer-Encoding: base64\r\n");
            m.append("Content-ID: <").append(BANNER_CID).append(">\r\nContent-Disposition: inline; filename=\"novareel-banner.png\"\r\n\r\n");
            m.append(b64(banner)).append("\r\n");
            m.append("--").append(rel).append("--\r\n\r\n");
        }
        m.append("--").append(alt).append("--\r\n");
        return m.toString().getBytes(StandardCharsets.US_ASCII);
    }

    private static String rfcDate(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss Z", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("Asia/Dhaka"));
        return f.format(new Date(ms));
    }
}
