package me.nexusgo.app;

import static org.junit.Assert.*;

import org.junit.Test;

public class OutQueueTest {
    private static OutQueue.Entry entry(String id, long size) {
        OutQueue.Entry e = new OutQueue.Entry();
        e.id = id; e.peerId = "peer1"; e.uri = "content://x/" + id; e.name = id + ".bin"; e.mime = "application/octet-stream"; e.size = size;
        return e;
    }

    @Test public void pausedSendSurvivesRestartWithOffset() {
        OutQueue q = new OutQueue();
        q.put(entry("a", 1000));
        q.put(entry("b", 50));
        assertTrue(q.setPaused("a", true, 640));
        OutQueue back = OutQueue.fromJson(q.toJson());
        assertEquals(2, back.all().size());
        OutQueue.Entry a = back.get("a");
        assertTrue(a.paused);
        assertEquals(640, a.sent);
        assertEquals("content://x/a", a.uri);
        assertFalse(back.get("b").paused);
        assertEquals("a", back.all().get(0).id); // order kept
    }

    @Test public void resumeClearsPauseAndRemoveForgets() {
        OutQueue q = new OutQueue();
        q.put(entry("a", 1000));
        q.setPaused("a", true, 10);
        q.setPaused("a", false, -1);
        assertFalse(q.get("a").paused);
        assertEquals(10, q.get("a").sent);
        assertTrue(q.remove("a"));
        assertFalse(q.setPaused("a", true, 1));
        assertEquals("[]", q.toJson());
    }

    @Test public void sentNeverExceedsSize() {
        OutQueue q = new OutQueue();
        q.put(entry("a", 100));
        q.setPaused("a", true, 500);
        assertEquals(100, q.get("a").sent);
    }

    @Test public void badStoredDataIsIgnored() {
        assertTrue(OutQueue.fromJson("not json").all().isEmpty());
        assertTrue(OutQueue.fromJson(null).all().isEmpty());
        assertTrue(OutQueue.fromJson("[{\"id\":\"x\"}]").all().isEmpty()); // no peer or uri
    }

    @Test public void resumeOffsetIsBounded() {
        assertEquals(0, OutQueue.resumeFrom(-1, 100));
        assertEquals(0, OutQueue.resumeFrom(101, 100));
        assertEquals(100, OutQueue.resumeFrom(100, 100));
        assertEquals(42, OutQueue.resumeFrom(42, 100));
    }
}
