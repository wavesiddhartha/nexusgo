package me.nexusgo.app;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/** Send to many: one transfer per phone per item, no phone twice, blanks skipped. */
public class FanOutTest {
    @Test public void everyItemToEveryPhoneOnce() {
        List<Map.Entry<String, String>> jobs = NexusEngine.fanOut(Arrays.asList("A", "B", "A", ""), Arrays.asList("x.jpg", "y.pdf"));
        assertEquals(4, jobs.size());
        assertEquals("A", jobs.get(0).getKey());
        assertEquals("x.jpg", jobs.get(0).getValue());
        assertEquals("y.pdf", jobs.get(1).getValue());
        assertEquals("B", jobs.get(2).getKey());
    }

    @Test public void nothingToSend() {
        assertTrue(NexusEngine.fanOut(Arrays.asList("A"), Arrays.<String>asList()).isEmpty());
        assertTrue(NexusEngine.fanOut(Arrays.<String>asList(), Arrays.asList("x")).isEmpty());
    }
}
