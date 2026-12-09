package me.nexusgo.app;

/**
 * What NexusGo keeps awake while it runs. Pure rules so they can be tested off-device.
 *
 * - Beacon: every 2 s while the app is open, the screen is on, or a transfer runs. With the screen off and
 *   nothing moving it keeps the 2 s beat for a minute (a friend who just walked up still finds us fast), then
 *   slows to 8 s. That still pings linked phones well inside their 15 s link timeout, so chats stay connected.
 * - Multicast lock: only while the app is open, the screen is on, or a transfer runs. With the screen off and
 *   nothing moving, linked phones still reach us over their TCP links; only brand-new strangers wait for the
 *   screen to come back on.
 * - Foreground service: while the app is open, someone is nearby, or a transfer runs, and for 10 minutes after
 *   the last of those. After that it stops so a phone alone on a Wi-Fi isn't held up all night.
 */
final class PowerPolicy {

    static final long FAST_MS = 2_000L;
    static final long SLOW_MS = 8_000L;
    static final long SLOW_AFTER_MS = 60_000L;
    static final long SERVICE_GRACE_MS = 10 * 60_000L;

    boolean screenOn = true;
    boolean appOpen = true;
    long screenOffAt;
    long busyAt; // last time someone was nearby, a transfer ran, or the app was open

    /** Call on every tick with the current facts. */
    void observe(boolean nearby, boolean transferring, long now) {
        if (appOpen || nearby || transferring) busyAt = now;
    }

    void setScreen(boolean on, long now) {
        if (screenOn && !on) screenOffAt = now;
        screenOn = on;
    }

    void setAppOpen(boolean open, long now) {
        appOpen = open;
        busyAt = now; // opening or leaving the app both start the grace from now
    }

    private boolean awake(boolean transferring) {
        return appOpen || screenOn || transferring;
    }

    long beaconMs(boolean transferring, long now) {
        if (awake(transferring)) return FAST_MS;
        return now - screenOffAt < SLOW_AFTER_MS ? FAST_MS : SLOW_MS;
    }

    boolean wantMulticast(boolean transferring) {
        return awake(transferring);
    }

    boolean wantService(boolean nearby, boolean transferring, long now) {
        if (appOpen || nearby || transferring) return true;
        return now - busyAt < SERVICE_GRACE_MS;
    }
}
