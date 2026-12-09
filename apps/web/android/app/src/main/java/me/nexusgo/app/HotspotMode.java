package me.nexusgo.app;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import com.getcapacitor.JSObject;

import java.io.BufferedReader;
import java.io.FileReader;
import java.net.Inet4Address;
import java.net.NetworkInterface;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * "Zero Wi-Fi" hotspot mode: a local-only hotspot (no internet sharing) that nearby phones join to chat and
 * send files with NexusGo. Uses WifiManager.startLocalOnlyHotspot (API 26+). The system picks the name and
 * password and may stop the hotspot when no app uses it any more.
 */
final class HotspotMode {
    private static final String TAG = "NexusLan";

    interface Listener { void onHotspot(JSObject state); }

    private static final Object LOCK = new Object();
    private static WifiManager.LocalOnlyHotspotReservation reservation;
    private static String state = "off"; // off | starting | on | failed
    private static String message = "";
    private static String ssid = "";
    private static String password = "";
    private static String security = "WPA";
    private static Listener listener;
    private static Context app;
    private static ScheduledExecutorService ticker;

    private HotspotMode() {}

    static void init(Context context, Listener l) {
        app = context.getApplicationContext();
        listener = l;
    }

    static synchronized void start() {
        if ("on".equals(state) || "starting".equals(state)) { notifyState(); return; }
        WifiManager wifi = (WifiManager) app.getSystemService(Context.WIFI_SERVICE);
        if (wifi == null) { fail("This phone has no Wi-Fi."); return; }
        state = "starting";
        message = "";
        notifyState();
        try {
            wifi.startLocalOnlyHotspot(new WifiManager.LocalOnlyHotspotCallback() {
                @Override public void onStarted(WifiManager.LocalOnlyHotspotReservation r) {
                    synchronized (LOCK) {
                        reservation = r;
                        readConfig(r);
                        state = "on";
                        message = "";
                    }
                    Log.i(TAG, "hotspot on " + ssid);
                    startTicker();
                    notifyState();
                }

                @Override public void onStopped() {
                    synchronized (LOCK) {
                        reservation = null;
                        state = "off";
                        message = "The hotspot stopped.";
                        ssid = "";
                        password = "";
                    }
                    stopTicker();
                    notifyState();
                }

                @Override public void onFailed(int reason) {
                    fail(reasonText(reason));
                }
            }, new Handler(Looper.getMainLooper()));
        } catch (SecurityException e) {
            fail("Allow Nearby devices (or Location on older Android) to start the hotspot.");
        } catch (IllegalStateException e) {
            fail("A hotspot is already running, or Wi-Fi tethering is on. Turn it off and try again.");
        } catch (Exception e) {
            fail("Couldn’t start the hotspot. " + (e.getMessage() == null ? "" : e.getMessage()));
        }
    }

    static synchronized void stop() {
        WifiManager.LocalOnlyHotspotReservation r;
        synchronized (LOCK) {
            r = reservation;
            reservation = null;
            state = "off";
            message = "";
            ssid = "";
            password = "";
        }
        if (r != null) try { r.close(); } catch (Exception ignored) {}
        stopTicker();
        notifyState();
    }

    private static void fail(String why) {
        synchronized (LOCK) {
            state = "failed";
            message = why;
            reservation = null;
        }
        stopTicker();
        notifyState();
    }

    static String reasonText(int reason) {
        switch (reason) {
            case WifiManager.LocalOnlyHotspotCallback.ERROR_NO_CHANNEL: return "No Wi-Fi channel is free for a hotspot right now. Try again in a moment.";
            case WifiManager.LocalOnlyHotspotCallback.ERROR_GENERIC: return "The phone couldn’t start a hotspot. If Wi-Fi tethering is on, turn it off and try again.";
            case WifiManager.LocalOnlyHotspotCallback.ERROR_INCOMPATIBLE_MODE: return "The hotspot can’t run alongside the current Wi-Fi mode. Turn off tethering and try again.";
            case WifiManager.LocalOnlyHotspotCallback.ERROR_TETHERING_DISALLOWED: return "Hotspots are turned off on this phone (for example by a work profile or carrier).";
            default: return "Couldn’t start the hotspot (code " + reason + ").";
        }
    }

    @SuppressWarnings("deprecation")
    private static void readConfig(WifiManager.LocalOnlyHotspotReservation r) {
        ssid = "";
        password = "";
        security = "WPA";
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                android.net.wifi.SoftApConfiguration c = r.getSoftApConfiguration();
                if (c.getSsid() != null) ssid = c.getSsid();
                if (Build.VERSION.SDK_INT >= 33 && c.getWifiSsid() != null && ssid.isEmpty()) ssid = c.getWifiSsid().toString().replaceAll("^\"|\"$", "");
                if (c.getPassphrase() != null) password = c.getPassphrase();
                if (c.getSecurityType() == android.net.wifi.SoftApConfiguration.SECURITY_TYPE_OPEN) security = "nopass";
            } else {
                android.net.wifi.WifiConfiguration c = r.getWifiConfiguration();
                if (c != null) {
                    if (c.SSID != null) ssid = c.SSID.replaceAll("^\"|\"$", "");
                    if (c.preSharedKey != null) password = c.preSharedKey.replaceAll("^\"|\"$", "");
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "hotspot config " + e.getMessage());
        }
    }

    /** Wi-Fi QR payload: WIFI:T:WPA;S:<ssid>;P:<password>;; with \ ; , : " escaped. */
    static String wifiQr(String ssid, String password, String security) {
        String t = "nopass".equals(security) || password == null || password.isEmpty() ? "nopass" : "WPA";
        StringBuilder sb = new StringBuilder("WIFI:T:").append(t).append(";S:").append(escape(ssid)).append(';');
        if (!"nopass".equals(t)) sb.append("P:").append(escape(password)).append(';');
        return sb.append(';').toString();
    }

    private static String escape(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace(":", "\\:").replace("\"", "\\\"");
    }

    /**
     * Devices on the hotspot subnet, counted from the kernel's ARP table on hotspot-like interfaces.
     * Best effort: entries can linger a little after a device leaves.
     */
    static int connectedDevices(String hotspotIp) {
        if (hotspotIp == null || hotspotIp.isEmpty()) return 0;
        String prefix = hotspotIp.substring(0, hotspotIp.lastIndexOf('.') + 1);
        Set<String> found = new HashSet<>();
        try (BufferedReader in = new BufferedReader(new FileReader("/proc/net/arp"))) {
            String line = in.readLine(); // header
            while ((line = in.readLine()) != null) {
                String[] cols = line.trim().split("\\s+");
                if (cols.length < 6) continue;
                String ip = cols[0], flags = cols[2], dev = cols[5];
                if (!ip.startsWith(prefix) || ip.equals(hotspotIp)) continue;
                if ("0x0".equals(flags)) continue; // incomplete
                String d = dev.toLowerCase(Locale.US);
                if (d.startsWith("ap") || d.startsWith("swlan") || d.startsWith("wlan") || d.startsWith("softap")) found.add(ip);
            }
        } catch (Exception ignored) {}
        return found.size();
    }

    /** IPv4 of a hotspot-like interface (ap0, swlan0, wlan1...), or "" if none. */
    static String hotspotAddress() {
        try {
            Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
            while (ifs != null && ifs.hasMoreElements()) {
                NetworkInterface ni = ifs.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                String n = ni.getName() == null ? "" : ni.getName().toLowerCase(Locale.US);
                if (!(n.startsWith("ap") || n.startsWith("swlan") || n.startsWith("softap") || n.equals("wlan1") || n.equals("wlan2"))) continue;
                for (var addr : ni.getInterfaceAddresses()) {
                    if (addr.getAddress() instanceof Inet4Address ip && !ip.isLoopbackAddress()) return ip.getHostAddress();
                }
            }
        } catch (Exception ignored) {}
        return "";
    }

    static JSObject status() {
        JSObject o = new JSObject();
        synchronized (LOCK) {
            o.put("state", state);
            o.put("message", message);
            o.put("ssid", ssid);
            o.put("password", password);
            o.put("qr", "on".equals(state) ? wifiQr(ssid, password, security) : "");
        }
        String ip = hotspotAddress();
        o.put("address", ip);
        o.put("devices", "on".equals(state) ? connectedDevices(ip) : 0);
        return o;
    }

    private static void notifyState() {
        Listener l = listener;
        if (l == null) return;
        try {
            JSObject ev = status();
            ev.put("type", "hotspot");
            l.onHotspot(ev);
        } catch (Exception ignored) {}
    }

    private static synchronized void startTicker() {
        if (ticker != null) return;
        ticker = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "nexus-hotspot");
            t.setDaemon(true);
            return t;
        });
        ticker.scheduleWithFixedDelay(HotspotMode::notifyState, 5, 5, TimeUnit.SECONDS);
    }

    private static synchronized void stopTicker() {
        if (ticker != null) { ticker.shutdownNow(); ticker = null; }
    }
}
