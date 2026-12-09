package me.nexusgo.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.nio.file.Files;

import org.junit.Test;

public class HashIndexTest {
    private static final String A = "a".repeat(64);
    private static final String B = "b".repeat(64);

    @Test public void hashesKnownVectors() throws Exception {
        assertEquals("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", HashIndex.sha256(new ByteArrayInputStream(new byte[0]), null));
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", HashIndex.sha256(new ByteArrayInputStream("abc".getBytes()), null));
        assertNull(HashIndex.sha256(new ByteArrayInputStream(new byte[10]), () -> true));
    }

    @Test public void findsByShaAndSizeNewestFirst() {
        HashIndex idx = new HashIndex(null);
        idx.put("content://1", A, 10, 0, "x", 1);
        idx.put("content://2", A, 10, 0, "x", 2);
        idx.put("content://3", A, 11, 0, "x", 3); // same hash, other size: not a match
        idx.put("content://4", B, 10, 0, "y", 4);
        assertEquals(2, idx.find(A, 10).size());
        assertEquals("content://2", idx.find(A, 10).get(0).uri);
        assertTrue(idx.find("nope", 10).isEmpty());
    }

    @Test public void rejectsBadInput() {
        HashIndex idx = new HashIndex(null);
        idx.put("", A, 1, 0, "", 0);
        idx.put("u", "zz", 1, 0, "", 0);
        idx.put("u", A, -1, 0, "", 0);
        assertEquals(0, idx.size());
        idx.put("u", A, 0, 0, "empty", 0); // zero-byte files are fine
        assertEquals(1, idx.size());
    }

    @Test public void cachedHashIsDroppedWhenTheFileChanged() {
        HashIndex idx = new HashIndex(null);
        idx.put("u", A, 10, 100, "", 0);
        assertEquals(A, idx.cached("u", 10, 100));
        assertEquals(A, idx.cached("u", 10, 0)); // provider has no modified time
        assertNull(idx.cached("u", 10, 200));
        assertFalse(idx.has("u"));
        idx.put("u", A, 10, 100, "", 0);
        assertNull(idx.cached("u", 11, 100));
    }

    @Test public void isCapped() {
        HashIndex idx = new HashIndex(null);
        for (int i = 0; i < HashIndex.CAP + 50; i++) idx.put("u" + i, A, i, 0, "", i);
        assertEquals(HashIndex.CAP, idx.size());
        assertFalse(idx.has("u0"));
        assertTrue(idx.has("u" + (HashIndex.CAP + 49)));
    }

    @Test public void survivesARestartAndADamagedFile() throws Exception {
        File f = File.createTempFile("hashes", ".json");
        HashIndex idx = new HashIndex(f);
        idx.put("u1", A, 5, 7, "n", 1);
        idx.saveIfDirty();
        HashIndex again = new HashIndex(f);
        again.load();
        assertEquals(A, again.cached("u1", 5, 7));
        Files.write(f.toPath(), "{not json".getBytes());
        again.load();
        assertEquals(0, again.size());
        f.delete();
    }
}
