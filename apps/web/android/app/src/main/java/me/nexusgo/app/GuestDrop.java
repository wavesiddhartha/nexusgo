package me.nexusgo.app;

import android.content.Context;
import android.net.Uri;
import android.util.Log;

import com.getcapacitor.JSObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * QR guest drop: a tiny HTTP server on a random port that serves exactly one file (or one folder, zipped on the fly)
 * at a one-time link http://<lan-ip>:<port>/<token>. It only answers phones on the same local network, and shuts
 * down when the sheet closes, on Stop, or when the countdown ends.
 */
final class GuestDrop {
    private static final String TAG = "NexusLan";
    private static final int BUFFER = 256 * 1024;
    private static final long DEFAULT_TTL_MS = 10 * 60_000L;

    interface Listener { void onDrop(JSObject state); }

    private static final Object LOCK = new Object();
    private static Session current;
    private static Listener listener;
    private static final ScheduledExecutorService TIMER = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "nexus-drop-timer");
        t.setDaemon(true);
        return t;
    });

    private GuestDrop() {}

    static void setListener(Listener l) { listener = l; }

    /** Bytes served to guests, for the data-saved counter. */
    static volatile java.util.function.LongConsumer meter;

    private static void metered(long bytes) {
        java.util.function.LongConsumer m = meter;
        if (m != null && bytes > 0) { try { m.accept(bytes); } catch (Exception ignored) {} }
    }

    /** What the drop serves: a single file, or a list of files that become one zip. */
    static final class Source {
        final List<Uri> uris = new ArrayList<>();
        final List<String> names = new ArrayList<>();
        final List<Long> sizes = new ArrayList<>();
        boolean zip;
        String name = "file";
        String mime = "application/octet-stream";
    }

    /**
     * Lists a picked folder (and its subfolders) into a zip source. Names keep their relative paths.
     * Capped at 5000 files so a huge tree can't hang the picker; empty folders give a clear error.
     */
    static Source fromTree(Context context, Uri tree) throws Exception {
        Source src = new Source();
        src.zip = true;
        src.mime = "application/zip";
        android.content.ContentResolver cr = context.getContentResolver();
        String rootId = android.provider.DocumentsContract.getTreeDocumentId(tree);
        String rootName = "folder";
        try (android.database.Cursor c = cr.query(android.provider.DocumentsContract.buildDocumentUriUsingTree(tree, rootId),
            new String[] { android.provider.DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) rootName = c.getString(0);
        }
        src.name = GuestDropRules.cleanName(rootName) + ".zip";
        java.util.ArrayDeque<String[]> todo = new java.util.ArrayDeque<>();
        todo.add(new String[] { rootId, "" });
        while (!todo.isEmpty() && src.uris.size() < 5000) {
            String[] dir = todo.poll();
            Uri children = android.provider.DocumentsContract.buildChildDocumentsUriUsingTree(tree, dir[0]);
            try (android.database.Cursor c = cr.query(children, new String[] {
                android.provider.DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                android.provider.DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                android.provider.DocumentsContract.Document.COLUMN_MIME_TYPE,
                android.provider.DocumentsContract.Document.COLUMN_SIZE }, null, null, null)) {
                while (c != null && c.moveToNext()) {
                    String id = c.getString(0);
                    String name = c.isNull(1) ? "file" : c.getString(1).replace("/", "_");
                    String mime = c.isNull(2) ? "" : c.getString(2);
                    if (android.provider.DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        todo.add(new String[] { id, dir[1] + name + "/" });
                    } else {
                        src.uris.add(android.provider.DocumentsContract.buildDocumentUriUsingTree(tree, id));
                        src.names.add(dir[1] + name);
                        src.sizes.add(c.isNull(3) ? -1L : c.getLong(3));
                    }
                }
            }
        }
        if (src.uris.isEmpty()) throw new IllegalArgumentException("That folder is empty");
        return src;
    }

    private static final class Session {
        ServerSocket server;
        String token;
        String host;
        int port;
        Source source;
        long size;          // -1 when unknown (zip)
        long expiresAt;
        long ttlMs;
        final AtomicInteger downloads = new AtomicInteger();
        final AtomicInteger active = new AtomicInteger();
        ExecutorService pool;
        ScheduledFuture<?> expiry;
        final List<Socket> clients = new ArrayList<>();
        volatile boolean stopped;
    }

    static JSObject start(Context context, Source source, long ttlMs) throws Exception {
        stop("replaced");
        if (source.uris.isEmpty()) throw new IllegalArgumentException("Pick a file to share");
        String host = lanAddress();
        if (host.isEmpty()) throw new IllegalStateException("Connect to Wi-Fi first. Guest drop works over your local Wi-Fi or hotspot.");
        Session s = new Session();
        s.source = source;
        s.token = GuestDropRules.newToken();
        s.host = host;
        s.ttlMs = ttlMs > 0 ? ttlMs : DEFAULT_TTL_MS;
        s.expiresAt = System.currentTimeMillis() + s.ttlMs;
        s.size = source.zip ? -1 : source.sizes.get(0);
        ServerSocket server = new ServerSocket();
        server.setReuseAddress(true);
        server.bind(new InetSocketAddress(0), 16);
        s.server = server;
        s.port = server.getLocalPort();
        s.pool = Executors.newFixedThreadPool(4, r -> {
            Thread t = new Thread(r, "nexus-drop-client");
            t.setDaemon(true);
            return t;
        });
        synchronized (LOCK) { current = s; }
        Thread accept = new Thread(() -> acceptLoop(context.getApplicationContext(), s), "nexus-drop-accept");
        accept.setDaemon(true);
        accept.start();
        s.expiry = TIMER.schedule(() -> { if (isCurrent(s)) stop("expired"); }, s.ttlMs, TimeUnit.MILLISECONDS);
        JSObject state = state(s, null);
        notifyState(state);
        return state;
    }

    private static boolean isCurrent(Session s) {
        synchronized (LOCK) { return current == s; }
    }

    static void stop(String reason) {
        Session s;
        synchronized (LOCK) {
            s = current;
            current = null;
        }
        if (s == null) return;
        s.stopped = true;
        if (s.expiry != null) s.expiry.cancel(false);
        try { s.server.close(); } catch (Exception ignored) {}
        synchronized (s.clients) {
            for (Socket c : s.clients) try { c.close(); } catch (Exception ignored) {}
            s.clients.clear();
        }
        if (s.pool != null) s.pool.shutdownNow();
        notifyState(state(s, reason == null ? "stopped" : reason));
    }

    static JSObject status() {
        Session s;
        synchronized (LOCK) { s = current; }
        if (s == null) {
            JSObject o = new JSObject();
            o.put("active", false);
            return o;
        }
        return state(s, null);
    }

    private static JSObject state(Session s, String stoppedReason) {
        JSObject o = new JSObject();
        boolean live = stoppedReason == null && !s.stopped;
        o.put("active", live);
        if (!live) o.put("reason", stoppedReason);
        o.put("url", "http://" + s.host + ":" + s.port + "/" + s.token);
        o.put("name", s.source.name);
        o.put("size", s.size);
        o.put("zip", s.source.zip);
        o.put("expiresAt", s.expiresAt);
        o.put("downloads", s.downloads.get());
        o.put("downloading", s.active.get());
        return o;
    }

    private static void notifyState(JSObject state) {
        Listener l = listener;
        if (l == null) return;
        try {
            JSObject ev = new JSObject();
            ev.put("type", "drop");
            for (java.util.Iterator<String> it = state.keys(); it.hasNext();) {
                String k = it.next();
                ev.put(k, state.get(k));
            }
            l.onDrop(ev);
        } catch (Exception ignored) {}
    }

    /** The IPv4 address other phones on this Wi-Fi can reach: prefer Wi-Fi/hotspot interfaces over mobile data. */
    static String lanAddress() {
        String best = "";
        int bestScore = -1;
        try {
            Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
            while (ifs != null && ifs.hasMoreElements()) {
                NetworkInterface ni = ifs.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                String n = ni.getName() == null ? "" : ni.getName().toLowerCase(Locale.US);
                if (n.startsWith("rmnet") || n.startsWith("ccmni") || n.startsWith("pdp") || n.startsWith("tun")) continue;
                for (var addr : ni.getInterfaceAddresses()) {
                    if (!(addr.getAddress() instanceof Inet4Address ip) || ip.isLoopbackAddress()) continue;
                    if (!ip.isSiteLocalAddress()) continue;
                    int score = n.startsWith("wlan") || n.startsWith("ap") || n.startsWith("swlan") ? 3 : n.startsWith("eth") ? 2 : 1;
                    if (score > bestScore) { bestScore = score; best = ip.getHostAddress(); }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "drop ip " + e.getMessage());
        }
        return best;
    }

    private static void acceptLoop(Context context, Session s) {
        while (!s.stopped) {
            Socket client;
            try {
                client = s.server.accept();
            } catch (IOException e) {
                break; // closed
            }
            if (GuestDropRules.expired(System.currentTimeMillis(), s.expiresAt)) {
                try { client.close(); } catch (Exception ignored) {}
                stop("expired");
                break;
            }
            if (!GuestDropRules.isLan(client.getInetAddress())) {
                try { client.close(); } catch (Exception ignored) {}
                continue;
            }
            synchronized (s.clients) { s.clients.add(client); }
            try {
                s.pool.execute(() -> {
                    try { handle(context, s, client); } catch (Exception ignored) {
                    } finally {
                        synchronized (s.clients) { s.clients.remove(client); }
                        try { client.close(); } catch (Exception ignored) {}
                    }
                });
            } catch (Exception e) {
                try { client.close(); } catch (Exception ignored) {}
            }
        }
    }

    private static void handle(Context context, Session s, Socket client) throws IOException {
        client.setSoTimeout(30_000);
        InputStream in = new BufferedInputStream(client.getInputStream(), 8192);
        OutputStream out = new BufferedOutputStream(client.getOutputStream(), BUFFER);
        String requestLine = readLine(in);
        if (requestLine == null) return;
        Map<String, String> headers = new HashMap<>();
        for (int i = 0; i < 100; i++) {
            String line = readLine(in);
            if (line == null || line.isEmpty()) break;
            int colon = line.indexOf(':');
            if (colon > 0) headers.put(line.substring(0, colon).trim().toLowerCase(Locale.US), line.substring(colon + 1).trim());
        }
        String[] parts = requestLine.split(" ");
        if (parts.length < 2) { reply(out, 400, "Bad Request", "text/plain", "Bad request"); return; }
        String method = parts[0].toUpperCase(Locale.US);
        String path = parts[1];
        int q = path.indexOf('?');
        if (q >= 0) path = path.substring(0, q);
        try { path = URLDecoder.decode(path, "UTF-8"); } catch (Exception ignored) {}
        if (!"GET".equals(method) && !"HEAD".equals(method)) { reply(out, 405, "Method Not Allowed", "text/plain", "Only GET"); return; }
        if (s.stopped || GuestDropRules.expired(System.currentTimeMillis(), s.expiresAt)) { reply(out, 410, "Gone", "text/html; charset=utf-8", gonePage()); return; }

        String[] segs = path.split("/");
        // "", token, [download]
        if (segs.length < 2 || !GuestDropRules.tokenMatches(s.token, segs[1])) { reply(out, 404, "Not Found", "text/html; charset=utf-8", gonePage()); return; }
        boolean download = segs.length >= 3 && "download".equals(segs[2]);
        if (segs.length >= 3 && !download) { reply(out, 404, "Not Found", "text/html; charset=utf-8", gonePage()); return; }
        if (!download) {
            reply(out, 200, "OK", "text/html; charset=utf-8", landingPage(s));
            return;
        }
        serveFile(context, s, out, method, headers.get("range"));
    }

    private static void serveFile(Context context, Session s, OutputStream out, String method, String rangeHeader) throws IOException {
        Source src = s.source;
        if (src.zip) {
            StringBuilder h = new StringBuilder();
            h.append("HTTP/1.1 200 OK\r\n");
            h.append("Content-Type: application/zip\r\n");
            h.append("Content-Disposition: ").append(disposition(src.name)).append("\r\n");
            h.append("Cache-Control: no-store\r\nConnection: close\r\n\r\n");
            out.write(h.toString().getBytes(StandardCharsets.UTF_8));
            if ("HEAD".equals(method)) { out.flush(); return; }
            s.active.incrementAndGet();
            notifyState(state(s, null));
            boolean ok = false;
            long[] zippedBytes = { 0 };
            try {
                ZipOutputStream zip = new ZipOutputStream(out);
                byte[] buf = new byte[BUFFER];
                java.util.Set<String> used = new java.util.HashSet<>();
                for (int i = 0; i < src.uris.size(); i++) {
                    String name = unique(used, GuestDropRules.cleanPath(src.names.get(i)));
                    zip.putNextEntry(new ZipEntry(name));
                    try (InputStream in = context.getContentResolver().openInputStream(src.uris.get(i))) {
                        if (in != null) {
                            int n;
                            while ((n = in.read(buf)) > 0) {
                                if (s.stopped) throw new IOException("stopped");
                                zip.write(buf, 0, n);
                                zippedBytes[0] += n;
                            }
                        }
                    } catch (java.io.FileNotFoundException | SecurityException gone) {
                        // A file removed or locked since the folder was picked: leave its entry empty, keep the rest.
                        Log.w(TAG, "drop skip " + name);
                    }
                    zip.closeEntry();
                }
                zip.finish();
                zip.flush();
                ok = true;
            } finally {
                s.active.decrementAndGet();
                metered(zippedBytes[0]);
                if (ok) s.downloads.incrementAndGet();
                notifyState(state(s, null));
            }
            return;
        }

        long size = src.sizes.get(0);
        if (size < 0) size = probeSize(context, src.uris.get(0));
        GuestDropRules.Range range = GuestDropRules.parseRange(rangeHeader, size);
        if (range == null) {
            String body = "Range not satisfiable";
            String h = "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */" + size + "\r\nContent-Length: " + body.length()
                + "\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n" + body;
            out.write(h.getBytes(StandardCharsets.UTF_8));
            out.flush();
            return;
        }
        StringBuilder h = new StringBuilder();
        h.append(range.partial ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n");
        h.append("Content-Type: ").append(src.mime == null || src.mime.isEmpty() ? "application/octet-stream" : src.mime).append("\r\n");
        h.append("Content-Length: ").append(range.length()).append("\r\n");
        h.append("Accept-Ranges: bytes\r\n");
        if (range.partial) h.append("Content-Range: bytes ").append(range.start).append('-').append(range.end).append('/').append(size).append("\r\n");
        h.append("Content-Disposition: ").append(disposition(src.name)).append("\r\n");
        h.append("Cache-Control: no-store\r\nConnection: close\r\n\r\n");
        out.write(h.toString().getBytes(StandardCharsets.UTF_8));
        if ("HEAD".equals(method)) { out.flush(); return; }
        s.active.incrementAndGet();
        notifyState(state(s, null));
        long sent = 0;
        try (InputStream in = open(context, src.uris.get(0), range.start)) {
            byte[] buf = new byte[BUFFER];
            long left = range.length();
            while (left > 0) {
                if (s.stopped) throw new IOException("stopped");
                int n = in.read(buf, 0, (int) Math.min(buf.length, left));
                if (n < 0) break;
                out.write(buf, 0, n);
                left -= n;
                sent += n;
            }
            out.flush();
        } finally {
            s.active.decrementAndGet();
            metered(sent);
            if (sent == range.length() && range.end == size - 1) s.downloads.incrementAndGet();
            notifyState(state(s, null));
        }
    }

    private static InputStream open(Context context, Uri uri, long offset) throws IOException {
        if ("file".equals(uri.getScheme())) {
            java.io.RandomAccessFile raf = new java.io.RandomAccessFile(new File(uri.getPath()), "r");
            raf.seek(offset);
            return new java.io.FileInputStream(raf.getFD()) {
                @Override public void close() throws IOException { try { super.close(); } finally { raf.close(); } }
            };
        }
        InputStream in = context.getContentResolver().openInputStream(uri);
        if (in == null) throw new IOException("Can't open file");
        long skipped = 0;
        while (skipped < offset) {
            long n = in.skip(offset - skipped);
            if (n <= 0) {
                if (in.read() < 0) break;
                n = 1;
            }
            skipped += n;
        }
        return in;
    }

    private static long probeSize(Context context, Uri uri) {
        if ("file".equals(uri.getScheme())) return new File(uri.getPath()).length();
        try (android.database.Cursor c = context.getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int z = c.getColumnIndex(android.provider.OpenableColumns.SIZE);
                if (z >= 0 && !c.isNull(z)) return c.getLong(z);
            }
        } catch (Exception ignored) {}
        try (android.os.ParcelFileDescriptor pfd = context.getContentResolver().openFileDescriptor(uri, "r")) {
            if (pfd != null && pfd.getStatSize() >= 0) return pfd.getStatSize();
        } catch (Exception ignored) {}
        return 0;
    }

    private static String unique(java.util.Set<String> used, String name) {
        String candidate = name;
        int i = 1;
        while (!used.add(candidate)) {
            int dot = name.lastIndexOf('.');
            candidate = dot > 0 ? name.substring(0, dot) + " (" + i + ")" + name.substring(dot) : name + " (" + i + ")";
            i++;
        }
        return candidate;
    }

    private static String disposition(String name) {
        String clean = GuestDropRules.cleanName(name);
        String ascii = clean.replaceAll("[^\\x20-\\x7E]", "_");
        String encoded;
        try { encoded = java.net.URLEncoder.encode(clean, "UTF-8").replace("+", "%20"); } catch (Exception e) { encoded = ascii; }
        return "attachment; filename=\"" + ascii + "\"; filename*=UTF-8''" + encoded;
    }

    private static String readLine(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder(80);
        while (sb.length() < 8192) {
            int b = in.read();
            if (b < 0) return sb.length() == 0 ? null : sb.toString();
            if (b == '\n') break;
            if (b != '\r') sb.append((char) b);
        }
        return sb.toString();
    }

    private static void reply(OutputStream out, int code, String reason, String type, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        String h = "HTTP/1.1 " + code + " " + reason + "\r\nContent-Type: " + type + "\r\nContent-Length: " + bytes.length
            + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
        out.write(h.getBytes(StandardCharsets.UTF_8));
        out.write(bytes);
        out.flush();
    }

    private static String page(String title, String body) {
        return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            + "<title>" + title + "</title><style>"
            + "html,body{margin:0;background:#fff;color:#0D0D0D;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}"
            + "main{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 24px;box-sizing:border-box;text-align:center}"
            + ".icon{width:72px;height:72px;border-radius:50%;background:#F4F4F5;display:flex;align-items:center;justify-content:center;margin-bottom:24px}"
            + "h1{font-size:20px;font-weight:600;margin:0 0 6px;word-break:break-word;max-width:420px}"
            + ".size{color:#737373;font-size:15px;margin:0 0 28px}"
            + "a.btn{display:inline-block;background:#0D0D0D;color:#fff;text-decoration:none;font-weight:600;font-size:16px;padding:14px 36px;border-radius:999px}"
            + ".foot{margin-top:40px;color:#A3A3A3;font-size:13px}.foot b{color:#525252;font-weight:600}"
            + "</style></head><body><main>" + body
            + "<p class=\"foot\">Sent with <b>NexusGo</b> · get the app</p></main></body></html>";
    }

    private static final String FILE_ICON = "<div class=\"icon\"><svg width=\"30\" height=\"30\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"#0D0D0D\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z\"/><path d=\"M14 3v5h5\"/></svg></div>";

    private static String landingPage(Session s) {
        String size = s.size >= 0 ? GuestDropRules.humanSize(s.size) : (s.source.uris.size() + (s.source.uris.size() == 1 ? " file" : " files") + " · zipped");
        String body = FILE_ICON + "<h1>" + GuestDropRules.htmlEscape(s.source.name) + "</h1><p class=\"size\">" + size + "</p>"
            + "<a class=\"btn\" href=\"/" + s.token + "/download\">Download</a>";
        return page("Download · NexusGo", body);
    }

    private static String gonePage() {
        String body = FILE_ICON + "<h1>This link has ended</h1><p class=\"size\">Ask the sender to share it again. Make sure you are on the same Wi-Fi.</p>";
        return page("Link ended · NexusGo", body);
    }
}
