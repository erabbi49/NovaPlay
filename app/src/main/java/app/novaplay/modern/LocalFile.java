package app.novaplay.modern;

import java.io.File;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.URI;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Answers the player's requests for a downloaded video the way a web server would (200, or 206 for a byte range),
 * so a download plays and seeks like any other video. Only files inside the app's own download folder are served.
 */
final class LocalFile {
    private LocalFile() {
    }

    /** The answer for [url] ("file:///...") and the request's headers, or null when it is not a file this app may serve. */
    static MediaProxy.Reply reply(String url, Map<String, String> in, File allowedDir) {
        RandomAccessFile raf = null;
        try {
            File f = new File(new URI(url)).getCanonicalFile();
            File dir = allowedDir == null ? null : allowedDir.getCanonicalFile();
            if (dir == null || !f.getPath().startsWith(dir.getPath() + File.separator) || !f.isFile()) return null;
            long len = f.length();
            long start = 0;
            long end = len - 1;
            boolean partial = false;
            String r = header(in, "Range");
            if (r != null) {
                long[] span = parseRange(r.trim(), len);
                if (span == null) {
                    Map<String, String> h = new HashMap<String, String>();
                    h.put("Content-Range", "bytes */" + len);
                    h.put("Accept-Ranges", "bytes");
                    h.put("Content-Length", "0");
                    return new MediaProxy.Reply(416, "Range Not Satisfiable", mimeOf(f.getName()), h,
                            new java.io.ByteArrayInputStream(new byte[0]));
                }
                start = span[0];
                end = span[1];
                partial = true;
            }
            long n = len == 0 ? 0 : end - start + 1;
            raf = new RandomAccessFile(f, "r");
            raf.seek(start);
            Map<String, String> h = new HashMap<String, String>();
            h.put("Accept-Ranges", "bytes");
            h.put("Content-Length", String.valueOf(n));
            if (partial) h.put("Content-Range", "bytes " + start + "-" + end + "/" + len);
            return new MediaProxy.Reply(partial ? 206 : 200, partial ? "Partial Content" : "OK", mimeOf(f.getName()), h,
                    new Limited(raf, n));
        } catch (Exception e) {
            if (raf != null) {
                try {
                    raf.close();
                } catch (IOException ignored) {
                    // nothing more to do
                }
            }
            return null;
        }
    }

    /** "bytes=A-B", "bytes=A-" or "bytes=-N" against a file of [len] bytes: {first, last}, or null when unsatisfiable. */
    static long[] parseRange(String r, long len) {
        if (!r.regionMatches(true, 0, "bytes=", 0, 6) || len <= 0) return null;
        String v = r.substring(6).trim();
        int dash = v.indexOf('-');
        if (dash < 0 || v.indexOf(',') >= 0) return null;
        try {
            String a = v.substring(0, dash).trim();
            String b = v.substring(dash + 1).trim();
            long start;
            long end;
            if (a.isEmpty()) { // the last N bytes
                long n = Long.parseLong(b);
                if (n <= 0) return null;
                start = Math.max(0, len - n);
                end = len - 1;
            } else {
                start = Long.parseLong(a);
                end = b.isEmpty() ? len - 1 : Math.min(Long.parseLong(b), len - 1);
            }
            if (start < 0 || start >= len || end < start) return null;
            return new long[]{start, end};
        } catch (NumberFormatException e) {
            return null;
        }
    }

    static String mimeOf(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".webm")) return "video/webm";
        if (n.endsWith(".mov")) return "video/quicktime";
        if (n.endsWith(".mkv")) return "video/x-matroska";
        return "video/mp4";
    }

    private static String header(Map<String, String> m, String name) {
        if (m == null) return null;
        for (Map.Entry<String, String> e : m.entrySet()) {
            if (e.getKey() != null && e.getKey().equalsIgnoreCase(name)) return e.getValue();
        }
        return null;
    }

    /** At most [left] bytes of the file from where it was positioned; closing it closes the file. */
    private static final class Limited extends FilterInputStream {
        private final RandomAccessFile raf;
        private long left;

        Limited(RandomAccessFile raf, long left) {
            super(null);
            this.raf = raf;
            this.left = left;
        }

        @Override
        public int read() throws IOException {
            byte[] one = new byte[1];
            int n = read(one, 0, 1);
            return n < 0 ? -1 : one[0] & 0xff;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = raf.read(b, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }

        @Override
        public long skip(long n) throws IOException {
            long k = Math.min(n, left);
            if (k <= 0) return 0;
            raf.seek(raf.getFilePointer() + k);
            left -= k;
            return k;
        }

        @Override
        public int available() {
            return (int) Math.min(left, Integer.MAX_VALUE);
        }

        @Override
        public void close() throws IOException {
            raf.close();
        }
    }
}
