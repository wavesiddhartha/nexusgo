package me.nexusgo.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.net.wifi.WifiManager;

import org.junit.Test;

public class HotspotModeTest {
    @Test public void wifiQrFormat() {
        assertEquals("WIFI:T:WPA;S:AndroidShare_1234;P:abc12345;;", HotspotMode.wifiQr("AndroidShare_1234", "abc12345", "WPA"));
    }

    @Test public void wifiQrEscapesSpecialCharacters() {
        assertEquals("WIFI:T:WPA;S:a\\;b\\:c\\\\d;P:p\\,q;;", HotspotMode.wifiQr("a;b:c\\d", "p,q", "WPA"));
    }

    @Test public void openHotspotHasNoPassword() {
        assertEquals("WIFI:T:nopass;S:Open;;", HotspotMode.wifiQr("Open", "", "WPA"));
        assertEquals("WIFI:T:nopass;S:Open;;", HotspotMode.wifiQr("Open", "secret", "nopass"));
    }

    @Test public void failureReasonsAreFriendly() {
        for (int r : new int[] { WifiManager.LocalOnlyHotspotCallback.ERROR_NO_CHANNEL, WifiManager.LocalOnlyHotspotCallback.ERROR_GENERIC, WifiManager.LocalOnlyHotspotCallback.ERROR_INCOMPATIBLE_MODE, WifiManager.LocalOnlyHotspotCallback.ERROR_TETHERING_DISALLOWED }) {
            String text = HotspotMode.reasonText(r);
            assertTrue(text.length() > 10);
            assertTrue(!text.contains("code"));
        }
        assertTrue(HotspotMode.reasonText(99).contains("99"));
    }

    @Test public void connectedDevicesIsZeroWithoutHotspotAddress() {
        assertEquals(0, HotspotMode.connectedDevices(""));
        assertEquals(0, HotspotMode.connectedDevices(null));
    }
}
