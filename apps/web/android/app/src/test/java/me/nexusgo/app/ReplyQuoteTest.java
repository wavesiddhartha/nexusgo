package me.nexusgo.app;

import static org.junit.Assert.*;

import org.json.JSONObject;
import org.junit.Test;

/** A reply carries only the quoted id, a short snippet and who wrote it; anything else is dropped. */
public class ReplyQuoteTest {
    @Test public void keepsIdSnippetAndAuthor() throws Exception {
        JSONObject q = NexusEngine.cleanReply(new JSONObject().put("id", "b108b56c92c6").put("text", "mid-300mb.bin").put("from", "939a97b21c74a4e5").put("extra", "x"));
        assertEquals("b108b56c92c6", q.getString("id"));
        assertEquals("mid-300mb.bin", q.getString("text"));
        assertEquals("939a97b21c74a4e5", q.getString("from"));
        assertFalse("unknown keys never travel", q.has("extra"));
    }

    @Test public void longSnippetIsCut() throws Exception {
        StringBuilder long_ = new StringBuilder();
        for (int i = 0; i < 400; i++) long_.append('a');
        assertEquals(160, NexusEngine.cleanReply(new JSONObject().put("id", "m1").put("text", long_)).getString("text").length());
    }

    @Test public void badIdDropsTheQuote() throws Exception {
        assertNull(NexusEngine.cleanReply(new JSONObject().put("id", "../x\"]").put("text", "hi")));
        assertNull(NexusEngine.cleanReply(new JSONObject().put("text", "no id")));
        assertNull(NexusEngine.cleanReply(null));
    }
}
