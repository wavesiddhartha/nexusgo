package me.nexusgo.app;

import java.util.Iterator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Pure message-history rules shared by the engine and its unit tests: reactions, delete for
 * me / for everyone (tombstones), clearing a chat, the wire frames for react and delete, and
 * which stored file a deleted message owns. No Android types, so it runs on a plain JVM.
 * Callers hold the history lock.
 */
final class HistoryOps {
    private HistoryOps() {}

    /** Fields that carry content; a tombstone drops all of them. */
    private static final String[] CONTENT = { "text", "name", "mime", "size", "ms", "saved", "uri", "href", "data", "thumb", "reactions", "reply" };

    static JSONObject find(List<JSONObject> history, String id) {
        if (id == null || id.isEmpty()) return null;
        for (JSONObject ev : history) if (id.equals(ev.optString("id"))) return ev;
        return null;
    }

    /** One reaction per side; an empty emoji removes that side's reaction. Returns false if the message is unknown. */
    static boolean applyReaction(List<JSONObject> history, String id, String emoji, boolean mine) {
        JSONObject ev = find(history, id);
        if (ev == null || ev.optBoolean("deleted")) return false;
        try {
            JSONArray arr = ev.optJSONArray("reactions");
            JSONArray next = new JSONArray();
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject r = arr.getJSONObject(i);
                    if (r.optBoolean("mine") == mine) continue;
                    next.put(r);
                }
            }
            if (emoji != null && !emoji.isEmpty()) {
                JSONObject r = new JSONObject();
                r.put("emoji", emoji);
                r.put("mine", mine);
                next.put(r);
            }
            ev.put("reactions", next);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Longest text an edit may carry (same as a normal chat message). */
    static final int MAX_EDIT = 8000;

    /**
     * Edit the text of a plain text message. Only its original sender may edit it: for my own edit the
     * entry must be mine; for an inbound edit it must belong to peerId and not be mine. Files, voice
     * notes and deleted messages can't be edited, and an older edit never replaces a newer one.
     * Returns the new text on success, or null when nothing changed.
     */
    static String applyEdit(List<JSONObject> history, String id, String text, String peerId, boolean mine, long editedAt) {
        JSONObject ev = find(history, id);
        if (ev == null || ev.optBoolean("deleted")) return null;
        if (!"chat".equals(ev.optString("type", "chat"))) return null;
        if (!ev.has("text") || ev.has("mime")) return null;  // files and voice notes carry a mime type (chats carry the sender name too)
        if (ev.optBoolean("mine") != mine) return null;
        if (!mine && (peerId == null || !peerId.equals(ev.optString("peerId")))) return null;
        String clean = text == null ? "" : text.trim();
        if (clean.isEmpty() || clean.length() > MAX_EDIT) return null;
        if (ev.optLong("editedAt", 0) > editedAt) return null;
        if (clean.equals(ev.optString("text"))) return null;
        try {
            ev.put("text", clean);
            ev.put("edited", true);
            ev.put("editedAt", editedAt);
            return clean;
        } catch (Exception e) {
            return null;
        }
    }

    static JSONObject editFrame(String id, String text, String from, long editedAt) throws Exception {
        JSONObject msg = new JSONObject();
        msg.put("type", "edit");
        msg.put("id", id);
        msg.put("text", text);
        msg.put("from", from);
        msg.put("editedAt", editedAt);
        return msg;
    }

    /**
     * Delete for everyone: the entry stays as a "Message deleted" placeholder with its content stripped.
     * peerId / theirs restrict which entry may be replaced (an inbound delete may only touch the
     * sender's own message in that sender's chat). Returns a copy of the original, or null.
     */
    static JSONObject tombstone(List<JSONObject> history, String id, String peerId, boolean theirsOnly) {
        JSONObject ev = find(history, id);
        if (ev == null || ev.optBoolean("deleted")) return null;
        if (peerId != null && !peerId.equals(ev.optString("peerId"))) return null;
        if (theirsOnly && ev.optBoolean("mine")) return null;
        try {
            JSONObject before = new JSONObject(ev.toString());
            for (String key : CONTENT) ev.remove(key);
            ev.put("type", "chat");
            ev.put("deleted", true);
            return before;
        } catch (Exception e) {
            return null;
        }
    }

    /** Delete for me: the entry goes. Returns the removed entry, or null. */
    static JSONObject remove(List<JSONObject> history, String id) {
        if (id == null || id.isEmpty()) return null;
        Iterator<JSONObject> it = history.iterator();
        while (it.hasNext()) {
            JSONObject ev = it.next();
            if (id.equals(ev.optString("id"))) { it.remove(); return ev; }
        }
        return null;
    }

    /** Delete chat: every entry with this peer goes. Returns the removed entries. */
    static List<JSONObject> clearPeer(List<JSONObject> history, String peerId) {
        List<JSONObject> gone = new java.util.ArrayList<>();
        if (peerId == null || peerId.isEmpty()) return gone;
        Iterator<JSONObject> it = history.iterator();
        while (it.hasNext()) {
            JSONObject ev = it.next();
            if (peerId.equals(ev.optString("peerId"))) { gone.add(ev); it.remove(); }
        }
        return gone;
    }

    /**
     * The stored copy this phone made of a received file (Downloads entry or app file), which is
     * removed with the message. For a file I sent, only the kept copy in files/sent/, never the user's original.
     */
    static String ownedFile(JSONObject ev) {
        if (ev == null) return null;
        String uri = ev.optString("uri", "");
        // My own sends: only the copy this app keeps in files/sent/. Never the original on the phone.
        if (ev.optBoolean("mine")) return uri.startsWith("file://") && uri.contains("/files/sent/") ? uri : null;
        if (uri.startsWith("content://media/") || uri.startsWith("content://downloads/") || uri.startsWith("file://")) return uri;
        return null;
    }

    static JSONObject reactFrame(String id, String emoji, String from) throws Exception {
        JSONObject msg = new JSONObject();
        msg.put("type", "react");
        msg.put("id", id);
        msg.put("emoji", emoji == null ? "" : emoji);
        msg.put("from", from);
        return msg;
    }

    static JSONObject deleteFrame(String id, String from) throws Exception {
        JSONObject msg = new JSONObject();
        msg.put("type", "delete");
        msg.put("id", id);
        msg.put("from", from);
        return msg;
    }

    /** Result of an inbound react/delete frame: the UI event to emit and any file to remove. */
    static final class Inbound {
        final JSONObject event;
        final String file;
        Inbound(JSONObject event, String file) { this.event = event; this.file = file; }
    }

    /** Applies a react or delete frame from peerId. Returns null when it changes nothing (unknown, not theirs, other type). */
    static Inbound inbound(List<JSONObject> history, String peerId, JSONObject msg) throws Exception {
        String type = msg.optString("type");
        String id = msg.optString("id");
        if ("react".equals(type)) {
            String emoji = msg.optString("emoji", "");
            JSONObject target = find(history, id);
            if (target == null || !peerId.equals(target.optString("peerId"))) return null;
            if (!applyReaction(history, id, emoji, false)) return null;
            JSONObject ev = new JSONObject();
            ev.put("type", "react");
            ev.put("peerId", peerId);
            ev.put("id", id);
            ev.put("emoji", emoji);
            ev.put("mine", false);
            return new Inbound(ev, null);
        }
        if ("edit".equals(type)) {
            long at = msg.optLong("editedAt", System.currentTimeMillis());
            String text = applyEdit(history, id, msg.optString("text", ""), peerId, false, at);
            if (text == null) return null;
            JSONObject ev = new JSONObject();
            ev.put("type", "edit");
            ev.put("peerId", peerId);
            ev.put("id", id);
            ev.put("text", text);
            ev.put("editedAt", at);
            ev.put("mine", false);
            return new Inbound(ev, null);
        }
        if ("delete".equals(type)) {
            JSONObject before = tombstone(history, id, peerId, true);
            if (before == null) return null;
            JSONObject ev = new JSONObject();
            ev.put("type", "delete");
            ev.put("peerId", peerId);
            ev.put("id", id);
            ev.put("everyone", true);
            return new Inbound(ev, ownedFile(before));
        }
        return null;
    }
}
