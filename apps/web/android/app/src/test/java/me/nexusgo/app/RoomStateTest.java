package me.nexusgo.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;

import org.junit.Test;

public class RoomStateTest {
    @Test public void namesAreCleanedAndCapped() {
        assertEquals("Movie night", RoomState.cleanRoomName("  Movie\n  night "));
        assertEquals(32, RoomState.cleanRoomName("x".repeat(80)).length());
        assertEquals("", RoomState.cleanRoomName(null));
    }

    @Test public void roomIds() {
        assertTrue(RoomState.validRoomId("a1b2c3d4e5f6"));
        assertFalse(RoomState.validRoomId("../etc"));
        assertFalse(RoomState.validRoomId(""));
    }

    @Test public void membersJoinLeaveAndCountIncludesHost() {
        RoomState s = new RoomState();
        assertFalse(s.addMember("aaaaaaaa", "p1", "One")); // not hosting
        s.host("aaaaaaaa", "Trip");
        assertEquals(1, s.count());
        assertTrue(s.addMember("aaaaaaaa", "p1", "One"));
        assertTrue(s.addMember("aaaaaaaa", "p1", "One again")); // re-join is fine
        assertFalse(s.addMember("bbbbbbbb", "p2", "Two")); // wrong room
        assertTrue(s.addMember("aaaaaaaa", "p2", "Two"));
        assertEquals(3, s.count());
        assertTrue(s.removeMember("p1"));
        assertFalse(s.removeMember("p1"));
        assertEquals(2, s.count());
    }

    @Test public void roomIsCapped() {
        RoomState s = new RoomState();
        s.host("aaaaaaaa", "Big");
        int added = 0;
        for (int i = 0; i < 50; i++) if (s.addMember("aaaaaaaa", "p" + i, "")) added++;
        assertEquals(RoomState.MAX_MEMBERS - 1, added);
        assertEquals(RoomState.MAX_MEMBERS, s.count());
    }

    @Test public void relayGoesToEveryoneButTheSenderOnce() {
        RoomState s = new RoomState();
        s.host("aaaaaaaa", "R");
        s.addMember("aaaaaaaa", "p1", "");
        s.addMember("aaaaaaaa", "p2", "");
        s.addMember("aaaaaaaa", "p3", "");
        assertEquals(Arrays.asList("p1", "p3"), s.relayTargets("p2"));
        assertTrue(s.firstSeen("m1"));
        assertFalse(s.firstSeen("m1"));
        assertFalse(s.firstSeen(""));
    }

    @Test public void nearbyRoomsExpireWhenTheHostGoesQuiet() {
        RoomState s = new RoomState();
        s.heard("aaaaaaaa", "Room", "h1", "Host", 3, 1000);
        s.heard("zz", "Bad id", "h2", "Host", 3, 1000);
        assertEquals(1, s.nearby.size());
        assertFalse(s.expire(1000 + RoomState.NEARBY_TTL_MS));
        assertTrue(s.expire(1001 + RoomState.NEARBY_TTL_MS));
        assertTrue(s.nearby.isEmpty());
    }

    @Test public void endingClearsEverything() {
        RoomState s = new RoomState();
        s.host("aaaaaaaa", "R");
        s.addMember("aaaaaaaa", "p1", "");
        s.endHosting();
        assertFalse(s.hosting());
        assertEquals(0, s.count());
        s.join("bbbbbbbb", "h", "Other");
        assertTrue(s.joined());
        s.leave();
        assertFalse(s.joined());
    }

    @Test public void memberGivesUpOnAHostGoneForAMinute() {
        RoomState s = new RoomState();
        s.join("aaaaaaaa", "h", "R");
        assertFalse(s.hostGone(1_000_000));
        s.hostLostAt = 1_000;
        assertFalse(s.hostGone(1_000 + RoomState.HOST_GRACE_MS));
        assertTrue(s.hostGone(1_001 + RoomState.HOST_GRACE_MS));
        s.leave();
        assertFalse(s.hostGone(Long.MAX_VALUE));
    }
}
