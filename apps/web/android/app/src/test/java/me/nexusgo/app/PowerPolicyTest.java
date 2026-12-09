package me.nexusgo.app;

import static org.junit.Assert.*;

import org.junit.Test;

public class PowerPolicyTest {

    @Test public void openAppIsFastWithLockAndService() {
        PowerPolicy p = new PowerPolicy();
        p.observe(false, false, 1000);
        assertEquals(PowerPolicy.FAST_MS, p.beaconMs(false, 1000));
        assertTrue(p.wantMulticast(false));
        assertTrue(p.wantService(false, false, 1000));
    }

    @Test public void screenOffBacksOffAfterAMinute() {
        PowerPolicy p = new PowerPolicy();
        p.setAppOpen(false, 0);
        p.setScreen(false, 10_000);
        assertEquals(PowerPolicy.FAST_MS, p.beaconMs(false, 30_000));
        assertEquals(PowerPolicy.SLOW_MS, p.beaconMs(false, 70_001));
        assertFalse(p.wantMulticast(false));
        p.setScreen(true, 80_000);
        assertEquals(PowerPolicy.FAST_MS, p.beaconMs(false, 80_000));
        assertTrue(p.wantMulticast(false));
    }

    @Test public void transferKeepsEverythingAwakeWithScreenOff() {
        PowerPolicy p = new PowerPolicy();
        p.setAppOpen(false, 0);
        p.setScreen(false, 0);
        assertEquals(PowerPolicy.FAST_MS, p.beaconMs(true, 600_000));
        assertTrue(p.wantMulticast(true));
        assertTrue(p.wantService(false, true, 99_000_000));
    }

    @Test public void slowBeatStaysInsideLinkTimeout() {
        assertTrue(PowerPolicy.SLOW_MS < 15_000);
    }

    @Test public void serviceStopsTenMinutesAfterTheLastNeighbour() {
        PowerPolicy p = new PowerPolicy();
        p.setAppOpen(false, 0);
        p.observe(true, false, 100_000);
        assertTrue(p.wantService(true, false, 100_000));
        // neighbour leaves
        assertTrue(p.wantService(false, false, 100_000 + PowerPolicy.SERVICE_GRACE_MS - 1));
        assertFalse(p.wantService(false, false, 100_000 + PowerPolicy.SERVICE_GRACE_MS));
        // someone comes back
        p.observe(true, false, 2_000_000);
        assertTrue(p.wantService(true, false, 2_000_000));
    }

    @Test public void openingTheAppRestartsTheGrace() {
        PowerPolicy p = new PowerPolicy();
        p.setAppOpen(false, 0);
        assertTrue(p.wantService(false, false, 1));
        assertFalse(p.wantService(false, false, PowerPolicy.SERVICE_GRACE_MS + 1));
        p.setAppOpen(true, 5_000_000);
        p.setAppOpen(false, 5_000_001);
        assertTrue(p.wantService(false, false, 5_000_002));
    }
}
