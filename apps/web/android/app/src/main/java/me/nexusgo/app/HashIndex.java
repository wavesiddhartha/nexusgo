package me.nexusgo.app;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Smart sync: SHA-256 of files NexusGo already has (received, sent, saved with NexusGo), so a second send of the
 * same bytes is answered with "have" instead of streaming them again. Not the whole gallery: only files we touched.
 * Entries are keyed by the copy's uri; lookups go by (sha, size). Most recent first, capped.
 */
final class HashIndex {
    static final int CAP = 5000;
    /** Files up to this size are hashed before sending; bigger ones are hashed while they stream and cached. */
    static final long PREHASH_MAX = 256L << 20;

    static final class Entry {
        String uri, sha, name;
        long size, modified, at;
    }

    private final LinkedHashMap<String, Entry> byUri = new LinkedHashMap<>(64, 0.75f, true);
    private final File file;
    private boolean dirty;

    HashIndex(File file) { this.file = file; }

    static boolean validSha(String sha) { return sha != null && sha.matches("[0-9a-f]{64}"); }

    static String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        return sb.toString();
    }

    /** Hashes a stream in 256 KB chunks; `stop` lets a cancel end it early (returns null). */
    static String sha256(InputStream in, java.util.function.BooleanSupplier stop) throws Exception {
        MessageDigest d = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[256 * 1024];
        int n;
        while ((n = in.read(buf)) >= 0) {
            if (stop != null && stop.getAsBoolean()) return null;
            d.update(buf, 0, n);
        }
        return hex(d.digest());
    }

    synchronized void put(String uri, String sha, long size, long modified, String name, long now) {
        if (uri == null || uri.isEmpty() || !validSha(sha) || size < 0) return;
        Entry e = new Entry();
        e.uri = uri; e.sha = sha; e.size = size; e.modified = modified; e.name = name == null ? "" : name; e.at = now;
        byUri.remove(uri);
        byUri.put(uri, e);
        while (byUri.size() > CAP) { Iterator<String> it = byUri.keySet().iterator(); it.next(); it.remove(); }
        dirty = true;
    }

    /** The cached hash for this exact copy, if its size and modified time still match. */
    synchronized String cached(String uri, long size, long modified) {
        Entry e = byUri.get(uri);
        if (e == null) return null;
        if (e.size != size || (modified > 0 && e.modified > 0 && e.modified != modified)) { byUri.remove(uri); dirty = true; return null; }
        return e.sha;
    }

    /** Every copy with these bytes, newest first; the caller checks each still exists. */
    synchronized List<Entry> find(String sha, long size) {
        List<Entry> out = new ArrayList<>();
        if (!validSha(sha)) return out;
        for (Entry e : byUri.values()) if (e.sha.equals(sha) && e.size == size) out.add(0, e);
        return out;
    }

    synchronized boolean has(String uri) { return byUri.containsKey(uri); }

    synchronized void remove(String uri) { if (byUri.remove(uri) != null) dirty = true; }

    synchronized void clear() { byUri.clear(); dirty = true; }

    synchronized int size() { return byUri.size(); }

    synchronized void load() {
        byUri.clear();
        try {
            if (file == null || !file.exists()) return;
            JSONArray arr = new JSONArray(new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                Entry e = new Entry();
                e.uri = o.optString("u"); e.sha = o.optString("h"); e.size = o.optLong("s", -1); e.modified = o.optLong("m"); e.name = o.optString("n"); e.at = o.optLong("t");
                if (!e.uri.isEmpty() && validSha(e.sha) && e.size >= 0) byUri.put(e.uri, e);
            }
        } catch (Exception ignored) {
            byUri.clear(); // a damaged index is only a cache; start again
        }
        dirty = false;
    }

    synchronized void saveIfDirty() {
        if (!dirty || file == null) return;
        try {
            JSONArray arr = new JSONArray();
            for (Entry e : byUri.values()) {
                arr.put(new JSONObject().put("u", e.uri).put("h", e.sha).put("s", e.size).put("m", e.modified).put("n", e.name).put("t", e.at));
            }
            File tmp = new File(file.getPath() + ".tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(arr.toString().getBytes(StandardCharsets.UTF_8)); out.getFD().sync(); }
            if (!tmp.renameTo(file)) { file.delete(); tmp.renameTo(file); }
            dirty = false;
        } catch (Exception ignored) {}
    }

    Map<String, Entry> snapshot() { synchronized (this) { return new LinkedHashMap<>(byUri); } }
}
