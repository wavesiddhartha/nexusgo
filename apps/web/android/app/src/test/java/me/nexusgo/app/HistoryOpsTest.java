package me.nexusgo.app;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

/** Reactions, delete for me / for everyone, clear chat and file ownership, on the engine's own rules. */
public class HistoryOpsTest {
    private List<JSONObject> h;

    private static JSONObject msg(String id, String peer, boolean mine, String type) throws Exception {
        JSONObject ev = new JSONObject();
        ev.put("type", type);
        ev.put("id", id);
        ev.put("peerId", peer);
        ev.put("mine", mine);
        ev.put("ts", 1000L);
        return ev;
    }

    @Before
    public void setUp() throws Exception {
        h = new ArrayList<>();
        JSONObject text = msg("t1", "B", false, "chat"); text.put("text", "hi"); h.add(text);
        JSONObject voice = msg("v1", "B", true, "file"); voice.put("mime", "audio/mp4"); voice.put("data", "AAAA"); voice.put("ms", 4000); h.add(voice);
        JSONObject image = msg("i1", "B", false, "file"); image.put("mime", "image/jpeg"); image.put("uri", "content://media/external/downloads/42"); image.put("thumb", "data:x"); h.add(image);
        JSONObject sent = msg("f1", "B", true, "file"); sent.put("mime", "application/pdf"); sent.put("uri", "content://com.android.providers.documents/document/7"); h.add(sent);
        JSONObject other = msg("o1", "C", false, "chat"); other.put("text", "from C"); h.add(other);
    }

    private static JSONArray reactions(JSONObject ev) { JSONArray a = ev.optJSONArray("reactions"); return a == null ? new JSONArray() : a; }

    @Test public void reactionAddsOnAnyMessageType() throws Exception {
        for (String id : new String[] { "t1", "v1", "i1", "f1" }) {
            assertTrue(HistoryOps.applyReaction(h, id, "🔥", true));
            JSONArray r = reactions(HistoryOps.find(h, id));
            assertEquals(1, r.length());
            assertEquals("🔥", r.getJSONObject(0).getString("emoji"));
            assertTrue(r.getJSONObject(0).getBoolean("mine"));
        }
    }

    @Test public void reactionReplacesOwnAndKeepsTheirs() throws Exception {
        HistoryOps.applyReaction(h, "t1", "❤️", true);
        HistoryOps.applyReaction(h, "t1", "😂", false);
        HistoryOps.applyReaction(h, "t1", "👍", true);
        JSONArray r = reactions(HistoryOps.find(h, "t1"));
        assertEquals(2, r.length());
        assertEquals("😂", r.getJSONObject(0).getString("emoji"));
        assertFalse(r.getJSONObject(0).getBoolean("mine"));
        assertEquals("👍", r.getJSONObject(1).getString("emoji"));
    }

    @Test public void emptyEmojiRemovesOnlyThatSide() throws Exception {
        HistoryOps.applyReaction(h, "t1", "❤️", true);
        HistoryOps.applyReaction(h, "t1", "❤️", false);
        HistoryOps.applyReaction(h, "t1", "", true);
        JSONArray r = reactions(HistoryOps.find(h, "t1"));
        assertEquals(1, r.length());
        assertFalse(r.getJSONObject(0).getBoolean("mine"));
    }

    @Test public void reactionOnUnknownOrDeletedIsIgnored() throws Exception {
        assertFalse(HistoryOps.applyReaction(h, "nope", "❤️", true));
        HistoryOps.tombstone(h, "v1", null, false);
        assertFalse(HistoryOps.applyReaction(h, "v1", "❤️", false));
    }

    @Test public void tombstoneStripsContentKeepsPlace() throws Exception {
        HistoryOps.applyReaction(h, "v1", "❤️", false);
        JSONObject before = HistoryOps.tombstone(h, "v1", null, false);
        assertNotNull(before);
        assertEquals("AAAA", before.getString("data"));
        JSONObject now = HistoryOps.find(h, "v1");
        assertTrue(now.getBoolean("deleted"));
        assertEquals("chat", now.getString("type"));
        assertTrue(now.getBoolean("mine"));
        assertEquals(1000L, now.getLong("ts"));
        for (String key : new String[] { "data", "mime", "ms", "reactions", "text", "uri", "thumb" }) assertFalse(key, now.has(key));
        assertEquals(5, h.size());
        assertNull("second tombstone is a no-op", HistoryOps.tombstone(h, "v1", null, false));
    }

    @Test public void inboundDeleteMayOnlyTouchSendersOwnMessage() throws Exception {
        assertNull("own message", HistoryOps.tombstone(h, "v1", "B", true));
        assertNull("other chat", HistoryOps.tombstone(h, "o1", "B", true));
        assertNotNull(HistoryOps.tombstone(h, "t1", "B", true));
    }

    @Test public void removeAndClearPeer() throws Exception {
        assertNotNull(HistoryOps.remove(h, "t1"));
        assertNull(HistoryOps.find(h, "t1"));
        assertNull(HistoryOps.remove(h, "t1"));
        List<JSONObject> gone = HistoryOps.clearPeer(h, "B");
        assertEquals(3, gone.size());
        assertEquals(1, h.size());
        assertEquals("o1", h.get(0).getString("id"));
    }

    @Test public void ownedFileIsOnlyOurReceivedCopy() throws Exception {
        assertEquals("content://media/external/downloads/42", HistoryOps.ownedFile(HistoryOps.find(h, "i1")));
        assertNull("never the sender's original", HistoryOps.ownedFile(HistoryOps.find(h, "f1")));
        assertNull("inline voice note has no file", HistoryOps.ownedFile(HistoryOps.find(h, "v1")));
        assertNull(HistoryOps.ownedFile(null));
    }

    @Test public void keptCopyOfMySentFileIsOwnedButTheOriginalNeverIs() throws Exception {
        JSONObject kept = msg("k1", "B", true, "file");
        kept.put("uri", "file:///data/user/0/me.nexusgo.app/files/sent/ab12cd/report.pdf");
        h.add(kept);
        assertEquals("file:///data/user/0/me.nexusgo.app/files/sent/ab12cd/report.pdf", HistoryOps.ownedFile(kept));
        JSONObject original = msg("k2", "B", true, "file");
        original.put("uri", "file:///storage/emulated/0/DCIM/IMG_1.jpg");
        assertNull("a path outside files/sent is the user's original", HistoryOps.ownedFile(original));
        // delete for me and clear chat hand the kept copy back for removal
        JSONObject gone = HistoryOps.remove(h, "k1");
        assertEquals("file:///data/user/0/me.nexusgo.app/files/sent/ab12cd/report.pdf", HistoryOps.ownedFile(gone));
    }

    @Test public void inboundReactFromWrongPeerIsIgnored() throws Exception {
        assertNull(HistoryOps.inbound(h, "C", HistoryOps.reactFrame("t1", "❤️", "C")));
        assertEquals(0, reactions(HistoryOps.find(h, "t1")).length());
        HistoryOps.Inbound ok = HistoryOps.inbound(h, "B", HistoryOps.reactFrame("t1", "❤️", "B"));
        assertNotNull(ok);
        assertEquals("react", ok.event.getString("type"));
        assertFalse(ok.event.getBoolean("mine"));
    }

    @Test public void inboundDeleteReturnsFileToRemove() throws Exception {
        HistoryOps.Inbound res = HistoryOps.inbound(h, "B", HistoryOps.deleteFrame("i1", "B"));
        assertNotNull(res);
        assertTrue(res.event.getBoolean("everyone"));
        assertEquals("content://media/external/downloads/42", res.file);
        assertTrue(HistoryOps.find(h, "i1").getBoolean("deleted"));
    }

    @Test public void editRulesOwnTextOnlyBlankAndLongRejected() throws Exception {
        JSONObject mineText = msg("mt", "B", true, "chat"); mineText.put("text", "old").put("name", "Me"); h.add(mineText);
        assertEquals("new", HistoryOps.applyEdit(h, "mt", "  new ", null, true, 10));
        assertTrue(HistoryOps.find(h, "mt").getBoolean("edited"));
        assertNull("same text is not an edit", HistoryOps.applyEdit(h, "mt", "new", null, true, 11));
        assertNull("blank", HistoryOps.applyEdit(h, "mt", "   ", null, true, 12));
        assertNull("too long", HistoryOps.applyEdit(h, "mt", "x".repeat(HistoryOps.MAX_EDIT + 1), null, true, 13));
        assertNull("not mine", HistoryOps.applyEdit(h, "t1", "hijack", null, true, 14));
        assertNull("voice note", HistoryOps.applyEdit(h, "v1", "text", null, true, 15));
        assertNull("peer edit of someone else's chat", HistoryOps.applyEdit(h, "t1", "x", "C", false, 16));
        assertEquals("peer edits its own message", "hello", HistoryOps.applyEdit(h, "t1", "hello", "B", false, 17));
        assertNull("stale", HistoryOps.applyEdit(h, "t1", "older", "B", false, 5));
    }
}
