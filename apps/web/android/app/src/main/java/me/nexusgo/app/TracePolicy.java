package me.nexusgo.app;

/**
 * "Leaves no trace": how long messages and files stay before they are deleted on both phones.
 * Pure logic, unit tested. Modes: off, 1h, 24h, close (everything goes when the app closes or next opens).
 */
final class TracePolicy {
    static final long HOUR = 60L * 60_000L;
    static final long DAY = 24 * HOUR;

    static boolean valid(String mode) {
        return "off".equals(mode) || "1h".equals(mode) || "24h".equals(mode) || "close".equals(mode);
    }

    /** Everything stamped before this time is gone. 0 means keep everything; Long.MAX_VALUE means delete all. */
    static long cutoff(String mode, long now, long debugWindowMs) {
        if ("1h".equals(mode)) return now - (debugWindowMs > 0 ? debugWindowMs : HOUR);
        if ("24h".equals(mode)) return now - (debugWindowMs > 0 ? debugWindowMs : DAY);
        return 0;
    }

    /** How long messages are kept, in ms. 0 = keep everything; Long.MAX_VALUE = nothing (close). */
    static long window(String mode, long debugWindowMs) {
        if ("1h".equals(mode)) return debugWindowMs > 0 ? debugWindowMs : HOUR;
        if ("24h".equals(mode)) return debugWindowMs > 0 ? debugWindowMs : DAY;
        return 0;
    }

    /** The cutoff time for a window duration, measured on this phone's clock. */
    static long cutoffFor(long windowMs, long now) {
        if (windowMs == Long.MAX_VALUE) return Long.MAX_VALUE;
        if (windowMs <= 0) return 0;
        return Math.max(1, now - windowMs);
    }

    /** The stricter of two cutoffs: 0 is "keep", and a later time deletes more. */
    static long stricter(long a, long b) {
        if (a == Long.MAX_VALUE || b == Long.MAX_VALUE) return Long.MAX_VALUE;
        return Math.max(a, b);
    }

    static boolean expired(long ts, long cutoff) {
        return cutoff == Long.MAX_VALUE || (cutoff > 0 && ts > 0 && ts < cutoff);
    }
}
