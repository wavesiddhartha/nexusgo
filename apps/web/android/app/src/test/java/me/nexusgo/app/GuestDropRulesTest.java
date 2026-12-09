package me.nexusgo.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.net.InetAddress;

import org.junit.Test;

public class GuestDropRulesTest {
    @Test public void tokensAreRandomAndMatchOnlyThemselves() {
        String a = GuestDropRules.newToken();
        String b = GuestDropRules.newToken();
        assertEquals(32, a.length());
        assertNotEquals(a, b);
        assertTrue(GuestDropRules.tokenMatches(a, a));
        assertFalse(GuestDropRules.tokenMatches(a, b));
        assertFalse(GuestDropRules.tokenMatches(a, null));
        assertFalse(GuestDropRules.tokenMatches("", ""));
    }

    @Test public void onlyLocalNetworkClientsAreAllowed() throws Exception {
        assertTrue(GuestDropRules.isLan(InetAddress.getByName("192.168.1.20")));
        assertTrue(GuestDropRules.isLan(InetAddress.getByName("10.0.2.17")));
        assertTrue(GuestDropRules.isLan(InetAddress.getByName("172.20.1.1")));
        assertTrue(GuestDropRules.isLan(InetAddress.getByName("127.0.0.1")));
        assertTrue(GuestDropRules.isLan(InetAddress.getByName("169.254.3.4")));
        assertTrue(GuestDropRules.isLan(InetAddress.getByName("fd12::1")));
        assertFalse(GuestDropRules.isLan(InetAddress.getByName("8.8.8.8")));
        assertFalse(GuestDropRules.isLan(InetAddress.getByName("100.64.0.1")));
        assertFalse(GuestDropRules.isLan(null));
    }

    @Test public void ranges() {
        GuestDropRules.Range whole = GuestDropRules.parseRange(null, 1000);
        assertEquals(0, whole.start);
        assertEquals(999, whole.end);
        assertFalse(whole.partial);

        GuestDropRules.Range r = GuestDropRules.parseRange("bytes=100-199", 1000);
        assertEquals(100, r.start);
        assertEquals(199, r.end);
        assertEquals(100, r.length());
        assertTrue(r.partial);

        r = GuestDropRules.parseRange("bytes=900-", 1000);
        assertEquals(900, r.start);
        assertEquals(999, r.end);

        r = GuestDropRules.parseRange("bytes=-50", 1000);
        assertEquals(950, r.start);
        assertEquals(999, r.end);

        r = GuestDropRules.parseRange("bytes=0-5000", 1000); // clamped to the end
        assertEquals(999, r.end);

        assertNull(GuestDropRules.parseRange("bytes=1000-", 1000)); // unsatisfiable
        assertNull(GuestDropRules.parseRange("bytes=500-100", 1000));
        assertNull(GuestDropRules.parseRange("bytes=-0", 1000));

        assertFalse(GuestDropRules.parseRange("bytes=0-1,5-6", 1000).partial); // multi-range: whole file
        assertFalse(GuestDropRules.parseRange("items=0-1", 1000).partial);
        assertFalse(GuestDropRules.parseRange("bytes=abc-", 1000).partial);
    }

    @Test public void zeroByteFileWholeRange() {
        GuestDropRules.Range r = GuestDropRules.parseRange(null, 0);
        assertEquals(0, r.length());
        assertNull(GuestDropRules.parseRange("bytes=0-", 0));
    }

    @Test public void zipPathsStayInsideTheZip() {
        assertEquals("Photos/a.jpg", GuestDropRules.cleanPath("Photos/a.jpg"));
        assertEquals("etc/passwd", GuestDropRules.cleanPath("../../etc/passwd"));
        assertEquals("a/b.txt", GuestDropRules.cleanPath("/a//./b.txt"));
        assertEquals("file", GuestDropRules.cleanPath(".."));
        assertEquals("a_b", GuestDropRules.cleanPath("a\nb"));
    }

    @Test public void expiry() {
        assertFalse(GuestDropRules.expired(100, 200));
        assertTrue(GuestDropRules.expired(200, 200));
        assertFalse(GuestDropRules.expired(999, 0));
    }

    @Test public void namesAreSafeForHeadersAndHtml() {
        assertEquals("a__b_c_.txt", GuestDropRules.cleanName("a\r\nb\"c/.txt"));
        assertEquals("file", GuestDropRules.cleanName("  "));
        assertEquals("&lt;b&gt;&amp;", GuestDropRules.htmlEscape("<b>&"));
        assertEquals("100 MB", GuestDropRules.humanSize(104857600));
        assertEquals("0 B", GuestDropRules.humanSize(0));
    }
}
