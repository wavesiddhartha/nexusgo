package me.nexusgo.app;

import static org.junit.Assert.*;

import org.junit.Test;

public class TracePolicyTest {
    @Test public void modesAreChecked() {
        assertTrue(TracePolicy.valid("off"));
        assertTrue(TracePolicy.valid("1h"));
        assertTrue(TracePolicy.valid("24h"));
        assertTrue(TracePolicy.valid("close"));
        assertFalse(TracePolicy.valid("5m"));
        assertFalse(TracePolicy.valid(null));
    }

    @Test public void cutoffFollowsTheWindow() {
        long now = 100 * TracePolicy.HOUR;
        assertEquals(now - TracePolicy.HOUR, TracePolicy.cutoff("1h", now, 0));
        assertEquals(now - TracePolicy.DAY, TracePolicy.cutoff("24h", now, 0));
        assertEquals(0, TracePolicy.cutoff("off", now, 0));
        assertEquals(0, TracePolicy.cutoff("close", now, 0));
    }

    @Test public void debugWindowOverridesTimedModes() {
        long now = 1_000_000;
        assertEquals(now - 30_000, TracePolicy.cutoff("1h", now, 30_000));
        assertEquals(now - 30_000, TracePolicy.cutoff("24h", now, 30_000));
    }

    @Test public void stricterOfTwoPhonesWins() {
        assertEquals(500, TracePolicy.stricter(0, 500));
        assertEquals(500, TracePolicy.stricter(500, 200));
        assertEquals(Long.MAX_VALUE, TracePolicy.stricter(500, Long.MAX_VALUE));
        assertEquals(0, TracePolicy.stricter(0, 0));
    }

    @Test public void expiry() {
        assertTrue(TracePolicy.expired(100, 200));
        assertFalse(TracePolicy.expired(300, 200));
        assertFalse(TracePolicy.expired(100, 0));
        assertTrue(TracePolicy.expired(100, Long.MAX_VALUE));
        assertFalse(TracePolicy.expired(0, 200)); // no timestamp: keep
    }
}
