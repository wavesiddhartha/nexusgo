package me.nexusgo.app;

import static org.junit.Assert.*;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/**
 * Two phones on loopback. Each side keeps its own history and applies frames with the same
 * HistoryOps code the engine runs; frames travel as newline-delimited JSON over a real TCP
 * socket, like the engine's link (minus pairing and encryption, which other code covers).
 */
public class LoopbackProtocolTest {
    static final class Phone {
        final String id;
        final List<JSONObject> history = Collections.synchronizedList(new ArrayList<>());
        final BlockingQueue<JSONObject> events = new LinkedBlockingQueue<>();
        final List<String> removedFiles = Collections.synchronizedList(new ArrayList<>());
        PrintWriter out;
        Phone(String id) { this.id = id; }

        void send(JSONObject frame) { out.println(frame.toString()); out.flush(); }

        void listen(Socket socket, String peerId) {
            Thread t = new Thread(() -> {
                try (BufferedReader in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = in.readLine()) != null) {
                        HistoryOps.Inbound r;
                        synchronized (history) { r = HistoryOps.inbound(history, peerId, new JSONObject(line)); }
                        if (r != null) {
                            if (r.file != null) removedFiles.add(r.file);
                            events.add(r.event);
                        } else {
                            events.add(new JSONObject().put("type", "ignored"));
                        }
                    }
                } catch (Exception ignored) {}
            });
            t.setDaemon(true);
            t.start();
        }

        JSONObject next() throws Exception {
            JSONObject ev = events.poll(3, TimeUnit.SECONDS);
            assertNotNull(id + " got nothing", ev);
            return ev;
        }

        // Local actions, same order as NexusEngine.react / deleteMessage.
        void react(String msgId, String emoji) throws Exception {
            send(HistoryOps.reactFrame(msgId, emoji, id));
            synchronized (history) { HistoryOps.applyReaction(history, msgId, emoji, true); }
        }
        void edit(String msgId, String text, long at) throws Exception {
            synchronized (history) { assertNotNull(HistoryOps.applyEdit(history, msgId, text, null, true, at)); }
            send(HistoryOps.editFrame(msgId, text, id, at));
        }
        void deleteForEveryone(String msgId) throws Exception {
            synchronized (history) { assertNotNull(HistoryOps.tombstone(history, msgId, null, false)); }
            send(HistoryOps.deleteFrame(msgId, id));
        }
    }

    Phone a, b;
    ServerSocket server;
    Socket sa, sb;

    @Before public void link() throws Exception {
        a = new Phone("A");
        b = new Phone("B");
        server = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
        sa = new Socket(InetAddress.getLoopbackAddress(), server.getLocalPort());
        sb = server.accept();
        a.out = new PrintWriter(sa.getOutputStream(), true, StandardCharsets.UTF_8);
        b.out = new PrintWriter(sb.getOutputStream(), true, StandardCharsets.UTF_8);
        a.listen(sa, "B");
        b.listen(sb, "A");
        // A sent a text, a voice note and a photo; B has its received copies.
        String[][] sent = { { "m-text", "chat", "" }, { "m-voice", "file", "" }, { "m-photo", "file", "content://media/external/downloads/9" } };
        for (String[] s : sent) {
            JSONObject mine = new JSONObject().put("type", s[1]).put("id", s[0]).put("peerId", "B").put("mine", true).put("ts", 1);
            JSONObject theirs = new JSONObject().put("type", s[1]).put("id", s[0]).put("peerId", "A").put("mine", false).put("ts", 1);
            if (!s[2].isEmpty()) theirs.put("uri", s[2]);
            a.history.add(mine);
            b.history.add(theirs);
        }
    }

    @After public void close() throws Exception { sa.close(); sb.close(); server.close(); }

    private static JSONArray reactions(Phone p, String id) {
        JSONArray r = HistoryOps.find(p.history, id).optJSONArray("reactions");
        return r == null ? new JSONArray() : r;
    }

    @Test public void reactionsSyncBothWaysOnEveryType() throws Exception {
        for (String id : new String[] { "m-text", "m-voice", "m-photo" }) {
            a.react(id, "❤️");
            JSONObject ev = b.next();
            assertEquals("react", ev.getString("type"));
            assertEquals(id, ev.getString("id"));
            assertEquals("❤️", reactions(b, id).getJSONObject(0).getString("emoji"));
            assertFalse("on B it is A's reaction", reactions(b, id).getJSONObject(0).getBoolean("mine"));

            b.react(id, "😂");
            a.next();
            JSONArray onA = reactions(a, id);
            assertEquals(2, onA.length());
        }
    }

    @Test public void removingAReactionSyncs() throws Exception {
        a.react("m-text", "👍");
        b.next();
        a.react("m-text", "");
        b.next();
        assertEquals(0, reactions(b, "m-text").length());
    }

    @Test public void rapidTogglesConvergeToLastChoice() throws Exception {
        String[] picks = { "❤️", "", "😂", "👍", "", "🔥", "😮" };
        for (int round = 0; round < 10; round++) for (String e : picks) a.react("m-text", e);
        for (int i = 0; i < 10 * picks.length; i++) b.next();
        JSONArray onB = reactions(b, "m-text");
        assertEquals(1, onB.length());
        assertEquals("😮", onB.getJSONObject(0).getString("emoji"));
        assertEquals(onB.toString().replace("false", "X"), reactions(a, "m-text").toString().replace("true", "X"));
    }

    @Test public void deleteForEveryonePropagatesAndRemovesTheFile() throws Exception {
        a.react("m-photo", "❤️");
        b.next();
        a.deleteForEveryone("m-photo");
        JSONObject ev = b.next();
        assertEquals("delete", ev.getString("type"));
        assertTrue(ev.getBoolean("everyone"));
        assertTrue(HistoryOps.find(b.history, "m-photo").getBoolean("deleted"));
        assertTrue(HistoryOps.find(a.history, "m-photo").getBoolean("deleted"));
        assertFalse(HistoryOps.find(b.history, "m-photo").has("reactions"));
        assertEquals(List.of("content://media/external/downloads/9"), b.removedFiles);
        assertEquals("both keep the placeholder in place", 3, b.history.size());
    }

    @Test public void peerCannotDeleteMyMessage() throws Exception {
        b.send(HistoryOps.deleteFrame("m-text", "B"));
        assertEquals("ignored", a.next().getString("type"));
        assertFalse(HistoryOps.find(a.history, "m-text").optBoolean("deleted"));
    }

    @Test public void reactionAfterDeleteIsIgnored() throws Exception {
        a.deleteForEveryone("m-voice");
        b.next();
        a.send(HistoryOps.reactFrame("m-voice", "❤️", "A"));
        assertEquals("ignored", b.next().getString("type"));
    }

    @Test public void editSyncsInPlaceAndMarksBothSides() throws Exception {
        HistoryOps.find(a.history, "m-text").put("text", "see you at 5");
        HistoryOps.find(b.history, "m-text").put("text", "see you at 5");
        a.edit("m-text", "see you at 6", 2000);
        JSONObject ev = b.next();
        assertEquals("edit", ev.getString("type"));
        assertEquals("see you at 6", ev.getString("text"));
        assertFalse(ev.getBoolean("mine"));
        for (Phone p : new Phone[] { a, b }) {
            JSONObject m = HistoryOps.find(p.history, "m-text");
            assertEquals("see you at 6", m.getString("text"));
            assertTrue(m.getBoolean("edited"));
            assertEquals(2000L, m.getLong("editedAt"));
        }
        assertEquals("edited in place, not added", 3, b.history.size());
    }

    @Test public void peerCannotEditMyMessage() throws Exception {
        HistoryOps.find(a.history, "m-text").put("text", "original");
        b.send(HistoryOps.editFrame("m-text", "hacked", "B", 5));
        assertEquals("ignored", a.next().getString("type"));
        assertEquals("original", HistoryOps.find(a.history, "m-text").getString("text"));
    }

    @Test public void filesVoiceAndDeletedMessagesCannotBeEdited() throws Exception {
        for (String id : new String[] { "m-voice", "m-photo" }) {
            HistoryOps.find(b.history, id).put("mime", "audio/mp4").put("text", "caption");
            a.send(HistoryOps.editFrame(id, "new text", "A", 5));
            assertEquals("ignored", b.next().getString("type"));
        }
        HistoryOps.find(a.history, "m-text").put("text", "t");
        HistoryOps.find(b.history, "m-text").put("text", "t");
        a.deleteForEveryone("m-text");
        b.next();
        a.send(HistoryOps.editFrame("m-text", "late", "A", 9));
        assertEquals("ignored", b.next().getString("type"));
    }

    @Test public void olderEditNeverReplacesNewerOne() throws Exception {
        HistoryOps.find(b.history, "m-text").put("text", "v0");
        a.send(HistoryOps.editFrame("m-text", "v2", "A", 200));
        assertEquals("edit", b.next().getString("type"));
        a.send(HistoryOps.editFrame("m-text", "v1", "A", 100));
        assertEquals("ignored", b.next().getString("type"));
        assertEquals("v2", HistoryOps.find(b.history, "m-text").getString("text"));
    }
}
