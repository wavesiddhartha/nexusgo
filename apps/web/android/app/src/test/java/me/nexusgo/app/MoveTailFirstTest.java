package me.nexusgo.app;

import static org.junit.Assert.*;

import java.io.File;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.Random;
import org.junit.Test;

/** The receive-side move into Downloads keeps every byte and never holds two full copies. */
public class MoveTailFirstTest {
    private static byte[] sha(byte[] b) throws Exception { return MessageDigest.getInstance("SHA-256").digest(b); }

    private void check(int size) throws Exception {
        byte[] data = new byte[size];
        new Random(size).nextBytes(data);
        File src = File.createTempFile("nx-src", ".bin");
        File dst = File.createTempFile("nx-dst", ".bin");
        Files.write(src.toPath(), data);
        try (RandomAccessFile out = new RandomAccessFile(dst, "rw")) {
            NexusEngine.moveTailFirst(src, out.getChannel());
        }
        assertEquals("source is emptied as it goes", 0, src.length());
        byte[] got = Files.readAllBytes(dst.toPath());
        assertEquals(size, got.length);
        assertArrayEquals(sha(data), sha(got));
        src.delete();
        dst.delete();
    }

    @Test public void empty() throws Exception { check(0); }
    @Test public void smallerThanABlock() throws Exception { check(12345); }
    @Test public void exactBlocks() throws Exception { check(NexusEngine.MOVE_BLOCK * 2); }
    @Test public void unevenBlocks() throws Exception { check(NexusEngine.MOVE_BLOCK * 2 + 777); }
}
