package me.nexusgo.app;

import java.net.InetAddress;
import java.security.MessageDigest;
import java.security.SecureRandom;

/**
 * Pure rules for the QR guest drop: one-time token, expiry, byte ranges and who may connect.
 * Unit tested (GuestDropRulesTest).
 */
final class GuestDropRules {
    private GuestDropRules() {}

    static String newToken() {
        byte[] b = new byte[16];
        new SecureRandom().nextBytes(b);
        StringBuilder sb = new StringBuilder(32);
        for (byte x : b) sb.append(String.format("%02x", x));
        return sb.toString();
    }

    /** Constant-time comparison, so a wrong token can't be guessed byte by byte from timing. */
    static boolean tokenMatches(String expected, String given) {
        if (expected == null || given == null || expected.isEmpty()) return false;
        return MessageDigest.isEqual(expected.getBytes(java.nio.charset.StandardCharsets.UTF_8),
            given.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    /** Only phones on the same local network: loopback, private IPv4, link-local and unique-local IPv6. */
    static boolean isLan(InetAddress addr) {
        if (addr == null) return false;
        if (addr.isLoopbackAddress() || addr.isSiteLocalAddress() || addr.isLinkLocalAddress()) return true;
        byte[] b = addr.getAddress();
        if (b.length == 16) {
            if ((b[0] & 0xFE) == 0xFC) return true; // fc00::/7 unique local
            boolean mapped = true;
            for (int i = 0; i < 10; i++) if (b[i] != 0) mapped = false;
            if (mapped && b[10] == (byte) 0xFF && b[11] == (byte) 0xFF) {
                try {
                    return isLan(InetAddress.getByAddress(new byte[] { b[12], b[13], b[14], b[15] }));
                } catch (Exception e) { return false; }
            }
        }
        return false;
    }

    /** A byte range to serve: start and end inclusive. */
    static final class Range {
        final long start, end;
        final boolean partial;
        Range(long start, long end, boolean partial) { this.start = start; this.end = end; this.partial = partial; }
        long length() { return end - start + 1; }
    }

    /**
     * Parses a single "bytes=" range. No header gives the whole file. Returns null for an unsatisfiable range (416).
     * Multi-range requests are served whole, which HTTP allows.
     */
    static Range parseRange(String header, long size) {
        Range whole = new Range(0, size - 1, false);
        if (header == null) return whole;
        String h = header.trim().toLowerCase();
        if (!h.startsWith("bytes=")) return whole;
        String spec = h.substring(6).trim();
        if (spec.contains(",")) return whole;
        int dash = spec.indexOf('-');
        if (dash < 0) return whole;
        String a = spec.substring(0, dash).trim(), b = spec.substring(dash + 1).trim();
        try {
            if (a.isEmpty()) {
                long suffix = Long.parseLong(b);
                if (suffix <= 0 || size == 0) return null;
                long start = Math.max(0, size - suffix);
                return new Range(start, size - 1, true);
            }
            long start = Long.parseLong(a);
            long end = b.isEmpty() ? size - 1 : Long.parseLong(b);
            if (start < 0 || start >= size || end < start) return null;
            return new Range(start, Math.min(end, size - 1), true);
        } catch (NumberFormatException e) {
            return whole;
        }
    }

    static boolean expired(long now, long expiresAt) {
        return expiresAt > 0 && now >= expiresAt;
    }

    /** Safe file name for Content-Disposition. */
    static String cleanName(String name) {
        String n = name == null ? "" : name.replaceAll("[\\r\\n\"\\\\/]", "_").trim();
        return n.isEmpty() ? "file" : n;
    }

    /** Safe relative path for a zip entry: no absolute paths, no "..", no control characters. */
    static String cleanPath(String path) {
        if (path == null) return "file";
        StringBuilder out = new StringBuilder();
        for (String part : path.replace('\\', '/').split("/")) {
            String p = part.replaceAll("[\\x00-\\x1f\"]", "_").trim();
            if (p.isEmpty() || p.equals(".") || p.equals("..")) continue;
            if (out.length() > 0) out.append('/');
            out.append(p);
        }
        return out.length() == 0 ? "file" : out.toString();
    }

    static String htmlEscape(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }

    static String humanSize(long bytes) {
        if (bytes < 1024) return bytes + " B";
        double kb = bytes / 1024.0;
        if (kb < 1024) return String.format(java.util.Locale.US, kb < 10 ? "%.1f KB" : "%.0f KB", kb);
        double mb = kb / 1024.0;
        if (mb < 1024) return String.format(java.util.Locale.US, mb < 10 ? "%.1f MB" : "%.0f MB", mb);
        return String.format(java.util.Locale.US, "%.1f GB", mb / 1024.0);
    }
}
