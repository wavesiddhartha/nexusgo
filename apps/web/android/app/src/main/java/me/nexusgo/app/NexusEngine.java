package me.nexusgo.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Same-Wi-Fi engine. UDP beacons on 47821, then a direct TCP socket.
 * No cloud signaling. Identity is an on-device P-256 key; see NexusCrypto.
 */
public final class NexusEngine {

    private static final String TAG = "NexusLan";
    static final int DISCOVERY = 47821;
    private static final long ONLINE_MS = 8_000L;
    private static final int HISTORY_CAP = 500;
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

    private static final ExecutorService executor = Executors.newCachedThreadPool();
    private static final Map<String, Peer> peers = new ConcurrentHashMap<>();
    private static final Map<String, Incoming> incoming = new ConcurrentHashMap<>();
    private static final List<JSONObject> history = new ArrayList<>();
    private static final List<JSONObject> outbox = new ArrayList<>();

    private static Context app;
    private static volatile boolean started;
    private static volatile boolean running;
    private static volatile boolean foreground = true;
    private static String watching = "";
    private static String myId = "";
    private static String myName = "";
    private static String myAbout = "";
    private static String myPub = "";
    private static String myPriv = "";
    private static PrivateKey privateKey;
    private static int myRev = 1;
    private static long mySeq = 1;
    private static int seqSaves;
    private static int tcpPort;
    private static String myHost = "";
    private static final List<String> broadcasts = new ArrayList<>();
    private static ServerSocket server;
    private static DatagramSocket udp;
    private static WifiManager.MulticastLock multicastLock;
    private static PowerManager.WakeLock wakeLock;
    private static int transfers;

    private static final class Peer {
        String id;
        String name = "";
        String pub = "";
        int rev;
        long seq;
        String host = "";
        int port;
        long seen;
        long noticed;
        long lastDial;
        String about = "";
        boolean verified;
        boolean online;
        boolean dialing;
        Link link;
    }

    private static final class Link {
        final Socket socket;
        final java.io.PrintWriter out;
        final String nonce = randomHex(16);
        Peer peer;
        boolean initiator;
        boolean helloSent;
        boolean proved;
        String waitingProof;
        boolean yielded;

        Link(Socket socket, java.io.PrintWriter out) {
            this.socket = socket;
            this.out = out;
        }
    }

    private static final class Incoming {
        String name;
        String mime;
        long size;
        long ms;
        long have;
        File file;
        FileOutputStream out;
    }

    private NexusEngine() {}

    static synchronized void start(Context context) {
        if (started) return;
        started = true;
        running = true;
        app = context.getApplicationContext();
        loadIdentity();
        loadPeers();
        loadHistory();
        loadOutbox();
        channels();
        PowerManager pm = (PowerManager) app.getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexusgo:transfer");
            wakeLock.setReferenceCounted(true);
        }
        executor.execute(NexusEngine::startTcp);
        executor.execute(NexusEngine::startUdp);
        Log.i(TAG, "identity " + myName + " " + myId);
    }

    static void setForeground(boolean value) { foreground = value; }

    static void setWatching(String peerId) {
        watching = peerId == null ? "" : peerId;
    }

    static JSObject getState() {
        JSObject ret = stateEvent();
        ret.put("history", historyArray());
        return ret;
    }

    static void rename(String raw) throws Exception {
        String name = NexusCrypto.cleanName(raw);
        if (name.isEmpty()) throw new IllegalArgumentException("Use 1–24 characters");
        if (name.equals(myName)) return;
        myName = name;
        myRev += 1;
        saveIdentity(true);
        JSONObject msg = new JSONObject();
        msg.put("type", "rename");
        msg.put("name", myName);
        msg.put("rev", myRev);
        msg.put("from", myId);
        for (Peer peer : peers.values()) {
            if (!authed(peer)) continue;
            write(peer.link, msg);
        }
        emitState();
    }

    static void profile(String about) {
        if (about == null) about = "";
        about = about.trim();
        if (about.length() > 80) about = about.substring(0, 80);
        myAbout = about;
        saveIdentity(true);
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "profile");
            msg.put("about", myAbout);
            msg.put("name", myName);
            msg.put("from", myId);
            for (Peer peer : peers.values()) if (authed(peer)) write(peer.link, msg);
        } catch (Exception e) {
            Log.w(TAG, "profile " + e.getMessage());
        }
        emitState();
    }

    static void erase() {
        myAbout = "";
        synchronized (history) { history.clear(); }
        synchronized (outbox) { outbox.clear(); }
        synchronized (incoming) {
            for (Incoming file : incoming.values()) closeIncoming(file, true);
            incoming.clear();
        }
        saveIdentity(true);
        saveHistory();
        saveOutbox();
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "profile");
            msg.put("about", "");
            msg.put("name", myName);
            msg.put("from", myId);
            for (Peer peer : peers.values()) if (authed(peer)) write(peer.link, msg);
        } catch (Exception ignored) {}
        emitState();
    }

    static void receipt(String peerId, String id) throws Exception {
        Peer peer = peers.get(peerId);
        if (peer == null || !authed(peer)) return;
        write(peer.link, receiptJson(id, "read"));
        markOneSeen(peerId, id);
    }

    static void markSeen(String peerId) {
        if (peerId == null) return;
        List<String> ids = new ArrayList<>();
        synchronized (history) {
            for (JSONObject ev : history) {
                if (!peerId.equals(ev.optString("peerId")) || ev.optBoolean("mine")) continue;
                if (!ev.optBoolean("seen") && ev.has("id")) ids.add(ev.optString("id"));
                try { ev.put("seen", true); } catch (Exception ignored) {}
            }
        }
        saveHistory();
        Peer peer = peers.get(peerId);
        if (peer != null && authed(peer)) {
            for (String id : ids) {
                try { write(peer.link, receiptJson(id, "read")); } catch (Exception ignored) {}
            }
        }
    }

    static void typing(String peerId, boolean on) {
        Peer peer = peers.get(peerId);
        if (peer == null || !authed(peer)) return;
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "typing");
            msg.put("on", on);
            write(peer.link, msg);
        } catch (Exception ignored) {}
    }

    static void react(String peerId, String id, String emoji) throws Exception {
        Peer peer = requireKnown(peerId);
        JSONObject msg = new JSONObject();
        msg.put("type", "react");
        msg.put("id", id);
        msg.put("emoji", emoji == null ? "" : emoji);
        msg.put("from", myId);
        deliver(peer, msg, false);
        applyReaction(id, emoji == null ? "" : emoji, true);
        JSObject ev = new JSObject();
        ev.put("type", "react");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("emoji", emoji == null ? "" : emoji);
        ev.put("mine", true);
        emit(ev);
    }

    static void deleteMessage(String peerId, String id) throws Exception {
        if (id == null || id.isEmpty()) return;
        removeHistory(id);
        JSObject ev = new JSObject();
        ev.put("type", "delete");
        ev.put("peerId", peerId == null ? "" : peerId);
        ev.put("id", id);
        emit(ev);
        Peer peer = peers.get(peerId);
        if (peer != null && authed(peer)) {
            JSONObject msg = new JSONObject();
            msg.put("type", "delete");
            msg.put("id", id);
            write(peer.link, msg);
        }
    }

    static void sendChat(String peerId, String text) throws Exception {
        if (text == null || text.trim().isEmpty()) throw new IllegalArgumentException("Nothing to send");
        Peer peer = requireKnown(peerId);
        String id = shortId();
        long ts = System.currentTimeMillis();
        JSONObject msg = new JSONObject();
        msg.put("type", "chat");
        msg.put("id", id);
        msg.put("text", text);
        msg.put("from", myId);
        msg.put("name", myName);
        msg.put("ts", ts);
        boolean sent = deliver(peer, msg, true);
        JSObject ev = eventOf(msg, peerId, true);
        ev.put("receipt", sent ? "sent" : "queued");
        ev.put("seen", true);
        record(ev);
        emit(ev);
    }

    static void fileBegin(String peerId, String id, String name, String mime, long size, long ms) throws Exception {
        Peer peer = requireLinked(peerId);
        JSONObject msg = new JSONObject();
        msg.put("type", "file-begin");
        msg.put("id", id);
        msg.put("name", name);
        msg.put("mime", mime == null ? "application/octet-stream" : mime);
        msg.put("size", size);
        msg.put("ms", ms);
        msg.put("from", myId);
        write(peer.link, msg);
        holdWake(true);
    }

    static void filePart(String peerId, String id, String data) throws Exception {
        Peer peer = requireLinked(peerId);
        JSONObject msg = new JSONObject();
        msg.put("type", "file-part");
        msg.put("id", id);
        msg.put("data", data);
        msg.put("from", myId);
        write(peer.link, msg);
    }

    static void fileEnd(String peerId, String id, String name, String mime, long size, long ms, String thumb, String data) throws Exception {
        Peer peer = requireLinked(peerId);
        JSONObject msg = new JSONObject();
        msg.put("type", "file-end");
        msg.put("id", id);
        msg.put("name", name);
        msg.put("mime", mime == null ? "application/octet-stream" : mime);
        msg.put("size", size);
        msg.put("ms", ms);
        msg.put("from", myId);
        write(peer.link, msg);
        holdWake(false);
        JSObject ev = new JSObject();
        ev.put("type", "file");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("name", name);
        ev.put("mime", mime == null ? "application/octet-stream" : mime);
        ev.put("size", size);
        ev.put("ms", ms);
        ev.put("mine", true);
        ev.put("receipt", "sent");
        ev.put("seen", true);
        ev.put("ts", System.currentTimeMillis());
        if (thumb != null && thumb.length() < 120_000) ev.put("thumb", thumb);
        if (data != null && data.length() < 2_000_000) ev.put("data", data);
        record(ev);
        emit(ev);
    }

    static void fileCancel(String peerId, String id) {
        holdWake(false);
        Incoming file = incoming.remove(id);
        if (file != null) closeIncoming(file, true);
        Peer peer = peers.get(peerId);
        if (peer != null && authed(peer)) {
            try {
                JSONObject msg = new JSONObject();
                msg.put("type", "file-cancel");
                msg.put("id", id);
                write(peer.link, msg);
            } catch (Exception ignored) {}
        }
        JSObject ev = new JSObject();
        ev.put("type", "file-cancelled");
        ev.put("peerId", peerId == null ? "" : peerId);
        ev.put("id", id);
        emit(ev);
    }

    static void pair(String id, String host, int port) {
        if (id == null || id.equals(myId) || host == null || port <= 0) return;
        Peer peer = peers.get(id);
        if (peer == null) {
            peer = new Peer();
            peer.id = id;
            peers.put(id, peer);
        }
        peer.host = host;
        peer.port = port;
        peer.online = true;
        peer.seen = System.currentTimeMillis();
        tryLink(peer);
    }

    private static void startTcp() {
        while (running) {
            try {
                ServerSocket ss = new ServerSocket();
                ss.setReuseAddress(true);
                ss.bind(new InetSocketAddress(tcpPortBound(), 0));
                server = ss;
                tcpPort = ss.getLocalPort();
                Log.i(TAG, "tcp " + tcpPort);
                emitState();
                while (running) {
                    Socket socket = ss.accept();
                    socket.setTcpNoDelay(true);
                    executor.execute(() -> readLoop(socket, false));
                }
            } catch (Exception e) {
                if (running) Log.w(TAG, "tcp " + e.getMessage());
                sleep(1000);
            }
        }
    }

    private static InetAddress tcpPortBound() throws Exception {
        return InetAddress.getByName("0.0.0.0");
    }

    private static void startUdp() {
        while (running) {
            try {
                WifiManager wifi = (WifiManager) app.getSystemService(Context.WIFI_SERVICE);
                if (wifi != null && multicastLock == null) {
                    multicastLock = wifi.createMulticastLock("nexusgo");
                    multicastLock.setReferenceCounted(false);
                    multicastLock.acquire();
                }
                DatagramSocket socket = new DatagramSocket(null);
                socket.setReuseAddress(true);
                socket.setBroadcast(true);
                socket.bind(new InetSocketAddress(InetAddress.getByName("0.0.0.0"), DISCOVERY));
                udp = socket;
                Log.i(TAG, "udp " + DISCOVERY);
                executor.execute(NexusEngine::beacon);
                byte[] buf = new byte[4096];
                while (running) {
                    DatagramPacket packet = new DatagramPacket(buf, buf.length);
                    socket.receive(packet);
                    String text = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
                    JSONObject msg;
                    try { msg = new JSONObject(text); } catch (Exception ignored) { continue; }
                    if (!verifyBeacon(msg)) continue;
                    String host = packet.getAddress() == null ? "" : packet.getAddress().getHostAddress();
                    if (host == null) host = "";
                    host = host.replace("/", "");
                    Peer peer = acceptBeacon(msg, host);
                    if (peer != null) considerDial(peer);
                }
            } catch (Exception e) {
                if (running) Log.w(TAG, "udp " + e.getMessage());
                sleep(1000);
            }
        }
    }

    private static void beacon() {
        while (running) {
            try {
                refreshNet();
                if (tcpPort > 0 && udp != null) {
                    mySeq += 1;
                    seqSaves += 1;
                    if (seqSaves >= 10) {
                        seqSaves = 0;
                        saveIdentity(false);
                    }
                    byte[] data = beaconBytes(true);
                    sendTo(data, "255.255.255.255");
                    for (String host : snapshotBroadcasts()) sendTo(data, host);
                }
                long now = System.currentTimeMillis();
                boolean changed = false;
                for (Peer peer : peers.values()) {
                    boolean online = authed(peer) || (peer.verified && now - peer.seen < ONLINE_MS);
                    if (peer.online != online) {
                        peer.online = online;
                        if (!online) peer.noticed = 0;
                        changed = true;
                    }
                }
                if (changed) emitState();
                sleep(2000);
            } catch (Exception e) {
                Log.w(TAG, "beacon " + e.getMessage());
                sleep(2000);
            }
        }
    }

    private static void considerDial(Peer peer) {
        if (tcpPort <= 0 || authed(peer) || peer.host == null || peer.host.isEmpty() || peer.port <= 0) return;
        // The lower device id opens the socket. One direction avoids two links tearing each other down.
        if (myId.compareTo(peer.id) > 0) return;
        tryLink(peer);
    }

    private static void tryLink(Peer peer) {
        if (peer == null || authed(peer)) return;
        long now = System.currentTimeMillis();
        if (now - peer.lastDial < 2000) return;
        peer.lastDial = now;
        executor.execute(() -> {
            try { ensureLink(peer); } catch (Exception e) {
                Log.i(TAG, "link " + peer.name + " " + e.getMessage());
            }
        });
    }

    private static void ensureLink(Peer peer) throws Exception {
        if (authed(peer)) return;
        synchronized (peer) {
            if (authed(peer) || peer.dialing) return;
            if (peer.host == null || peer.host.isEmpty() || peer.port <= 0) throw new java.io.IOException("No address");
            peer.dialing = true;
        }
        Socket socket = new Socket();
        try {
            socket.connect(new InetSocketAddress(peer.host, peer.port), 4000);
            socket.setTcpNoDelay(true);
        } catch (Exception e) {
            peer.dialing = false;
            try { socket.close(); } catch (Exception ignored) {}
            throw e;
        }
        executor.execute(() -> {
            try { readLoop(socket, true); }
            finally { peer.dialing = false; }
        });
    }

    private static void readLoop(Socket socket, boolean initiator) {
        Link link = null;
        try {
            java.io.BufferedReader in = new java.io.BufferedReader(
                new java.io.InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
            java.io.PrintWriter out = writer(socket);
            link = new Link(socket, out);
            link.initiator = initiator;
            if (initiator) sendHello(link);
            String line;
            while ((line = in.readLine()) != null) {
                JSONObject msg;
                try { msg = new JSONObject(line); } catch (Exception ignored) { continue; }
                String type = msg.optString("type");
                if ("hello".equals(type)) {
                    onHello(link, msg);
                    continue;
                }
                if ("proof".equals(type)) {
                    onProof(link, msg);
                    continue;
                }
                if (link.peer == null || !link.proved) continue;
                link.peer.seen = System.currentTimeMillis();
                link.peer.online = true;
                onMessage(link.peer, msg);
            }
        } catch (Exception e) {
            Log.i(TAG, "socket closed " + e.getMessage());
        }
        if (link != null && link.peer != null && link.peer.link == link) {
            link.peer.link = null;
            link.peer.online = false;
            emitState();
        }
        try { socket.close(); } catch (Exception ignored) {}
    }

    private static void sendHello(Link link) throws Exception {
        if (link.helloSent || tcpPort <= 0) return;
        JSONObject hello = new JSONObject();
        hello.put("type", "hello");
        hello.put("v", 2);
        hello.put("id", myId);
        hello.put("name", myName);
        hello.put("rev", myRev);
        hello.put("port", tcpPort);
        hello.put("pub", myPub);
        hello.put("nonce", link.nonce);
        if (!myAbout.isEmpty()) hello.put("about", myAbout);
        String payload = NexusCrypto.helloPayload(myId, myName, myRev, tcpPort, link.nonce);
        hello.put("sig", NexusCrypto.sign(privateKey, payload));
        write(link, hello);
        link.helloSent = true;
    }

    private static void onHello(Link link, JSONObject msg) throws Exception {
        if (!verifyHello(msg)) {
            Log.w(TAG, "rejected hello");
            return;
        }
        String id = msg.optString("id");
        if (id.equals(myId)) return;
        Peer peer = peers.get(id);
        if (peer == null) {
            peer = new Peer();
            peer.id = id;
            peers.put(id, peer);
        }
        if (peer.verified && peer.pub != null && !peer.pub.isEmpty() && !peer.pub.equals(msg.optString("pub"))) {
            Log.w(TAG, "impersonation blocked " + id);
            return;
        }
        String previous = peer.name;
        int previousRev = peer.rev;
        peer.pub = msg.optString("pub");
        peer.verified = true;
        peer.host = socketHost(link.socket, peer.host);
        int port = msg.optInt("port");
        if (port > 0) peer.port = port;
        peer.seen = System.currentTimeMillis();
        peer.online = true;
        applyRev(peer, msg.optString("name"), msg.optInt("rev"), previous, previousRev);
        if (!msg.optString("about").isEmpty()) peer.about = msg.optString("about");
        link.peer = peer;
        if (!link.helloSent) sendHello(link);
        JSONObject proof = new JSONObject();
        proof.put("type", "proof");
        proof.put("sig", NexusCrypto.sign(privateKey, NexusCrypto.proofPayload(myId, msg.optString("nonce"))));
        write(link, proof);
        if (link.waitingProof != null) onProof(link, new JSONObject().put("type", "proof").put("sig", link.waitingProof));
        savePeers();
        emitState();
    }

    private static void onProof(Link link, JSONObject msg) throws Exception {
        if (link.peer == null || link.peer.pub == null || link.peer.pub.isEmpty()) {
            link.waitingProof = msg.optString("sig");
            return;
        }
        if (link.proved) return;
        boolean ok = NexusCrypto.verify(
            NexusCrypto.publicKey(link.peer.pub),
            NexusCrypto.proofPayload(link.peer.id, link.nonce),
            msg.optString("sig"));
        if (!ok) {
            Log.w(TAG, "bad proof " + link.peer.id);
            try { link.socket.close(); } catch (Exception ignored) {}
            return;
        }
        link.proved = true;
        boolean iAmLower = myId.compareTo(link.peer.id) < 0;
        Link current = link.peer.link;
        if (current != null && current != link && current.proved && !current.yielded) {
            boolean mineShouldLive = link.initiator == iAmLower;
            boolean currentShouldLive = current.initiator == iAmLower;
            if (currentShouldLive && !mineShouldLive) {
                link.yielded = true;
                try { link.socket.close(); } catch (Exception ignored) {}
                return;
            }
            current.yielded = true;
            try { current.socket.close(); } catch (Exception ignored) {}
        }
        link.peer.link = link;
        link.peer.online = true;
        Log.i(TAG, "linked " + link.peer.name);
        flush(link.peer);
        emitState();
    }

    private static void onMessage(Peer peer, JSONObject msg) {
        try {
            String type = msg.optString("type");
            if ("rename".equals(type)) {
                String previous = peer.name;
                applyRev(peer, msg.optString("name"), msg.optInt("rev"), previous, peer.rev);
                savePeers();
                emitState();
                return;
            }
            if ("profile".equals(type)) {
                peer.about = msg.optString("about", "");
                savePeers();
                emitState();
                return;
            }
            if ("typing".equals(type)) {
                JSObject ev = new JSObject();
                ev.put("type", "typing");
                ev.put("peerId", peer.id);
                ev.put("on", msg.optBoolean("on", true));
                ev.put("name", peer.name);
                emit(ev);
                return;
            }
            if ("receipt".equals(type)) {
                String id = msg.optString("id");
                String state = "read".equals(msg.optString("state")) ? "read" : "delivered";
                updateReceipt(peer.id, id, state);
                JSObject ev = new JSObject();
                ev.put("type", "receipt");
                ev.put("peerId", peer.id);
                ev.put("id", id);
                ev.put("state", state);
                emit(ev);
                return;
            }
            if ("react".equals(type)) {
                applyReaction(msg.optString("id"), msg.optString("emoji", ""), false);
                JSObject ev = new JSObject();
                ev.put("type", "react");
                ev.put("peerId", peer.id);
                ev.put("id", msg.optString("id"));
                ev.put("emoji", msg.optString("emoji", ""));
                ev.put("mine", false);
                emit(ev);
                return;
            }
            if ("delete".equals(type)) {
                removeHistory(msg.optString("id"));
                JSObject ev = new JSObject();
                ev.put("type", "delete");
                ev.put("peerId", peer.id);
                ev.put("id", msg.optString("id"));
                emit(ev);
                return;
            }
            if ("chat".equals(type)) {
                if (duplicate(msg.optString("id"))) return;
                boolean here = seenHere(peer);
                JSObject ev = eventOf(msg, peer.id, false);
                ev.put("seen", here);
                ev.put("name", peer.name);
                record(ev);
                emit(ev);
                if (!here) notifyMessage(peer, msg.optString("text"), false);
                write(peer.link, receiptJson(msg.optString("id"), here ? "read" : "delivered"));
                return;
            }
            if ("file-begin".equals(type)) {
                openIncoming(peer, msg);
                return;
            }
            if ("file-part".equals(type)) {
                writeIncoming(peer, msg);
                return;
            }
            if ("file-end".equals(type)) {
                finishIncoming(peer, msg.optString("id"));
                return;
            }
            if ("file-cancel".equals(type)) {
                Incoming file = incoming.remove(msg.optString("id"));
                if (file != null) closeIncoming(file, true);
                JSObject ev = new JSObject();
                ev.put("type", "file-cancelled");
                ev.put("peerId", peer.id);
                ev.put("id", msg.optString("id"));
                emit(ev);
                holdWake(false);
                return;
            }
            if ("file-offset".equals(type)) {
                JSObject ev = new JSObject();
                ev.put("type", "file-offset");
                ev.put("peerId", peer.id);
                ev.put("id", msg.optString("id"));
                ev.put("sent", msg.optLong("offset"));
                emit(ev);
            }
        } catch (Exception e) {
            Log.w(TAG, "message " + e.getMessage());
        }
    }

    private static void openIncoming(Peer peer, JSONObject msg) throws Exception {
        String id = safeId(msg.optString("id"));
        if (id.isEmpty()) return;
        Incoming file = new Incoming();
        file.name = msg.optString("name", "file");
        file.mime = msg.optString("mime", "application/octet-stream");
        file.size = msg.optLong("size");
        file.ms = msg.optLong("ms");
        file.file = new File(app.getCacheDir(), "nx-" + id);
        File meta = new File(app.getCacheDir(), "nx-" + id + ".meta");
        if (meta.exists() && file.file.exists()) {
            try {
                JSONObject old = new JSONObject(readText(meta));
                if (old.optLong("size") == file.size && file.name.equals(old.optString("name"))) {
                    file.have = file.file.length();
                }
            } catch (Exception ignored) {}
        }
        if (file.have == 0 && file.file.exists()) file.file.delete();
        JSONObject side = new JSONObject();
        side.put("name", file.name);
        side.put("size", file.size);
        side.put("mime", file.mime);
        writeText(meta, side.toString());
        incoming.put(id, file);
        holdWake(true);
        JSONObject offset = new JSONObject();
        offset.put("type", "file-offset");
        offset.put("id", msg.optString("id"));
        offset.put("offset", file.have);
        write(peer.link, offset);
        JSObject ev = new JSObject();
        ev.put("type", "file-progress");
        ev.put("peerId", peer.id);
        ev.put("id", msg.optString("id"));
        ev.put("name", file.name);
        ev.put("sent", file.have);
        ev.put("size", file.size);
        ev.put("mine", false);
        emit(ev);
    }

    private static void writeIncoming(Peer peer, JSONObject msg) throws Exception {
        Incoming file = incoming.get(safeId(msg.optString("id")));
        if (file == null) return;
        if (file.out == null) file.out = new FileOutputStream(file.file, file.have > 0);
        byte[] bytes = java.util.Base64.getDecoder().decode(msg.optString("data"));
        file.out.write(bytes);
        file.have += bytes.length;
        if (file.have == bytes.length || file.have % (256 * 1024) < bytes.length) {
            JSObject ev = new JSObject();
            ev.put("type", "file-progress");
            ev.put("peerId", peer.id);
            ev.put("id", msg.optString("id"));
            ev.put("name", file.name);
            ev.put("sent", file.have);
            ev.put("size", file.size);
            ev.put("mine", false);
            emit(ev);
        }
    }

    private static void finishIncoming(Peer peer, String rawId) {
        String id = safeId(rawId);
        Incoming file = incoming.remove(id);
        if (file == null) return;
        holdWake(false);
        try {
            if (file.out != null) {
                file.out.flush();
                file.out.close();
                file.out = null;
            }
            new File(app.getCacheDir(), "nx-" + id + ".meta").delete();
            String audio = null;
            if (file.mime != null && file.mime.startsWith("audio/") && file.file.length() <= 8L * 1024L * 1024L) {
                audio = java.util.Base64.getEncoder().encodeToString(readFully(file.file));
            }
            String thumb = thumbnail(file.file, file.mime);
            String saved = publish(file);
            if (duplicate(rawId)) return;
            boolean here = seenHere(peer);
            JSObject ev = new JSObject();
            ev.put("type", "file");
            ev.put("peerId", peer.id);
            ev.put("id", rawId);
            ev.put("name", file.name);
            ev.put("mime", file.mime);
            ev.put("size", file.size > 0 ? file.size : file.file.length());
            ev.put("ms", file.ms);
            ev.put("saved", saved);
            if (thumb != null) ev.put("thumb", thumb);
            if (audio != null) ev.put("data", audio);
            ev.put("mine", false);
            ev.put("seen", here);
            ev.put("ts", System.currentTimeMillis());
            ev.put("name", file.name);
            record(ev);
            emit(ev);
            String label = file.mime != null && file.mime.startsWith("audio/") ? "Voice message" : file.name;
            if (!here) notifyMessage(peer, label, file.mime == null || !file.mime.startsWith("audio/"));
            write(peer.link, receiptJson(rawId, here ? "read" : "delivered"));
        } catch (Exception e) {
            Log.w(TAG, "save " + e.getMessage());
        }
    }

    private static boolean deliver(Peer peer, JSONObject msg, boolean queue) throws Exception {
        if (authed(peer) || (peer.online && awaitLink(peer))) {
            try {
                write(peer.link, msg);
                return true;
            } catch (Exception e) {
                if (!queue) throw e;
            }
        }
        if (!queue) throw new java.io.IOException("Not linked");
        JSONObject item = new JSONObject();
        item.put("peerId", peer.id);
        item.put("id", msg.optString("id"));
        item.put("payload", msg);
        synchronized (outbox) { outbox.add(item); }
        saveOutbox();
        tryLink(peer);
        return false;
    }

    private static void flush(Peer peer) {
        List<JSONObject> due = new ArrayList<>();
        synchronized (outbox) {
            Iterator<JSONObject> it = outbox.iterator();
            while (it.hasNext()) {
                JSONObject item = it.next();
                if (peer.id.equals(item.optString("peerId"))) {
                    due.add(item);
                    it.remove();
                }
            }
        }
        for (JSONObject item : due) {
            try {
                write(peer.link, item.getJSONObject("payload"));
                updateReceipt(peer.id, item.optString("id"), "sent");
                JSObject ev = new JSObject();
                ev.put("type", "receipt");
                ev.put("peerId", peer.id);
                ev.put("id", item.optString("id"));
                ev.put("state", "sent");
                emit(ev);
            } catch (Exception e) {
                synchronized (outbox) { outbox.add(item); }
                break;
            }
        }
        saveOutbox();
    }

    private static boolean verifyBeacon(JSONObject msg) {
        try {
            if (msg.optInt("v") != 2) return false;
            String id = msg.optString("id");
            String name = msg.optString("name");
            String pub = msg.optString("pub");
            int rev = msg.optInt("rev");
            int port = msg.optInt("port");
            long seq = msg.optLong("seq");
            if (id.equals(myId) || !id.matches("[0-9a-f]{16}")) return false;
            if (!NexusCrypto.deviceId(NexusCrypto.b64d(pub)).equals(id)) return false;
            if (name.isEmpty() || !name.equals(NexusCrypto.cleanName(name)) || rev < 1 || port < 1 || seq < 1) return false;
            String payload = NexusCrypto.beaconPayload(id, name, rev, port, seq);
            return NexusCrypto.verify(NexusCrypto.publicKey(pub), payload, msg.optString("sig"));
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean verifyHello(JSONObject msg) {
        try {
            if (msg.optInt("v") != 2) return false;
            String id = msg.optString("id");
            String name = msg.optString("name");
            String pub = msg.optString("pub");
            String nonce = msg.optString("nonce");
            int rev = msg.optInt("rev");
            int port = msg.optInt("port");
            if (!id.matches("[0-9a-f]{16}") || !NexusCrypto.deviceId(NexusCrypto.b64d(pub)).equals(id)) return false;
            if (name.isEmpty() || !name.equals(NexusCrypto.cleanName(name)) || rev < 1 || port < 1) return false;
            if (!nonce.matches("[0-9a-f]{32}")) return false;
            String payload = NexusCrypto.helloPayload(id, name, rev, port, nonce);
            return NexusCrypto.verify(NexusCrypto.publicKey(pub), payload, msg.optString("sig"));
        } catch (Exception e) {
            return false;
        }
    }

    private static Peer acceptBeacon(JSONObject msg, String host) throws Exception {
        String id = msg.optString("id");
        String pub = msg.optString("pub");
        Peer peer = peers.get(id);
        if (peer != null && peer.verified && peer.pub != null && !peer.pub.isEmpty() && !peer.pub.equals(pub)) {
            Log.w(TAG, "impersonation blocked " + id);
            return null;
        }
        if (peer == null) {
            peer = new Peer();
            peer.id = id;
            peers.put(id, peer);
        }
        long seq = msg.optLong("seq");
        if (peer.seq > 0 && seq < peer.seq) return null;
        if (peer.seq > 0 && seq == peer.seq && peer.host != null && !peer.host.isEmpty()
            && !peer.host.equals(host) && System.currentTimeMillis() - peer.seen < 6000) {
            return null;
        }
        String previous = peer.name;
        int previousRev = peer.rev;
        peer.pub = pub;
        peer.verified = true;
        peer.seq = seq;
        peer.host = host;
        peer.port = msg.optInt("port");
        peer.seen = System.currentTimeMillis();
        peer.online = true;
        applyRev(peer, msg.optString("name"), msg.optInt("rev"), previous, previousRev);
        savePeers();
        emitState();
        return peer;
    }

    private static void applyRev(Peer peer, String name, int rev, String previous, int previousRev) {
        if (name == null || name.isEmpty() || rev < 1) return;
        if (peer.rev > 0 && rev < peer.rev) return;
        if (peer.rev > 0 && rev == peer.rev && peer.name != null && !peer.name.isEmpty() && !peer.name.equals(name)) return;
        boolean renamed = previous != null && !previous.isEmpty() && !previous.equals(name) && rev > previousRev;
        peer.name = name;
        peer.rev = rev;
        if (renamed) {
            JSObject ev = new JSObject();
            ev.put("type", "system");
            ev.put("peerId", peer.id);
            ev.put("id", "sys-" + peer.id + "-" + rev);
            ev.put("text", previous + " is now " + name);
            ev.put("ts", System.currentTimeMillis());
            ev.put("mine", false);
            ev.put("seen", true);
            if (!duplicate(ev.getString("id"))) {
                record(ev);
                emit(ev);
            }
        }
    }

    private static Peer requireKnown(String peerId) {
        Peer peer = peers.get(peerId);
        if (peer == null || !peer.verified) throw new IllegalArgumentException("That phone isn't on this Wi-Fi yet");
        return peer;
    }

    private static Peer requireLinked(String peerId) throws Exception {
        Peer peer = requireKnown(peerId);
        if (!awaitLink(peer)) throw new java.io.IOException("Not linked");
        return peer;
    }

    private static boolean awaitLink(Peer peer) {
        if (authed(peer)) return true;
        try { ensureLink(peer); } catch (Exception ignored) {}
        long deadline = System.currentTimeMillis() + 3500;
        while (!authed(peer) && System.currentTimeMillis() < deadline) sleep(80);
        return authed(peer);
    }

    private static boolean authed(Peer peer) {
        return peer != null && peer.link != null && peer.link.proved && !peer.link.yielded
            && peer.link.socket != null && peer.link.socket.isConnected() && !peer.link.socket.isClosed();
    }

    private static void write(Link link, JSONObject msg) throws java.io.IOException {
        synchronized (link) {
            if (link.out == null) throw new java.io.IOException("Link closed");
            link.out.println(msg.toString());
            link.out.flush();
        }
    }

    private static java.io.PrintWriter writer(Socket socket) throws java.io.IOException {
        return new java.io.PrintWriter(new java.io.OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8), false);
    }

    private static JSONObject receiptJson(String id, String state) throws Exception {
        JSONObject msg = new JSONObject();
        msg.put("type", "receipt");
        msg.put("id", id);
        msg.put("state", state);
        return msg;
    }

    private static boolean seenHere(Peer peer) {
        return foreground && peer.id.equals(watching);
    }

    private static void removeHistory(String id) {
        if (id == null || id.isEmpty()) return;
        synchronized (history) {
            history.removeIf(ev -> id.equals(ev.optString("id")));
        }
        synchronized (outbox) {
            outbox.removeIf(item -> id.equals(item.optString("id")));
        }
        saveHistory();
        saveOutbox();
    }

    private static boolean duplicate(String id) {
        if (id == null || id.isEmpty()) return false;
        synchronized (history) {
            for (JSONObject ev : history) if (id.equals(ev.optString("id"))) return true;
        }
        return false;
    }

    private static void record(JSObject ev) {
        try {
            JSONObject copy = new JSONObject(ev.toString());
            synchronized (history) {
                history.add(copy);
                while (history.size() > HISTORY_CAP) history.remove(0);
            }
            saveHistory();
        } catch (Exception e) {
            Log.w(TAG, "record " + e.getMessage());
        }
    }

    private static void updateReceipt(String peerId, String id, String state) {
        synchronized (history) {
            for (JSONObject ev : history) {
                if (!id.equals(ev.optString("id")) || !peerId.equals(ev.optString("peerId"))) continue;
                String have = ev.optString("receipt", "");
                if (rank(state) >= rank(have)) {
                    try { ev.put("receipt", state); } catch (Exception ignored) {}
                }
            }
        }
        saveHistory();
    }

    private static int rank(String state) {
        if ("read".equals(state)) return 3;
        if ("delivered".equals(state)) return 2;
        if ("sent".equals(state)) return 1;
        return 0;
    }

    private static void markOneSeen(String peerId, String id) {
        synchronized (history) {
            for (JSONObject ev : history) {
                if (id.equals(ev.optString("id")) && peerId.equals(ev.optString("peerId"))) {
                    try { ev.put("seen", true); } catch (Exception ignored) {}
                }
            }
        }
        saveHistory();
    }

    private static void applyReaction(String id, String emoji, boolean mine) {
        synchronized (history) {
            for (JSONObject ev : history) {
                if (!id.equals(ev.optString("id"))) continue;
                try {
                    JSONArray arr = ev.optJSONArray("reactions");
                    JSONArray next = new JSONArray();
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject r = arr.getJSONObject(i);
                            if (r.optBoolean("mine") == mine) continue;
                            next.put(r);
                        }
                    }
                    if (emoji != null && !emoji.isEmpty()) {
                        JSONObject r = new JSONObject();
                        r.put("emoji", emoji);
                        r.put("mine", mine);
                        next.put(r);
                    }
                    ev.put("reactions", next);
                } catch (Exception ignored) {}
            }
        }
        saveHistory();
    }

    private static JSObject eventOf(JSONObject msg, String peerId, boolean mine) throws Exception {
        JSObject ev = new JSObject();
        ev.put("type", "chat");
        ev.put("peerId", peerId);
        ev.put("id", msg.optString("id"));
        ev.put("text", msg.optString("text"));
        ev.put("ts", msg.optLong("ts", System.currentTimeMillis()));
        ev.put("mine", mine);
        ev.put("name", mine ? myName : msg.optString("name"));
        return ev;
    }

    private static void loadIdentity() {
        JSONObject saved = readJson(new File(app.getFilesDir(), "identity.json"));
        if (saved != null && saved.has("priv") && saved.has("pub")) {
            myPriv = saved.optString("priv");
            myPub = saved.optString("pub");
            myName = saved.optString("name");
            myAbout = saved.optString("about", "");
            myRev = Math.max(1, saved.optInt("rev", 1));
            mySeq = saved.optLong("seq", 1) + 1000;
        } else {
            try {
                var keys = NexusCrypto.generate();
                myPub = NexusCrypto.b64(keys.getPublic().getEncoded());
                myPriv = NexusCrypto.b64(keys.getPrivate().getEncoded());
                android.content.SharedPreferences prefs = app.getSharedPreferences("nexus", Context.MODE_PRIVATE);
                String kept = prefs.getString("name", "");
                myName = NexusCrypto.cleanName(kept);
                if (myName.isEmpty()) myName = NAMES[(int) (Math.random() * NAMES.length)];
                myRev = 1;
                mySeq = 1000;
            } catch (Exception e) {
                throw new IllegalStateException("Could not create device key", e);
            }
        }
        try {
            privateKey = NexusCrypto.privateKey(myPriv);
            myId = NexusCrypto.deviceId(NexusCrypto.b64d(myPub));
        } catch (Exception e) {
            throw new IllegalStateException("Could not read device key", e);
        }
        if (NexusCrypto.cleanName(myName).isEmpty()) myName = NAMES[0];
        else myName = NexusCrypto.cleanName(myName);
        saveIdentity(true);
    }

    private static void saveIdentity(boolean force) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("id", myId);
            obj.put("name", myName);
            obj.put("rev", myRev);
            obj.put("seq", mySeq);
            obj.put("about", myAbout);
            obj.put("pub", myPub);
            obj.put("priv", myPriv);
            writeAtomic(new File(app.getFilesDir(), "identity.json"), obj.toString());
        } catch (Exception e) {
            if (force) Log.e(TAG, "identity save", e);
        }
    }

    private static void loadPeers() {
        JSONObject root = readJson(new File(app.getFilesDir(), "peers.json"));
        if (root == null) return;
        JSONArray arr = root.optJSONArray("peers");
        if (arr == null) return;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject obj = arr.optJSONObject(i);
            if (obj == null) continue;
            Peer peer = new Peer();
            peer.id = obj.optString("id");
            peer.name = obj.optString("name");
            peer.pub = obj.optString("pub");
            peer.rev = obj.optInt("rev");
            peer.seq = obj.optLong("seq");
            peer.host = obj.optString("host", "");
            peer.port = obj.optInt("port");
            peer.about = obj.optString("about", "");
            peer.seen = obj.optLong("seen");
            peer.verified = obj.optBoolean("verified") && !peer.pub.isEmpty();
            peer.online = false;
            if (peer.id != null && !peer.id.isEmpty()) peers.put(peer.id, peer);
        }
    }

    private static void savePeers() {
        try {
            JSONArray arr = new JSONArray();
            int kept = 0;
            List<Peer> list = new ArrayList<>(peers.values());
            list.sort((a, b) -> Long.compare(b.seen, a.seen));
            for (Peer peer : list) {
                if (!peer.verified || peer.name == null || peer.name.isEmpty()) continue;
                if (kept++ >= 80) break;
                JSONObject obj = new JSONObject();
                obj.put("id", peer.id);
                obj.put("name", peer.name);
                obj.put("pub", peer.pub);
                obj.put("rev", peer.rev);
                obj.put("seq", peer.seq);
                obj.put("host", peer.host == null ? "" : peer.host);
                obj.put("port", peer.port);
                obj.put("about", peer.about == null ? "" : peer.about);
                obj.put("seen", peer.seen);
                obj.put("verified", true);
                arr.put(obj);
            }
            JSONObject root = new JSONObject();
            root.put("peers", arr);
            writeAtomic(new File(app.getFilesDir(), "peers.json"), root.toString());
        } catch (Exception e) {
            Log.w(TAG, "peers " + e.getMessage());
        }
    }

    private static void loadHistory() {
        JSONObject root = readJson(new File(app.getFilesDir(), "history.json"));
        if (root == null) return;
        JSONArray arr = root.optJSONArray("messages");
        if (arr == null) return;
        synchronized (history) {
            history.clear();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj != null) history.add(obj);
            }
        }
    }

    private static void saveHistory() {
        try {
            JSONArray arr = new JSONArray();
            synchronized (history) {
                for (JSONObject ev : history) arr.put(new JSONObject(ev.toString()));
            }
            JSONObject root = new JSONObject();
            root.put("messages", arr);
            writeAtomic(new File(app.getFilesDir(), "history.json"), root.toString());
        } catch (Exception e) {
            Log.w(TAG, "history " + e.getMessage());
        }
    }

    private static void loadOutbox() {
        JSONObject root = readJson(new File(app.getFilesDir(), "outbox.json"));
        if (root == null) return;
        JSONArray arr = root.optJSONArray("items");
        if (arr == null) return;
        synchronized (outbox) {
            outbox.clear();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj != null) outbox.add(obj);
            }
        }
    }

    private static void saveOutbox() {
        try {
            JSONArray arr = new JSONArray();
            synchronized (outbox) {
                for (JSONObject item : outbox) arr.put(new JSONObject(item.toString()));
            }
            JSONObject root = new JSONObject();
            root.put("items", arr);
            writeAtomic(new File(app.getFilesDir(), "outbox.json"), root.toString());
        } catch (Exception e) {
            Log.w(TAG, "outbox " + e.getMessage());
        }
    }

    private static JSObject stateEvent() {
        JSObject ev = new JSObject();
        ev.put("type", "state");
        ev.put("me", meJson());
        ev.put("peers", peerArray());
        return ev;
    }

    private static void emitState() {
        emit(stateEvent());
    }

    private static JSObject meJson() {
        JSObject me = new JSObject();
        me.put("id", myId);
        me.put("name", myName);
        me.put("about", myAbout);
        me.put("host", myHost == null ? "" : myHost);
        me.put("port", tcpPort);
        me.put("rev", myRev);
        return me;
    }

    private static JSArray peerArray() {
        JSArray arr = new JSArray();
        List<Peer> list = new ArrayList<>(peers.values());
        list.sort((a, b) -> {
            if (a.online != b.online) return a.online ? -1 : 1;
            return Long.compare(b.seen, a.seen);
        });
        for (Peer peer : list) {
            if (!peer.verified || peer.name == null || peer.name.isEmpty()) continue;
            JSObject obj = new JSObject();
            obj.put("id", peer.id);
            obj.put("name", peer.name);
            obj.put("host", peer.host == null ? "" : peer.host);
            obj.put("port", peer.port);
            obj.put("linked", authed(peer));
            obj.put("online", peer.online || authed(peer));
            obj.put("about", peer.about == null ? "" : peer.about);
            obj.put("seen", peer.seen);
            obj.put("rev", peer.rev);
            arr.put(obj);
        }
        return arr;
    }

    private static JSArray historyArray() {
        JSArray arr = new JSArray();
        synchronized (history) {
            for (JSONObject ev : history) {
                try { arr.put(new JSObject(ev.toString())); } catch (Exception ignored) {}
            }
        }
        return arr;
    }

    private static void emit(JSObject ev) {
        NexusLanPlugin current = NexusLanPlugin.ui();
        if (current != null) current.post(ev);
    }

    private static byte[] beaconBytes(boolean beacon) throws Exception {
        JSONObject obj = new JSONObject();
        obj.put("v", 2);
        obj.put("id", myId);
        obj.put("name", myName);
        obj.put("rev", myRev);
        obj.put("port", tcpPort);
        obj.put("seq", mySeq);
        obj.put("pub", myPub);
        obj.put("sig", NexusCrypto.sign(privateKey, NexusCrypto.beaconPayload(myId, myName, myRev, tcpPort, mySeq)));
        if (beacon) obj.put("beacon", true);
        return obj.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static void sendTo(byte[] data, String host) {
        try {
            if (udp == null || host == null || host.isEmpty()) return;
            InetAddress addr = InetAddress.getByName(host);
            udp.send(new DatagramPacket(data, data.length, addr, DISCOVERY));
        } catch (Exception e) {
            Log.w(TAG, "send " + host + " " + e.getMessage());
        }
    }

    private static void refreshNet() {
        try {
            String found = "";
            List<String> next = new ArrayList<>();
            Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
            while (ifs != null && ifs.hasMoreElements()) {
                NetworkInterface ni = ifs.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (var addr : ni.getInterfaceAddresses()) {
                    if (!(addr.getAddress() instanceof Inet4Address ip) || ip.isLoopbackAddress()) continue;
                    String host = ip.getHostAddress();
                    if (host == null) continue;
                    if (found.isEmpty() || host.startsWith("192.168.") || host.startsWith("10.")) found = host;
                    if (addr.getBroadcast() != null && addr.getBroadcast().getHostAddress() != null) {
                        next.add(addr.getBroadcast().getHostAddress());
                    }
                }
            }
            myHost = found;
            synchronized (broadcasts) {
                broadcasts.clear();
                broadcasts.addAll(next);
            }
        } catch (Exception e) {
            Log.w(TAG, "net " + e.getMessage());
        }
    }

    private static List<String> snapshotBroadcasts() {
        synchronized (broadcasts) { return new ArrayList<>(broadcasts); }
    }

    private static String socketHost(Socket socket, String fallback) {
        try {
            if (socket.getInetAddress() != null && socket.getInetAddress().getHostAddress() != null) {
                return socket.getInetAddress().getHostAddress().replace("/", "");
            }
        } catch (Exception ignored) {}
        return fallback == null ? "" : fallback;
    }

    private static void channels() {
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || Build.VERSION.SDK_INT < 26) return;
        if (nm.getNotificationChannel("nexus_messages") == null) {
            NotificationChannel channel = new NotificationChannel("nexus_messages", "Messages", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Chats and voice messages from phones on this Wi-Fi");
            nm.createNotificationChannel(channel);
        }
        if (nm.getNotificationChannel("nexus_files") == null) {
            NotificationChannel channel = new NotificationChannel("nexus_files", "Files", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Files arriving from phones on this Wi-Fi");
            nm.createNotificationChannel(channel);
        }
        if (nm.getNotificationChannel("nexus_presence") == null) {
            NotificationChannel channel = new NotificationChannel("nexus_presence", "On this Wi-Fi", NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            channel.setDescription("Keeps NexusGo visible to phones on this Wi-Fi");
            nm.createNotificationChannel(channel);
        }
    }

    private static void notifyMessage(Peer peer, String body, boolean file) {
        if (foreground || app == null) return;
        if (Build.VERSION.SDK_INT >= 33 && app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        String channel = file ? "nexus_files" : "nexus_messages";
        Intent open = new Intent(app, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("nexus_peer", peer.id);
        PendingIntent pending = PendingIntent.getActivity(
            app, peer.id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(app, channel)
            .setSmallIcon(R.drawable.ic_stat_nexus)
            .setContentTitle(peer.name)
            .setContentText(body)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_MESSAGE)
            .build();
        nm.notify(Math.abs(peer.id.hashCode() == Integer.MIN_VALUE ? 1 : peer.id.hashCode()), notification);
    }

    private static String publish(Incoming file) throws Exception {
        if (file.out != null) {
            file.out.close();
            file.out = null;
        }
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, uniqueName(file.name));
            values.put(MediaStore.Downloads.MIME_TYPE, file.mime);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = app.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new java.io.IOException("Downloads unavailable");
            try (OutputStream os = app.getContentResolver().openOutputStream(uri);
                 InputStream in = new FileInputStream(file.file)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) >= 0) if (os != null) os.write(buf, 0, n);
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            app.getContentResolver().update(uri, values, null, null);
            file.file.delete();
            return "Downloads";
        }
        File dir = app.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) return file.file.getAbsolutePath();
        if (!dir.exists()) dir.mkdirs();
        File dest = new File(dir, uniqueName(file.name));
        try (InputStream in = new FileInputStream(file.file); OutputStream os = new FileOutputStream(dest)) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) >= 0) os.write(buf, 0, n);
        }
        file.file.delete();
        return "NexusGo";
    }

    private static String uniqueName(String name) {
        String clean = name == null || name.trim().isEmpty() ? "file" : name.replaceAll("[\\\\/]", "_");
        return clean;
    }

    private static String thumbnail(File file, String mime) {
        try {
            if (mime == null || file.length() == 0 || file.length() > 80L * 1024L * 1024L) return null;
            Bitmap bitmap = null;
            if (mime.startsWith("image/")) {
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
                int sample = 1;
                while (bounds.outWidth / sample > 960 || bounds.outHeight / sample > 960) sample *= 2;
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inSampleSize = Math.max(1, sample);
                bitmap = BitmapFactory.decodeFile(file.getAbsolutePath(), opts);
            } else if (mime.startsWith("video/")) {
                MediaMetadataRetriever retriever = new MediaMetadataRetriever();
                retriever.setDataSource(file.getAbsolutePath());
                bitmap = retriever.getFrameAtTime(500_000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                retriever.release();
            }
            if (bitmap == null) return null;
            byte[] jpeg = jpeg(bitmap);
            if (jpeg.length > 90_000) return null;
            return java.util.Base64.getEncoder().encodeToString(jpeg);
        } catch (Exception e) {
            return null;
        }
    }

    private static byte[] jpeg(Bitmap src) {
        int max = 480;
        int w = src.getWidth();
        int h = src.getHeight();
        float scale = Math.min(1f, max / (float) Math.max(w, h));
        Bitmap scaled = src;
        if (scale < 1f) {
            scaled = Bitmap.createScaledBitmap(src, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), true);
        }
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        scaled.compress(Bitmap.CompressFormat.JPEG, 70, bos);
        if (scaled != src) scaled.recycle();
        src.recycle();
        return bos.toByteArray();
    }

    private static void closeIncoming(Incoming file, boolean delete) {
        try { if (file.out != null) file.out.close(); } catch (Exception ignored) {}
        if (delete && file.file != null) file.file.delete();
    }

    private static void holdWake(boolean on) {
        try {
            if (wakeLock == null) return;
            if (on) {
                transfers += 1;
                if (!wakeLock.isHeld()) wakeLock.acquire(20 * 60 * 1000L);
            } else if (transfers > 0) {
                transfers -= 1;
                if (transfers == 0 && wakeLock.isHeld()) wakeLock.release();
            }
        } catch (Exception ignored) {}
    }

    private static byte[] readFully(File file) throws java.io.IOException {
        try (InputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) >= 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    private static JSONObject readJson(File file) {
        try {
            if (!file.exists()) return null;
            return new JSONObject(readText(file));
        } catch (Exception e) {
            return null;
        }
    }

    private static String readText(File file) throws java.io.IOException {
        StringBuilder sb = new StringBuilder();
        try (java.io.BufferedReader in = new java.io.BufferedReader(
            new java.io.InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
            char[] buf = new char[4096];
            int n;
            while ((n = in.read(buf)) >= 0) sb.append(buf, 0, n);
        }
        return sb.toString();
    }

    private static void writeText(File file, String text) throws java.io.IOException {
        try (java.io.OutputStreamWriter out = new java.io.OutputStreamWriter(
            new FileOutputStream(file), StandardCharsets.UTF_8)) {
            out.write(text);
        }
    }

    private static void writeAtomic(File file, String text) throws java.io.IOException {
        File tmp = new File(file.getParentFile(), file.getName() + ".tmp");
        writeText(tmp, text);
        if (!tmp.renameTo(file)) {
            writeText(file, text);
            tmp.delete();
        }
    }

    private static String shortId() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }

    private static String randomHex(int bytes) {
        byte[] raw = new byte[bytes];
        new java.security.SecureRandom().nextBytes(raw);
        StringBuilder sb = new StringBuilder(bytes * 2);
        for (byte b : raw) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private static String safeId(String id) {
        if (id == null) return "";
        String clean = id.replaceAll("[^a-zA-Z0-9_-]", "");
        return clean.length() > 40 ? clean.substring(0, 40) : clean;
    }

    private static void sleep(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
    }
}
