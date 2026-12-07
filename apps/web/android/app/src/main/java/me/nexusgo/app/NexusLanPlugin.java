package me.nexusgo.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.DhcpInfo;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

@CapacitorPlugin(name = "NexusLan")
public class NexusLanPlugin extends Plugin {

    private static final String TAG = "NexusLan";
    private static final int DISCOVERY = 47821;
    private static final String[] NAMES = {
        "Naruto", "Sasuke", "Sakura", "Kakashi", "Itachi", "Hinata", "Gaara",
        "Goku", "Vegeta", "Gohan", "Piccolo", "Bulma",
        "Luffy", "Zoro", "Nami", "Sanji", "Robin", "Chopper", "Ace",
        "Ichigo", "Rukia", "Orihime", "Renji",
        "Levi", "Eren", "Mikasa", "Armin", "Hange", "Erwin",
        "Deku", "Bakugo", "Todoroki", "Ochaco",
        "Tanjiro", "Nezuko", "Zenitsu", "Inosuke", "Giyu", "Rengoku",
        "Gojo", "Yuji", "Megumi", "Nobara", "Sukuna",
        "Denji", "Power", "Aki", "Makima",
        "Rem", "Emilia", "Subaru", "Senku", "Kohaku", "Rimuru", "Shion"
    };

    private static final Map<String, Peer> peers = new ConcurrentHashMap<>();
    private static final Map<String, Incoming> incoming = new ConcurrentHashMap<>();
    private static final List<String> backlog = new ArrayList<>();
    private static final ExecutorService executor = Executors.newCachedThreadPool();
    private static NexusLanPlugin ui;
    private static Context app;
    private static boolean booted;
    private static String watching = "";
    private static SharedPreferences prefs;
    private static String myId;
    private static String myName;
    private static String myAbout = "";
    private static String myStory = "";
    private static long myStoryTs;
    private static int tcpPort;
    private static String gateway;
    private static String myHost = "";
    private static volatile boolean running;
    private static volatile boolean foreground = true;
    private ServerSocket server;
    private DatagramSocket udp;
    private WifiManager.MulticastLock multicastLock;

    private static final class Peer {
        String id;
        String name;
        String host;
        int port;
        long seen;
        boolean linking;
        String about = "";
        String story = "";
        long storyTs;
        Socket socket;
        PrintWriter out;
    }

    private static final class Incoming {
        String name;
        String mime;
        long size;
        long ms;
        File file;
        FileOutputStream out;
        long got;
    }

    @Override
    public void load() {
        ui = this;
        app = getContext().getApplicationContext();
        if (!booted) {
            booted = true;
            prefs = app.getSharedPreferences("nexus", Context.MODE_PRIVATE);
            myId = prefs.getString("id", null);
            myName = prefs.getString("name", null);
            myAbout = prefs.getString("about", "");
            myStory = prefs.getString("story", "");
            myStoryTs = prefs.getLong("storyTs", 0);
            if (myAbout == null) myAbout = "";
            if (myStory == null) myStory = "";
            if (myId == null) {
                myId = UUID.randomUUID().toString().replace("-", "").substring(0, 16);
                prefs.edit().putString("id", myId).apply();
            }
            if (myName == null || myName.isEmpty()) {
                myName = NAMES[(int) (Math.random() * NAMES.length)];
                prefs.edit().putString("name", myName).apply();
            }
            running = true;
            executor.execute(this::startTcp);
            executor.execute(this::startUdp);
        } else {
            emitState();
            replay();
        }
        startPresence();
        Log.i(TAG, "ready " + myName + " " + myId);
    }

    @Override
    protected void handleOnResume() {
        foreground = true;
    }

    @Override
    protected void handleOnPause() {
        foreground = false;
    }

    @Override
    protected void handleOnDestroy() {
        if (ui == this) ui = null;
    }

    private void startPresence() {
        if (app == null) return;
        try {
            Intent intent = new Intent(app, NexusPresenceService.class);
            if (Build.VERSION.SDK_INT >= 26) app.startForegroundService(intent);
            else app.startService(intent);
        } catch (Exception e) {
            Log.w(TAG, "presence " + e.getMessage());
        }
    }

    @PluginMethod
    public void getState(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("me", meJson());
        ret.put("peers", peerArray());
        call.resolve(ret);
    }

    @PluginMethod
    public void rename(PluginCall call) {
        call.reject("This name stays with the device");
    }

    @PluginMethod
    public void profile(PluginCall call) {
        String about = call.getString("about", "");
        if (about == null) about = "";
        about = about.trim();
        if (about.length() > 80) about = about.substring(0, 80);
        myAbout = about;
        prefs.edit().putString("about", myAbout).apply();
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", "profile");
            msg.put("about", myAbout);
            msg.put("name", myName);
            msg.put("from", myId);
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        for (Peer peer : peers.values()) reply(peer, msg);
        emitState();
        call.resolve();
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        askNotifyPermission();
        call.resolve();
    }

    @PluginMethod
    public void erase(PluginCall call) {
        myAbout = "";
        myStory = "";
        myStoryTs = 0;
        if (prefs != null) prefs.edit().remove("about").remove("story").remove("storyTs").apply();
        synchronized (backlog) { backlog.clear(); }
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", "profile");
            msg.put("about", "");
            msg.put("name", myName);
            msg.put("from", myId);
            for (Peer peer : peers.values()) reply(peer, msg);
        } catch (Exception ignored) {}
        emitState();
        call.resolve();
    }

    @PluginMethod
    public void story(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("Story is empty");
            return;
        }
        text = text.trim();
        if (text.length() > 140) text = text.substring(0, 140);
        myStory = text;
        myStoryTs = System.currentTimeMillis();
        prefs.edit().putString("story", myStory).putLong("storyTs", myStoryTs).apply();
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", "story");
            msg.put("id", UUID.randomUUID().toString().substring(0, 12));
            msg.put("text", myStory);
            msg.put("ts", myStoryTs);
            msg.put("from", myId);
            msg.put("name", myName);
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        for (Peer peer : peers.values()) reply(peer, msg);
        JSObject ev = new JSObject();
        ev.put("type", "story");
        ev.put("peerId", myId);
        ev.put("name", myName);
        ev.put("text", myStory);
        ev.put("ts", myStoryTs);
        ev.put("mine", true);
        emit(ev);
        emitState();
        call.resolve();
    }

    @PluginMethod
    public void receipt(PluginCall call) {
        String peerId = call.getString("peerId");
        String id = call.getString("id");
        if (peerId == null || id == null) {
            call.reject("Missing message");
            return;
        }
        Peer peer = peers.get(peerId);
        if (peer == null) {
            call.reject("That device is gone");
            return;
        }
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", "receipt");
            msg.put("id", id);
            msg.put("state", "read");
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        reply(peer, msg);
        call.resolve();
    }

    @PluginMethod
    public void pair(PluginCall call) {
        String id = call.getString("id");
        String host = call.getString("host");
        Integer port = call.getInt("port");
        if (id == null || host == null || port == null) {
            call.reject("That code is not a Nexus device");
            return;
        }
        Peer peer = remember(id, call.getString("name", "Device"), host, port);
        executor.execute(() -> {
            try {
                ensureLink(peer);
                emitState();
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Could not reach that device" : e.getMessage());
            }
        });
    }

    @PluginMethod
    public void sendChat(PluginCall call) {
        String peerId = call.getString("peerId");
        String text = call.getString("text", "");
        if (peerId == null || text == null || text.trim().isEmpty()) {
            call.reject("Nothing to send");
            return;
        }
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", "chat");
            msg.put("id", UUID.randomUUID().toString().substring(0, 12));
            msg.put("text", text);
            msg.put("from", myId);
            msg.put("name", myName);
            msg.put("ts", System.currentTimeMillis());
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        writeAndEcho(peerId, msg, call, true);
    }

    @PluginMethod
    public void watching(PluginCall call) {
        watching = call.getString("peerId", "");
        if (watching == null) watching = "";
        call.resolve();
    }

    @PluginMethod
    public void fileBegin(PluginCall call) {
        forwardFile(call, "file-begin", false);
    }

    @PluginMethod
    public void filePart(PluginCall call) {
        forwardFile(call, "file-part", false);
    }

    @PluginMethod
    public void fileEnd(PluginCall call) {
        forwardFile(call, "file-end", true);
    }

    @PluginMethod
    public void signal(PluginCall call) {
        String peerId = call.getString("peerId");
        JSObject data = call.getObject("data");
        if (peerId == null || data == null) {
            call.reject("Missing call data");
            return;
        }
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", "signal");
            msg.put("data", new JSONObject(data.toString()));
            msg.put("from", myId);
            msg.put("name", myName);
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        writeAndEcho(peerId, msg, call, false);
    }

    @PluginMethod
    public void react(PluginCall call) {
        String peerId = call.getString("peerId");
        String id = call.getString("id");
        if (peerId == null || id == null) {
            call.reject("Missing message");
            return;
        }
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", "react");
            msg.put("id", id);
            msg.put("emoji", call.getString("emoji", ""));
            msg.put("from", myId);
            msg.put("name", myName);
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        writeAndEcho(peerId, msg, call, true);
    }

    @PluginMethod
    public void call(PluginCall call) {
        String peerId = call.getString("peerId");
        String kind = call.getString("kind", "voice");
        String phase = call.getString("phase", "invite");
        if (peerId == null) {
            call.reject("Missing device");
            return;
        }
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", "call");
            msg.put("kind", "voice");
            msg.put("phase", phase);
            msg.put("from", myId);
            msg.put("name", myName);
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        writeAndEcho(peerId, msg, call, false);
    }

    private void writeAndEcho(String peerId, JSONObject msg, PluginCall call, boolean echo) {
        Peer peer = peers.get(peerId);
        if (peer == null) {
            call.reject("That device is gone");
            return;
        }
        executor.execute(() -> {
            try {
                ensureLink(peer);
                synchronized (peer) {
                    if (peer.out == null) throw new IOException("Link closed");
                    peer.out.println(msg.toString());
                    peer.out.flush();
                }
                if (echo) {
                    JSObject ev = new JSObject(msg.toString());
                    ev.put("peerId", peerId);
                    ev.put("mine", true);
                    emit(ev);
                }
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Send failed" : e.getMessage());
            }
        });
    }

    private void forwardFile(PluginCall call, String type, boolean done) {
        String peerId = call.getString("peerId");
        String id = call.getString("id");
        if (peerId == null || id == null) {
            call.reject("Missing file");
            return;
        }
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", type);
            msg.put("id", id);
            String name = call.getString("name");
            String mime = call.getString("mime");
            String data = call.getString("data");
            if (name != null) msg.put("name", name);
            if (mime != null) msg.put("mime", mime);
            if (data != null) msg.put("data", data);
            if (call.getData().has("n")) msg.put("n", call.getData().optInt("n"));
            if (call.getData().has("size")) msg.put("size", call.getData().optLong("size"));
            if (call.getData().has("ms")) msg.put("ms", call.getData().optLong("ms"));
            msg.put("from", myId);
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        Peer peer = peers.get(peerId);
        if (peer == null) {
            call.reject("That device is gone");
            return;
        }
        executor.execute(() -> {
            try {
                ensureLink(peer);
                synchronized (peer) {
                    if (peer.out == null) throw new IOException("Link closed");
                    peer.out.println(msg.toString());
                    peer.out.flush();
                }
                if (done) {
                    JSObject ev = new JSObject();
                    ev.put("type", "file");
                    ev.put("peerId", peerId);
                    ev.put("id", id);
                    ev.put("name", call.getString("name", "file"));
                    ev.put("mime", call.getString("mime", "application/octet-stream"));
                    ev.put("size", call.getData().optLong("size"));
                    ev.put("ms", call.getData().optLong("ms"));
                    ev.put("mine", true);
                    ev.put("ts", System.currentTimeMillis());
                    emit(ev);
                }
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Send failed" : e.getMessage());
            }
        });
    }

    private void startTcp() {
        try {
            server = new ServerSocket(0);
            tcpPort = server.getLocalPort();
            Log.i(TAG, "tcp " + tcpPort);
            emitState();
            while (running) {
                Socket socket = server.accept();
                socket.setTcpNoDelay(true);
                executor.execute(() -> readLoop(socket, null));
            }
        } catch (IOException e) {
            if (running) Log.e(TAG, "tcp stopped", e);
        }
    }

    private void startUdp() {
        try {
            WifiManager wifi = (WifiManager) app.getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                multicastLock = wifi.createMulticastLock("nexus");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
            udp = new DatagramSocket(null);
            udp.setReuseAddress(true);
            udp.setBroadcast(true);
            udp.bind(new InetSocketAddress(DISCOVERY));
            Log.i(TAG, "udp " + DISCOVERY);
            executor.execute(this::beacon);
            byte[] buf = new byte[2048];
            while (running) {
                DatagramPacket packet = new DatagramPacket(buf, buf.length);
                udp.receive(packet);
                String text = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
                JSONObject msg;
                try { msg = new JSONObject(text); } catch (Exception ignored) { continue; }
                if (msg.optInt("v") != 1) continue;
                String id = msg.optString("id");
                if (id.isEmpty() || id.equals(myId)) continue;
                String host = packet.getAddress().getHostAddress();
                Peer peer = remember(id, msg.optString("name", "Device"), host, msg.optInt("port"));
                applyIdentity(peer, msg);
                Log.i(TAG, "saw " + peer.name + " at " + host + ":" + peer.port);
                emitState();
                if (msg.optBoolean("beacon") && !linked(peer)) {
                    byte[] reply = helloBytes(false);
                    DatagramPacket back = new DatagramPacket(reply, reply.length, packet.getAddress(), packet.getPort());
                    udp.send(back);
                }
                tryLink(peer);
            }
        } catch (Exception e) {
            if (running) Log.e(TAG, "udp stopped", e);
        }
    }

    private void beacon() {
        while (running) {
            try {
                refreshNet();
                if (tcpPort > 0 && udp != null) {
                    byte[] data = helloBytes(true);
                    sendTo(data, "255.255.255.255");
                    if (gateway != null) sendTo(data, gateway);
                }
                long now = System.currentTimeMillis();
                Iterator<Map.Entry<String, Peer>> it = peers.entrySet().iterator();
                boolean changed = false;
                while (it.hasNext()) {
                    Peer peer = it.next().getValue();
                    if (now - peer.seen > 7000 && !linked(peer)) {
                        it.remove();
                        changed = true;
                    }
                }
                if (changed) emitState();
                Thread.sleep(2000);
            } catch (InterruptedException e) {
                return;
            } catch (Exception e) {
                Log.w(TAG, "beacon " + e.getMessage());
            }
        }
    }

    private void sendTo(byte[] data, String host) {
        try {
            InetAddress addr = InetAddress.getByName(host);
            udp.send(new DatagramPacket(data, data.length, addr, DISCOVERY));
        } catch (Exception e) {
            Log.w(TAG, "send " + host + " " + e.getMessage());
        }
    }

    private byte[] helloBytes(boolean beacon) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("v", 1);
            obj.put("id", myId);
            obj.put("name", myName);
            obj.put("port", tcpPort);
            if (!myAbout.isEmpty()) obj.put("about", myAbout);
            if (storyFresh(myStoryTs)) {
                obj.put("story", myStory);
                obj.put("storyTs", myStoryTs);
            }
            if (beacon) obj.put("beacon", true);
        } catch (Exception ignored) {}
        return obj.toString().getBytes(StandardCharsets.UTF_8);
    }

    private String helloLine() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("type", "hello");
            obj.put("id", myId);
            obj.put("name", myName);
            obj.put("port", tcpPort);
            if (!myAbout.isEmpty()) obj.put("about", myAbout);
            if (storyFresh(myStoryTs)) {
                obj.put("story", myStory);
                obj.put("storyTs", myStoryTs);
            }
        } catch (Exception ignored) {}
        return obj.toString();
    }

    private static boolean storyFresh(long ts) {
        return ts > 0 && System.currentTimeMillis() - ts < 86_400_000L;
    }

    private void applyIdentity(Peer peer, JSONObject msg) {
        String about = msg.optString("about", "");
        if (!about.isEmpty()) peer.about = about;
        long ts = msg.optLong("storyTs", msg.optLong("ts"));
        String story = msg.optString("story", msg.optString("text", ""));
        if (storyFresh(ts) && !story.isEmpty()) {
            peer.story = story;
            peer.storyTs = ts;
        }
    }

    private JSONObject receipt(String id, String state) {
        JSONObject msg = new JSONObject();
        try {
            msg.put("type", "receipt");
            msg.put("id", id);
            msg.put("state", state);
        } catch (Exception ignored) {}
        return msg;
    }

    private void reply(Peer peer, JSONObject msg) {
        if (peer == null) return;
        synchronized (peer) {
            if (peer.out == null) return;
            peer.out.println(msg.toString());
            peer.out.flush();
        }
    }

    private void tryLink(Peer peer) {
        if (peer.port <= 0 || linked(peer) || peer.linking) return;
        peer.linking = true;
        executor.execute(() -> {
            try {
                ensureLink(peer);
            } catch (Exception e) {
                Log.i(TAG, "link " + peer.name + " " + e.getMessage());
            } finally {
                peer.linking = false;
            }
        });
    }

    private void ensureLink(Peer peer) throws IOException {
        if (linked(peer)) return;
        synchronized (peer) {
            if (linked(peer)) return;
            String[] hosts = gateway != null && !gateway.equals(peer.host)
                ? new String[] { peer.host, gateway }
                : new String[] { peer.host };
            IOException last = null;
            for (String host : hosts) {
                if (host == null || host.isEmpty() || "0.0.0.0".equals(host)) continue;
                Socket socket = new Socket();
                try {
                    socket.connect(new InetSocketAddress(host, peer.port), 4000);
                    socket.setTcpNoDelay(true);
                    PrintWriter out = writer(socket);
                    out.println(helloLine());
                    out.flush();
                    peer.host = host;
                    peer.socket = socket;
                    peer.out = out;
                    Log.i(TAG, "linked " + peer.name + " via " + host + ":" + peer.port);
                    executor.execute(() -> readLoop(socket, peer));
                    emitState();
                    return;
                } catch (IOException e) {
                    last = e;
                    try { socket.close(); } catch (IOException ignored) {}
                }
            }
            throw last == null ? new IOException("No address") : last;
        }
    }

    private void readLoop(Socket socket, Peer known) {
        Peer peer = known;
        try {
            BufferedReader in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
            PrintWriter out = known != null && known.out != null ? known.out : writer(socket);
            if (known != null) {
                known.socket = socket;
                known.out = out;
            }
            String line;
            while ((line = in.readLine()) != null) {
                JSONObject msg;
                try { msg = new JSONObject(line); } catch (Exception ignored) { continue; }
                if ("hello".equals(msg.optString("type"))) {
                    peer = adopt(socket, out, msg, peer);
                    continue;
                }
                if (peer == null) continue;
                peer.seen = System.currentTimeMillis();
                onMessage(peer, msg);
            }
        } catch (Exception e) {
            Log.i(TAG, "socket closed " + e.getMessage());
        }
        if (peer != null && peer.socket == socket) {
            peer.socket = null;
            peer.out = null;
            emitState();
        }
        try { socket.close(); } catch (IOException ignored) {}
    }

    private Peer adopt(Socket socket, PrintWriter out, JSONObject hello, Peer known) {
        String id = hello.optString("id");
        if (id.isEmpty() || id.equals(myId)) return known;
        Peer peer = peers.get(id);
        if (peer == null) {
            String host = socket.getInetAddress() == null ? "" : socket.getInetAddress().getHostAddress();
            peer = remember(id, hello.optString("name", "Device"), host, hello.optInt("port"));
        } else {
            String name = hello.optString("name", "");
            if (!name.isEmpty()) peer.name = name;
            int port = hello.optInt("port", 0);
            if (port > 0) peer.port = port;
            peer.seen = System.currentTimeMillis();
        }
        peer.socket = socket;
        peer.out = out;
        applyIdentity(peer, hello);
        Log.i(TAG, "accepted " + peer.name);
        emitState();
        return peer;
    }

    private void onMessage(Peer peer, JSONObject msg) {
        try {
            String type = msg.optString("type");
            JSObject ev = new JSObject();
            ev.put("type", type);
            ev.put("peerId", peer.id);
            ev.put("mine", false);
            ev.put("name", peer.name);
            if ("chat".equals(type)) {
                ev.put("id", msg.optString("id"));
                ev.put("text", msg.optString("text"));
                ev.put("ts", msg.optLong("ts", System.currentTimeMillis()));
                emit(ev);
                if (!seenHere(peer)) notifyMessage(peer.name, msg.optString("text"));
                reply(peer, receipt(msg.optString("id"), seenHere(peer) ? "read" : "delivered"));
            } else if ("react".equals(type)) {
                ev.put("id", msg.optString("id"));
                ev.put("emoji", msg.optString("emoji", ""));
                emit(ev);
            } else if ("file-begin".equals(type)) {
                openIncoming(msg);
            } else if ("file-part".equals(type)) {
                writeIncoming(peer, msg);
            } else if ("file-end".equals(type)) {
                finishIncoming(peer, msg.optString("id"));
            } else if ("file".equals(type)) {
                ev.put("id", msg.optString("id"));
                ev.put("name", msg.optString("name", "file"));
                ev.put("mime", msg.optString("mime", "application/octet-stream"));
                ev.put("data", msg.optString("data"));
                ev.put("ts", msg.optLong("ts", System.currentTimeMillis()));
                emit(ev);
                if (!seenHere(peer)) notifyMessage(peer.name, "Sent a file");
                reply(peer, receipt(msg.optString("id"), seenHere(peer) ? "read" : "delivered"));
            } else if ("signal".equals(type)) {
                JSONObject data = msg.optJSONObject("data");
                if (data != null) ev.put("data", data);
                emit(ev);
            } else if ("call".equals(type)) {
                ev.put("kind", "voice");
                ev.put("phase", msg.optString("phase", "invite"));
                emit(ev);
                if ("invite".equals(msg.optString("phase")) && !foreground) {
                    notifyMessage(peer.name, "Voice call");
                }
            } else if ("receipt".equals(type)) {
                ev.put("id", msg.optString("id"));
                ev.put("state", msg.optString("state", "delivered"));
                emit(ev);
            } else if ("profile".equals(type)) {
                peer.about = msg.optString("about", "");
                emitState();
            } else if ("story".equals(type)) {
                peer.story = msg.optString("text", "");
                peer.storyTs = msg.optLong("ts", System.currentTimeMillis());
                ev.put("text", peer.story);
                ev.put("ts", peer.storyTs);
                emit(ev);
                emitState();
                if (!foreground) notifyMessage(peer.name, "New story");
            }
        } catch (Exception e) {
            Log.w(TAG, "message " + e.getMessage());
        }
    }

    private Peer remember(String id, String name, String host, int port) {
        Peer peer = peers.get(id);
        if (peer == null) {
            peer = new Peer();
            peer.id = id;
            peer.name = name == null || name.isEmpty() ? "Device" : name;
            peers.put(id, peer);
        } else if (name != null && !name.isEmpty()) {
            peer.name = name;
        }
        if (host != null && !host.isEmpty()) peer.host = host.replace("/", "");
        if (port > 0) peer.port = port;
        peer.seen = System.currentTimeMillis();
        return peer;
    }

    private void refreshNet() {
        try {
            WifiManager wifi = (WifiManager) app.getSystemService(Context.WIFI_SERVICE);
            if (wifi == null) return;
            DhcpInfo info = wifi.getDhcpInfo();
            if (info == null) return;
            gateway = dotted(info.gateway);
            String ip = dotted(info.ipAddress);
            if (ip != null) myHost = ip;
        } catch (Exception e) {
            Log.w(TAG, "dhcp " + e.getMessage());
        }
    }

    private static String dotted(int value) {
        if (value == 0) return null;
        return (value & 0xff) + "." + ((value >> 8) & 0xff) + "." + ((value >> 16) & 0xff) + "." + ((value >> 24) & 0xff);
    }

    private boolean linked(Peer peer) {
        return peer.socket != null && peer.socket.isConnected() && !peer.socket.isClosed();
    }

    private PrintWriter writer(Socket socket) throws IOException {
        return new PrintWriter(new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8), false);
    }

    private boolean seenHere(Peer peer) {
        return foreground && peer.id.equals(watching);
    }

    private void openIncoming(JSONObject msg) throws IOException {
        String id = msg.optString("id");
        if (id.isEmpty()) return;
        Incoming file = new Incoming();
        file.name = msg.optString("name", "file");
        file.mime = msg.optString("mime", "application/octet-stream");
        file.size = msg.optLong("size");
        file.ms = msg.optLong("ms");
        file.file = new File(app.getCacheDir(), "nexus-" + id);
        file.out = new FileOutputStream(file.file);
        incoming.put(id, file);
    }

    private void writeIncoming(Peer peer, JSONObject msg) throws Exception {
        Incoming file = incoming.get(msg.optString("id"));
        if (file == null || file.out == null) return;
        byte[] bytes = Base64.decode(msg.optString("data"), Base64.DEFAULT);
        file.out.write(bytes);
        file.got += bytes.length;
        JSObject ev = new JSObject();
        ev.put("type", "file-progress");
        ev.put("peerId", peer.id);
        ev.put("name", file.name);
        ev.put("sent", file.got);
        ev.put("size", file.size);
        ev.put("mine", false);
        emit(ev);
    }

    private void finishIncoming(Peer peer, String id) {
        Incoming file = incoming.remove(id);
        if (file == null) return;
        try {
            if (file.out != null) file.out.flush();
            String audio = null;
            if (file.mime != null && file.mime.startsWith("audio/") && file.file.length() <= 12L * 1024L * 1024L) {
                audio = Base64.encodeToString(readFully(file.file), Base64.NO_WRAP);
            }
            String saved = publish(file);
            JSObject ev = new JSObject();
            ev.put("type", "file");
            ev.put("peerId", peer.id);
            ev.put("id", id);
            ev.put("name", file.name);
            ev.put("mime", file.mime);
            ev.put("size", file.size);
            ev.put("ms", file.ms);
            ev.put("saved", saved);
            if (audio != null) ev.put("data", audio);
            ev.put("mine", false);
            ev.put("ts", System.currentTimeMillis());
            emit(ev);
            String label = file.mime != null && file.mime.startsWith("audio/") ? "Voice message" : "Sent " + file.name;
            if (!seenHere(peer)) notifyMessage(peer.name, label);
            reply(peer, receipt(id, seenHere(peer) ? "read" : "delivered"));
        } catch (Exception e) {
            Log.w(TAG, "save " + e.getMessage());
        }
    }

    private String publish(Incoming file) throws IOException {
        file.out.flush();
        file.out.close();
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, file.name);
            values.put(MediaStore.Downloads.MIME_TYPE, file.mime);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = app.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IOException("Downloads unavailable");
            try (OutputStream os = app.getContentResolver().openOutputStream(uri);
                 InputStream in = new FileInputStream(file.file)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) >= 0) {
                    if (os != null) os.write(buf, 0, n);
                }
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            app.getContentResolver().update(uri, values, null, null);
            file.file.delete();
            return "Downloads";
        }
        return file.file.getAbsolutePath();
    }

    private JSObject meJson() {
        JSObject me = new JSObject();
        try {
            me.put("id", myId);
            me.put("name", myName);
            me.put("about", myAbout);
            if (storyFresh(myStoryTs)) {
                me.put("story", myStory);
                me.put("storyTs", myStoryTs);
            }
            me.put("host", myHost == null ? "" : myHost);
            me.put("port", tcpPort);
        } catch (Exception ignored) {}
        return me;
    }

    private JSArray peerArray() {
        JSArray arr = new JSArray();
        long now = System.currentTimeMillis();
        for (Peer peer : peers.values()) {
            if (now - peer.seen > 7000 && !linked(peer)) continue;
            JSObject obj = new JSObject();
            try {
                obj.put("id", peer.id);
                obj.put("name", peer.name);
                obj.put("host", peer.host == null ? "" : peer.host);
                obj.put("port", peer.port);
                obj.put("linked", linked(peer));
                obj.put("about", peer.about == null ? "" : peer.about);
                if (storyFresh(peer.storyTs)) {
                    obj.put("story", peer.story);
                    obj.put("storyTs", peer.storyTs);
                }
                arr.put(obj);
            } catch (Exception ignored) {}
        }
        return arr;
    }

    private void emitState() {
        JSObject ev = new JSObject();
        try {
            ev.put("type", "state");
            ev.put("me", meJson());
            ev.put("peers", peerArray());
        } catch (Exception ignored) {}
        emit(ev);
    }

    private void emit(JSObject ev) {
        String type = ev.getString("type");
        if ("chat".equals(type) || "file".equals(type) || "react".equals(type) || "receipt".equals(type) || "story".equals(type)) {
            synchronized (backlog) {
                backlog.add(ev.toString());
                while (backlog.size() > 300) backlog.remove(0);
            }
        }
        NexusLanPlugin current = ui;
        if (current != null) current.notifyListeners("lan", ev);
    }

    private void replay() {
        NexusLanPlugin current = ui;
        if (current == null) return;
        List<String> copy;
        synchronized (backlog) { copy = new ArrayList<>(backlog); }
        for (String line : copy) {
            try { current.notifyListeners("lan", new JSObject(line)); } catch (Exception ignored) {}
        }
    }

    private static byte[] readFully(File file) throws IOException {
        try (InputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) >= 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    private void askNotifyPermission() {
        if (Build.VERSION.SDK_INT < 33) return;
        Context ctx = ui != null && ui.getActivity() != null ? ui.getContext() : app;
        if (ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
        if (getActivity() == null) return;
        ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 4401);
    }

    private void notifyMessage(String title, String body) {
        if (foreground) return;
        Context ctx = app;
        if (ctx == null) return;
        if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel("nexus") == null) {
            NotificationChannel channel = new NotificationChannel("nexus", "Messages", NotificationManager.IMPORTANCE_HIGH);
            nm.createNotificationChannel(channel);
        }
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
            ctx, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(ctx, "nexus")
            .setSmallIcon(R.drawable.ic_stat_nexus)
            .setContentTitle(title)
            .setContentText(body)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build();
        nm.notify((int) (System.currentTimeMillis() & 0x7fffffff), notification);
    }
}
