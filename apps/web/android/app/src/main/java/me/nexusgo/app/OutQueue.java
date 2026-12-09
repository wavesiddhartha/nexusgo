package me.nexusgo.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Files this phone is still sending, kept across app restarts so a paused or interrupted
 * send picks up from the byte the other phone already has. Plain JSON, no Android types,
 * so it can be unit tested.
 */
final class OutQueue {
    static final class Entry {
        String id, peerId, uri, name, mime;
        long size, sent;
        boolean paused;

        JSONObject toJson() throws Exception {
            return new JSONObject().put("id", id).put("peerId", peerId).put("uri", uri).put("name", name)
                .put("mime", mime).put("size", size).put("sent", sent).put("paused", paused);
        }

        static Entry fromJson(JSONObject o) {
            Entry e = new Entry();
            e.id = o.optString("id");
            e.peerId = o.optString("peerId");
            e.uri = o.optString("uri");
            e.name = o.optString("name", "file");
            e.mime = o.optString("mime", "application/octet-stream");
            e.size = o.optLong("size", -1);
            e.sent = Math.max(0, o.optLong("sent", 0));
            e.paused = o.optBoolean("paused", false);
            return e;
        }
    }

    private final Map<String, Entry> items = new LinkedHashMap<>();

    synchronized void put(Entry e) { if (e.id != null && !e.id.isEmpty()) items.put(e.id, e); }
    synchronized Entry get(String id) { return items.get(id); }
    synchronized boolean remove(String id) { return items.remove(id) != null; }
    synchronized List<Entry> all() { return new ArrayList<>(items.values()); }

    synchronized boolean setPaused(String id, boolean paused, long sent) {
        Entry e = items.get(id);
        if (e == null) return false;
        e.paused = paused;
        if (sent >= 0) e.sent = Math.min(sent, e.size < 0 ? sent : e.size);
        return true;
    }

    synchronized String toJson() {
        JSONArray arr = new JSONArray();
        for (Entry e : items.values()) {
            try { arr.put(e.toJson()); } catch (Exception ignored) {}
        }
        return arr.toString();
    }

    static OutQueue fromJson(String raw) {
        OutQueue q = new OutQueue();
        if (raw == null || raw.isEmpty()) return q;
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                Entry e = Entry.fromJson(o);
                if (!e.id.isEmpty() && !e.peerId.isEmpty() && !e.uri.isEmpty()) q.put(e);
            }
        } catch (Exception ignored) {}
        return q;
    }

    /** Where to restart: the receiver's count, unless it is out of range for this file. */
    static long resumeFrom(long have, long size) {
        if (have < 0 || (size >= 0 && have > size)) return 0;
        return have;
    }
}
