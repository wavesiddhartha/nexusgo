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
import java.util.Set;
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
    /** A link with no bytes in this long is dead, even if TCP has not noticed yet. */
    private static final int LINK_TIMEOUT_MS = 15_000;
    /** A current link this quiet loses to a fresh one, so a half-open socket cannot block a reconnect. */
    private static final long STALE_MS = 6_000L;
    /** Unacknowledged chats younger than this are sent again on the next link. */
    private static final long RESEND_MS = 7L * 24L * 3600_000L;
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
    /** Chosen face, "shape.mood.tone" such as "1.2.peach"; empty means derived from the device id. */
    private static String myAvatar = "";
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
    private static final PowerPolicy power = new PowerPolicy();
    private static volatile boolean serviceOn;
    private static volatile boolean wakeBeacon;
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
        long repliedAt;
        String about = "";
        String avatar = "";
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
        volatile long lastRx = System.currentTimeMillis();

        Link(Socket socket, java.io.PrintWriter out) {
            this.socket = socket;
            this.out = out;
        }
    }

    private static final class Incoming {
        String peerId;
        String name;
        String mime;
        long size;
        long ms;
        long have;
        File file;
        FileOutputStream out;
        /** Set when the bytes come over a separate raw TCP stream instead of JSON lines. */
        boolean stream;
        String token = "";
        /** Sender promised a SHA-256 trailer after the bytes; checked before the file is saved. */
        boolean sum;
        /** Hex SHA-256 of the received bytes once checked, for the smart-sync index. */
        String sha = "";
        /** The raw stream socket carrying the bytes, so a newer stream for the same file can close a stale one. */
        volatile Socket sock;
    }

    /** Checksum failed: the bytes that arrived are not the bytes that were sent. */
    private static final class ChecksumMismatch extends java.io.IOException {
        ChecksumMismatch() { super("Checksum mismatch"); }
    }

    /** The other phone has no room for the file. */
    private static final class NoRoom extends java.io.IOException {
        NoRoom() { super("No room"); }
    }

    private static String readableSize(long bytes) {
        if (bytes >= 1L << 30) return String.format(java.util.Locale.US, "%.1f GB", bytes / (double) (1L << 30));
        if (bytes >= 1L << 20) return String.format(java.util.Locale.US, "%.0f MB", bytes / (double) (1L << 20));
        return Math.max(1, bytes / 1024) + " KB";
    }

    /** Stream file data in 1 MB blocks over its own socket, so large files run at LAN speed. */
    private static final int STREAM_BUF = 1 << 20;
    private static final Map<String, java.util.concurrent.CompletableFuture<Long>> offsetWait = new ConcurrentHashMap<>();
    private static final Map<String, Socket> outStreams = new ConcurrentHashMap<>();
    private static final java.util.Set<String> cancelledOut = ConcurrentHashMap.newKeySet();
    /** Sends the user paused. The worker parks until resumed or cancelled. */
    private static final java.util.Set<String> pausedOut = ConcurrentHashMap.newKeySet();
    /** Sends with a live worker thread, so a resume after restart doesn't start a second one. */
    private static final java.util.Set<String> runningOut = ConcurrentHashMap.newKeySet();
    /** Incoming files the sender paused: keep the card as "Paused" instead of clearing it. */
    private static final java.util.Set<String> pausedIn = ConcurrentHashMap.newKeySet();
    private static final Map<String, Long> outSent = new ConcurrentHashMap<>();
    private static OutQueue outQueue = new OutQueue();
    /** Peers this device blocked: no link, no messages, hidden from the list. Kept until "Delete all my data". */
    private static final java.util.Set<String> blocked = ConcurrentHashMap.newKeySet();

    private NexusEngine() {}

    static synchronized void start(Context context) {
        if (started) return;
        started = true;
        running = true;
        app = context.getApplicationContext();
        loadIdentity();
        loadPeers();
        loadBlocked();
        loadHistory();
        loadOutbox();
        hashes = new HashIndex(new File(app.getFilesDir(), "hashes.json"));
        hashes.load();
        dataSaved.load(prefs().getString("dataSaved", ""));
        GuestDrop.meter = bytes -> { dataSaved.addSent(bytes, System.currentTimeMillis()); saveDataSaved(); };
        outQueue = OutQueue.fromJson(prefs().getString("outq", ""));
        channels();
        PowerManager pm = (PowerManager) app.getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexusgo:transfer");
            wakeLock.setReferenceCounted(true);
        }
        if (pm != null) power.setScreen(pm.isInteractive(), System.currentTimeMillis());
        watchScreen();
        executor.execute(NexusEngine::startTcp);
        executor.execute(NexusEngine::startUdp);
        executor.execute(NexusEngine::resumeQueued);
        traceMode = prefs().getString("trace", "off");
        traceDebugMs = prefs().getLong("traceDebug", 0);
        // "On app close" also runs at the next launch, in case the app was killed before it could purge.
        traceSweep(true);
        executor.execute(NexusEngine::traceLoop);
        new Thread(NexusEngine::indexLoop, "nexus-hash").start();
        Log.i(TAG, "identity " + myName + " " + myId);
    }

    static void setForeground(boolean value) {
        foreground = value;
        power.setAppOpen(value, System.currentTimeMillis());
        if (value) { wakeBeacon = true; executor.execute(NexusEngine::applyPower); }
        if (!value && "close".equals(traceMode)) executor.execute(() -> traceSweep(true));
    }

    static void setWatching(String peerId) {
        watching = peerId == null ? "" : peerId;
        if (!watching.isEmpty()) clearChatNotification(watching);
    }

    // ── Leaves no trace ──────────────────────────────────────────────────────────────────────
    private static volatile String traceMode = "off";
    private static volatile long traceDebugMs = 0;
    /**
     * The window each linked phone asked for, as a duration in ms (0 = none, Long.MAX_VALUE = delete all).
     * A duration, not an absolute time: the cutoff moves forward as time passes, so later messages expire too.
     */
    private static final Map<String, Long> peerTrace = new ConcurrentHashMap<>();
    /** Messages purged here, kept in memory so a phone that re-sends an old message can't bring it back. */
    private static final Set<String> purgedIds = ConcurrentHashMap.newKeySet();

    static JSObject traceState() {
        JSObject o = new JSObject();
        o.put("mode", traceMode);
        o.put("debugMs", traceDebugMs);
        return o;
    }

    static synchronized void setTrace(String mode, long debugMs) {
        if (!TracePolicy.valid(mode)) mode = "off";
        traceMode = mode;
        traceDebugMs = Math.max(0, debugMs);
        prefs().edit().putString("trace", mode).putLong("traceDebug", traceDebugMs).apply();
        for (Peer peer : peers.values()) if (authed(peer)) sendTrace(peer);
        traceSweep(false);
        JSObject ev = new JSObject();
        ev.put("type", "trace");
        ev.put("mode", traceMode);
        emit(ev);
    }

    /** The cutoff from this phone's own setting. */
    private static long ownCutoff(boolean closing) {
        return TracePolicy.cutoffFor(ownWindow(closing), System.currentTimeMillis());
    }

    /** This phone's window as a duration in ms. "close" only applies while closing (or at the next launch). */
    private static long ownWindow(boolean closing) {
        if ("close".equals(traceMode)) return closing ? Long.MAX_VALUE : 0;
        return TracePolicy.window(traceMode, traceDebugMs);
    }

    /** The cutoff a peer's window gives right now. */
    private static long peerCutoff(String peerId, long now) {
        Long w = peerId == null ? null : peerTrace.get(peerId);
        return w == null ? 0 : TracePolicy.cutoffFor(w, now);
    }

    private static void sendTrace(Peer peer) {
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "trace");
            msg.put("mode", traceMode);
            // "close" only purges at close; while open there is nothing to tell yet.
            msg.put("window", "close".equals(traceMode) ? 0 : ownWindow(false));
            write(peer.link, msg);
        } catch (Exception e) { Log.w(TAG, "trace send failed " + e); }
    }

    private static void onTrace(Peer peer, JSONObject msg) {
        long window = msg.optLong("window", 0);
        if ("close".equals(msg.optString("mode")) && msg.optBoolean("closing", false)) window = Long.MAX_VALUE;
        peerTrace.put(peer.id, Math.max(0, window));
        traceSweep(false);
    }

    private static boolean traceExpired(String peerId, long ts) {
        long cutoff = TracePolicy.stricter(ownCutoff(false), peerCutoff(peerId, System.currentTimeMillis()));
        return TracePolicy.expired(ts, cutoff);
    }

    /**
     * Sweeps when the oldest kept message reaches the end of the window (checked at least every 30 s).
     * The peer's hint can arrive before the messages it applies to, so a fixed 30 s tick would leave
     * short windows (and the debug window) late on the other phone.
     */
    private static void traceLoop() {
        while (running) {
            long wait = 30_000;
            try {
                long window = ownWindow(false);
                for (Long w : peerTrace.values()) if (w > 0 && w != Long.MAX_VALUE && (window == 0 || w < window)) window = w;
                if (window > 0 && window != Long.MAX_VALUE) {
                    long oldest = Long.MAX_VALUE;
                    synchronized (history) {
                        for (JSONObject ev : history) {
                            long ts = ev.optLong("ts", 0);
                            if (ts > 0 && ts < oldest) oldest = ts;
                        }
                    }
                    if (oldest != Long.MAX_VALUE) {
                        long due = oldest + window - System.currentTimeMillis();
                        wait = Math.max(1_000, Math.min(30_000, due + 250));
                    }
                }
            } catch (Exception ignored) {}
            sleep(wait);
            try { traceSweep(false); } catch (Exception e) { Log.w(TAG, "trace " + e.getMessage()); }
        }
    }

    /**
     * Deletes what the strictest setting says is too old: history entries, the app's copy of received files,
     * kept copies of sent files, and partial downloads. Extra copies the user made with "Save to device" are theirs and stay.
     */
    static void traceSweep(boolean closing) {
        if (app == null) return;
        long own = ownCutoff(closing);
        long now = System.currentTimeMillis();
        List<JSONObject> gone = new ArrayList<>();
        boolean changed = false;
        synchronized (history) {
            Iterator<JSONObject> it = history.iterator();
            while (it.hasNext()) {
                JSONObject ev = it.next();
                String peerId = ev.optString("peerId", "");
                long cutoff = TracePolicy.stricter(own, peerCutoff(peerId, now));
                if (cutoff == 0) continue;
                if (TracePolicy.expired(ev.optLong("ts", 0), cutoff)) {
                    gone.add(ev);
                    it.remove();
                    changed = true;
                }
            }
        }
        for (JSONObject ev : gone) {
            purgedIds.add(ev.optString("id"));
            dropFile(HistoryOps.ownedFile(ev));
        }
        if (purgedIds.size() > 5000) purgedIds.clear();
        // Partials and resume notes older than the window go too, unless a transfer is using them.
        long partCutoff = own;
        for (Long w : peerTrace.values()) partCutoff = TracePolicy.stricter(partCutoff, TracePolicy.cutoffFor(w, now));
        if (partCutoff != 0) {
            long window = partCutoff;
            File[] parts = partDir().listFiles();
            if (parts != null) for (File part : parts) {
                String id = part.getName().replaceFirst("^nx-", "").replaceFirst("\\.meta$", "");
                if (incoming.containsKey(id)) continue;
                if (TracePolicy.expired(part.lastModified(), window)) part.delete();
            }
        }
        if (closing && "close".equals(traceMode)) {
            // Tell linked phones to drop their copies too. Offline phones hear it when they link again? No: close is
            // announced only if the link is up; the next launch purges here again.
            for (Peer peer : peers.values()) {
                if (!authed(peer)) continue;
                try { write(peer.link, new JSONObject().put("type", "trace").put("mode", "close").put("closing", true)); } catch (Exception ignored) {}
            }
        }
        if (changed) {
            saveHistory();
            JSObject ev = new JSObject();
            ev.put("type", "history");
            ev.put("replace", true);
            ev.put("messages", historyArray());
            emit(ev);
        }
    }

    static JSObject getState() {
        JSObject ret = stateEvent();
        ret.put("history", historyArray());
        ret.put("paused", pausedArray());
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

    static String cleanAvatar(String raw) {
        if (raw == null) return "";
        String v = raw.trim();
        return v.matches("[a-z0-9.]{1,24}") ? v : "";
    }

    static void profile(String about, String avatar) {
        if (about == null) about = myAbout;
        about = about.trim();
        if (about.length() > 80) about = about.substring(0, 80);
        myAbout = about;
        if (avatar != null) myAvatar = cleanAvatar(avatar);
        saveIdentity(true);
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "profile");
            msg.put("about", myAbout);
            msg.put("avatar", myAvatar);
            msg.put("name", myName);
            msg.put("from", myId);
            for (Peer peer : peers.values()) if (authed(peer)) write(peer.link, msg);
        } catch (Exception e) {
            Log.w(TAG, "profile " + e.getMessage());
        }
        emitState();
    }

    static void block(String peerId) {
        if (peerId == null || peerId.isEmpty() || peerId.equals(myId)) return;
        blocked.add(peerId);
        saveBlocked();
        synchronized (outbox) { outbox.removeIf(item -> peerId.equals(item.optString("peerId"))); }
        saveOutbox();
        Peer peer = peers.get(peerId);
        if (peer != null) {
            peer.online = false;
            Link link = peer.link;
            peer.link = null;
            if (link != null) { link.yielded = true; try { link.socket.close(); } catch (Exception ignored) {} }
        }
        emitState();
    }

    static boolean isBlocked(String peerId) {
        return peerId != null && blocked.contains(peerId);
    }

    private static void loadBlocked() {
        java.util.Set<String> kept = app.getSharedPreferences("nexus", Context.MODE_PRIVATE).getStringSet("blocked", null);
        if (kept != null) blocked.addAll(kept);
    }

    private static void saveBlocked() {
        app.getSharedPreferences("nexus", Context.MODE_PRIVATE).edit().putStringSet("blocked", new java.util.HashSet<>(blocked)).apply();
    }

    static void erase() {
        blocked.clear();
        saveBlocked();
        myAbout = "";
        myAvatar = "";
        synchronized (history) { history.clear(); }
        synchronized (outbox) { outbox.clear(); }
        sentCopies.clear();
        deleteTree(new File(app.getFilesDir(), "sent"));
        if (hashes != null) { hashes.clear(); hashes.saveIfDirty(); }
        dataSaved.load(null);
        flushDataSaved();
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
            msg.put("avatar", "");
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
        if (peer != null && authed(peer) && !ids.isEmpty()) {
            try { write(peer.link, batchReceiptJson(ids, "read")); } catch (Exception ignored) {}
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
        deliver(peer, HistoryOps.reactFrame(id, emoji, myId), false);
        synchronized (history) { HistoryOps.applyReaction(history, id, emoji == null ? "" : emoji, true); }
        saveHistory();
        JSObject ev = new JSObject();
        ev.put("type", "react");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("emoji", emoji == null ? "" : emoji);
        ev.put("mine", true);
        emit(ev);
    }

    /**
     * Edit one of my own text messages. The bubble changes in place on both phones and shows "Edited".
     * If the original never left this phone (peer away), the queued message itself is rewritten;
     * otherwise an edit frame is queued like any other message.
     */
    static void editMessage(String peerId, String id, String text) throws Exception {
        Peer peer = requireKnown(peerId);
        long at = System.currentTimeMillis();
        String clean;
        synchronized (history) { clean = HistoryOps.applyEdit(history, id, text, null, true, at); }
        if (clean == null) throw new IllegalArgumentException("That message can't be edited");
        boolean rewritten = false;
        synchronized (outbox) {
            for (JSONObject item : outbox) {
                JSONObject payload = item.optJSONObject("payload");
                if (id.equals(item.optString("id")) && payload != null) {
                    if ("chat".equals(payload.optString("type"))) { payload.put("text", clean); rewritten = true; }
                }
            }
            // Only the newest queued edit matters.
            outbox.removeIf(item -> id.equals(item.optString("id")) && item.optJSONObject("payload") != null && "edit".equals(item.optJSONObject("payload").optString("type")));
        }
        saveHistory();
        saveOutbox();
        JSObject ev = new JSObject();
        ev.put("type", "edit");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("text", clean);
        ev.put("editedAt", at);
        ev.put("mine", true);
        emit(ev);
        if (!rewritten) deliver(peer, HistoryOps.editFrame(id, clean, myId, at), true);
        else saveOutbox();
    }

    /**
     * Delete for me removes the entry and this phone's stored copy of a received file.
     * Delete for everyone (own messages only) leaves a "Message deleted" placeholder on both
     * phones; the frame is queued if the peer is away so it still lands later.
     */
    static void deleteMessage(String peerId, String id, boolean everyone) throws Exception {
        if (id == null || id.isEmpty()) return;
        boolean wide = everyone && isMine(id);
        JSONObject before;
        synchronized (history) {
            before = wide ? HistoryOps.tombstone(history, id, null, false) : HistoryOps.remove(history, id);
        }
        synchronized (outbox) { outbox.removeIf(item -> id.equals(item.optString("id"))); }
        saveHistory();
        saveOutbox();
        dropFile(HistoryOps.ownedFile(before));
        JSObject ev = new JSObject();
        ev.put("type", "delete");
        ev.put("peerId", peerId == null ? "" : peerId);
        ev.put("id", id);
        ev.put("everyone", wide);
        emit(ev);
        if (!wide) return;
        Peer peer = peers.get(peerId);
        if (peer == null) return;
        deliver(peer, HistoryOps.deleteFrame(id, myId), true);
    }

    /** Delete chat: every message with this person goes from this phone. Saved downloads stay. */
    static void clearChat(String peerId) {
        if (peerId == null || peerId.isEmpty()) return;
        List<JSONObject> gone;
        synchronized (history) { gone = HistoryOps.clearPeer(history, peerId); }
        for (JSONObject ev : gone) if (ev.optBoolean("mine")) dropFile(HistoryOps.ownedFile(ev));  // my kept copies go; saved downloads stay
        synchronized (outbox) { outbox.removeIf(item -> peerId.equals(item.optString("peerId"))); }
        saveHistory();
        saveOutbox();
        JSObject ev = new JSObject();
        ev.put("type", "clear");
        ev.put("peerId", peerId);
        emit(ev);
    }

    /**
     * Saves another copy of a received (or kept) file to the phone, at full original quality: pictures and
     * videos go to the gallery (Pictures/Movies), everything else to Downloads. Every call makes a new copy.
     * Returns {where: "Photos"|"Downloads", name}. Throws a plain-language message when the app's own copy is gone.
     */
    static JSObject saveToDevice(String id) throws Exception {
        String uri = null, name = "file", mime = "application/octet-stream";
        synchronized (history) {
            JSONObject ev = HistoryOps.find(history, id);
            if (ev != null && !ev.optBoolean("deleted")) {
                uri = ev.optString("uri", "");
                name = ev.optString("name", "file");
                String m = ev.optString("mime", "");
                if (!m.isEmpty()) mime = m;
            }
        }
        if (uri == null || uri.isEmpty()) throw new java.io.IOException("This file is no longer in NexusGo. Ask them to send it again.");
        Uri source = Uri.parse(uri);
        boolean picture = mime.startsWith("image/") || mime.startsWith("video/");
        String where = picture ? "Photos" : "Downloads";
        String clean = name == null || name.trim().isEmpty() ? "file" : name.replaceAll("[\\/]", "_");
        java.security.MessageDigest saveDigest = java.security.MessageDigest.getInstance("SHA-256");
        String savedCopy = null;
        long savedBytes = 0;
        try (InputStream in0 = "file".equals(source.getScheme()) ? new FileInputStream(new File(source.getPath())) : app.getContentResolver().openInputStream(source)) {
            if (in0 == null) throw new java.io.FileNotFoundException("gone");
            InputStream in = new java.security.DigestInputStream(in0, saveDigest);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, clean);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri collection;
                if (mime.startsWith("image/")) {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/NexusGo");
                    collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                } else if (mime.startsWith("video/")) {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_MOVIES + "/NexusGo");
                    collection = MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
                } else {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS);
                    collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                }
                Uri dest = app.getContentResolver().insert(collection, values);
                if (dest == null) throw new java.io.IOException("Could not save to " + where);
                try (OutputStream os = app.getContentResolver().openOutputStream(dest)) {
                    if (os == null) throw new java.io.IOException("Could not save to " + where);
                    byte[] buf = new byte[STREAM_BUF];
                    int n;
                    while ((n = in.read(buf)) >= 0) { os.write(buf, 0, n); savedBytes += n; }
                } catch (Exception e) {
                    app.getContentResolver().delete(dest, null, null);
                    throw e;
                }
                values.clear();
                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                app.getContentResolver().update(dest, values, null, null);
                savedCopy = dest.toString();
            } else {
                File dir = app.getExternalFilesDir(picture ? android.os.Environment.DIRECTORY_PICTURES : android.os.Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) throw new java.io.IOException("Storage isn't available");
                if (!dir.exists()) dir.mkdirs();
                File target = new File(dir, clean);
                int copy = 1;
                String stem = clean.contains(".") ? clean.substring(0, clean.lastIndexOf('.')) : clean;
                String ext = clean.contains(".") ? clean.substring(clean.lastIndexOf('.')) : "";
                while (target.exists()) target = new File(dir, stem + " (" + (copy++) + ")" + ext);
                try (OutputStream os = new FileOutputStream(target)) {
                    byte[] buf = new byte[STREAM_BUF];
                    int n;
                    while ((n = in.read(buf)) >= 0) { os.write(buf, 0, n); savedBytes += n; }
                }
                savedCopy = Uri.fromFile(target).toString();
            }
        } catch (java.io.FileNotFoundException | SecurityException e) {
            throw new java.io.IOException("The copy in NexusGo was deleted, so there's nothing to save. Ask them to send it again.");
        }
        if (savedCopy != null) {
            // Saved with NexusGo: part of the smart-sync index, so the same file sent again isn't re-downloaded.
            hashes.put(savedCopy, HashIndex.hex(saveDigest.digest()), savedBytes, modifiedOf(Uri.parse(savedCopy)), clean, System.currentTimeMillis());
            hashes.saveIfDirty();
        }
        JSObject ret = new JSObject();
        ret.put("where", where);
        ret.put("name", clean);
        return ret;
    }

    /** Removes the Downloads entry or app file this phone made for a received file. */
    private static void dropFile(String uri) {
        if (uri == null || app == null) return;
        try {
            if (uri.startsWith("file://")) {
                File file = new File(Uri.parse(uri).getPath());
                String path = file.getCanonicalPath();
                File ext = app.getExternalFilesDir(null);
                boolean ours = path.startsWith(app.getFilesDir().getCanonicalPath()) || path.startsWith(app.getCacheDir().getCanonicalPath())
                    || (ext != null && path.startsWith(ext.getCanonicalPath()));
                if (ours) {
                    File dir = file.getParentFile();
                    file.delete();
                    if (dir != null && dir.getParentFile() != null && "sent".equals(dir.getParentFile().getName())) dir.delete();
                }
            } else {
                app.getContentResolver().delete(Uri.parse(uri), null, null);
            }
        } catch (Exception e) {
            Log.w(TAG, "drop file " + e.getMessage());
        }
    }

    static void unblock(String peerId) {
        if (peerId == null) return;
        blocked.remove(peerId);
        saveBlocked();
        emitState();
    }

    static java.util.Set<String> muted() { return new java.util.HashSet<>(prefs().getStringSet("muted", new java.util.HashSet<>())); }

    /** Mute: no banner or tone for this person's messages. Alerts are separate. */
    static void setMute(String peerId, boolean on) {
        java.util.Set<String> set = muted();
        if (on) set.add(peerId); else set.remove(peerId);
        prefs().edit().putStringSet("muted", set).apply();
    }

    private static long sizeOf(File file) {
        if (file == null || !file.exists()) return 0;
        if (file.isFile()) return file.length();
        long total = 0;
        File[] kids = file.listFiles();
        if (kids != null) for (File kid : kids) total += sizeOf(kid);
        return total;
    }

    /** Space used: chat history, inline voice notes and thumbnails, received files, and the cache. */
    static JSObject storage() {
        JSObject ret = new JSObject();
        long received = 0;
        synchronized (history) {
            for (JSONObject ev : history) if (!ev.optBoolean("mine") && !ev.optString("uri").isEmpty()) received += ev.optLong("size", 0);
        }
        ret.put("history", new File(app.getFilesDir(), "history.json").length());
        ret.put("received", received);
        ret.put("sent", sizeOf(new File(app.getFilesDir(), "sent")));
        ret.put("cache", sizeOf(app.getCacheDir()));
        return ret;
    }

    /** Clears temporary files. Refuses while a file is moving so nothing in flight is cut. */
    static void clearCache() throws Exception {
        if (!incoming.isEmpty() || !outStreams.isEmpty()) throw new Exception("Wait for transfers to finish");
        File[] kids = app.getCacheDir().listFiles();
        if (kids != null) for (File kid : kids) deleteTree(kid);
    }

    private static void deleteTree(File file) {
        File[] kids = file.listFiles();
        if (kids != null) for (File kid : kids) deleteTree(kid);
        file.delete();
    }

    private static boolean isMine(String id) {
        synchronized (history) {
            for (JSONObject ev : history) if (id.equals(ev.optString("id"))) return ev.optBoolean("mine");
        }
        return false;
    }

    /** Share sheet for a link (text) or a stored file. Returns false when there is nothing to share. */
    static boolean share(String id, String text) {
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            if (text != null && !text.isEmpty()) {
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, text);
            } else {
                String uri = null;
                String mime = "*/*";
                synchronized (history) {
                    JSONObject ev = HistoryOps.find(history, id);
                    if (ev != null && !ev.optString("uri").isEmpty()) { uri = ev.optString("uri"); mime = ev.optString("mime", "*/*"); }
                }
                if (uri == null) return false;
                Uri target = Uri.parse(uri);
                if ("file".equals(target.getScheme())) {
                    target = androidx.core.content.FileProvider.getUriForFile(app, app.getPackageName() + ".fileprovider", new File(target.getPath()));
                }
                send.setType(mime.isEmpty() ? "*/*" : mime);
                send.putExtra(Intent.EXTRA_STREAM, target);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            Intent chooser = Intent.createChooser(send, "Share");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(chooser);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "share " + e.getMessage());
            return false;
        }
    }

    /** Opens a received file in another app. Returns false when the file is gone. */
    /** Name, mime, size and stored uri of a file in history, or null if it is gone. */
    static JSObject fileInfo(String id) {
        synchronized (history) {
            JSONObject ev = HistoryOps.find(history, id);
            if (ev == null || !"file".equals(ev.optString("type")) || ev.optString("uri").isEmpty()) return null;
            JSObject o = new JSObject();
            o.put("uri", ev.optString("uri"));
            o.put("name", ev.optString("name", "file"));
            o.put("mime", ev.optString("mime", "application/octet-stream"));
            o.put("size", ev.optLong("size", -1));
            return o;
        }
    }

    static boolean openFile(String id) {
        String uri = null;
        String mime = "*/*";
        synchronized (history) {
            for (JSONObject ev : history) {
                if (id.equals(ev.optString("id")) && !ev.optString("uri").isEmpty()) {
                    uri = ev.optString("uri");
                    mime = ev.optString("mime", "*/*");
                }
            }
        }
        if (uri == null) return false;
        try {
            if (mime.isEmpty() || "*/*".equals(mime) || "application/octet-stream".equals(mime)) {
                // No real viewer exists for unknown types (some phones hand them to a wallet app); show it in Downloads.
                Intent downloads = new Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS);
                downloads.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                app.startActivity(downloads);
                return true;
            }
            Uri target = Uri.parse(uri);
            if ("file".equals(target.getScheme())) {
                target = androidx.core.content.FileProvider.getUriForFile(app, app.getPackageName() + ".fileprovider", new File(target.getPath()));
            }
            Intent view = new Intent(Intent.ACTION_VIEW);
            view.setDataAndType(target, mime);
            view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            Intent chooser = Intent.createChooser(view, "Open with");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(chooser);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "open " + e.getMessage());
            return false;
        }
    }

    static void sendChat(String peerId, String text, String wanted) throws Exception { sendChat(peerId, text, wanted, null); }

    /** reply: the quoted message as {id, text, from}; from is the quoted author's device id. */
    static void sendChat(String peerId, String text, String wanted, JSONObject reply) throws Exception {
        if (text == null || text.trim().isEmpty()) throw new IllegalArgumentException("Nothing to send");
        Peer peer = requireKnown(peerId);
        String id = wanted != null && wanted.matches("[0-9a-zA-Z_-]{6,40}") && !duplicate(wanted) ? wanted : shortId();
        long ts = System.currentTimeMillis();
        JSONObject msg = new JSONObject();
        msg.put("type", "chat");
        msg.put("id", id);
        msg.put("text", text);
        msg.put("from", myId);
        msg.put("name", myName);
        msg.put("ts", ts);
        JSONObject quote = cleanReply(reply);
        if (quote != null) msg.put("reply", quote);
        boolean sent = deliver(peer, msg, true);
        JSObject ev = eventOf(msg, peerId, true);
        ev.put("receipt", sent ? "sent" : "queued");
        ev.put("seen", true);
        record(ev);
        emit(ev);
        if (LinkPreview.firstUrl(text) != null) {
            final String sentId = id;
            previewer.execute(() -> previewLater(peerId, sentId, text));
        }
    }

    // ── Offline link previews ────────────────────────────────────────────────────────────────
    // The message goes out at once; the card follows when this phone has fetched it (it may have internet
    // while the other phone doesn't). One fetch at a time, short timeouts, small caps; any failure = no card.

    private static final ExecutorService previewer = Executors.newSingleThreadExecutor();

    private static void previewLater(String peerId, String id, String text) {
        try {
            String url = LinkPreview.firstUrl(text);
            if (url == null) return;
            String[] finalUrl = { url };
            byte[] html = fetch(url, LinkPreview.MAX_HTML, true, finalUrl);
            if (html == null && url.startsWith("http://")) html = fetch("https://" + url.substring(7), LinkPreview.MAX_HTML, true, finalUrl);
            if (html == null) return;
            LinkPreview.Page page = LinkPreview.parse(new String(html, StandardCharsets.UTF_8), finalUrl[0]);
            JSONObject preview = new JSONObject();
            preview.put("url", url);
            preview.put("title", page.title);
            preview.put("desc", page.desc);
            preview.put("site", page.site);
            if (!page.image.isEmpty()) {
                byte[] image = fetch(page.image, LinkPreview.MAX_IMAGE, false, new String[1]);
                String thumb = image == null ? null : previewThumb(image);
                if (thumb != null) preview.put("thumb", thumb);
            }
            JSONObject clean = LinkPreview.clean(preview, text);
            if (clean == null) return;
            synchronized (history) {
                for (JSONObject entry : history) {
                    if (id.equals(entry.optString("id")) && entry.optBoolean("mine")) entry.put("preview", clean);
                }
            }
            saveHistory();
            boolean rewritten = false;
            synchronized (outbox) {
                for (JSONObject item : outbox) {
                    JSONObject payload = item.optJSONObject("payload");
                    if (id.equals(item.optString("id")) && payload != null && "chat".equals(payload.optString("type"))) {
                        payload.put("preview", clean);
                        rewritten = true;
                    }
                }
            }
            JSObject ev = new JSObject();
            ev.put("type", "preview");
            ev.put("peerId", peerId);
            ev.put("id", id);
            ev.put("preview", JSObject.fromJSONObject(clean));
            emit(ev);
            if (rewritten) { saveOutbox(); return; }
            Peer peer = peers.get(peerId);
            if (peer == null) return;
            JSONObject frame = new JSONObject();
            frame.put("type", "preview");
            frame.put("id", id);
            frame.put("from", myId);
            frame.put("preview", clean);
            deliver(peer, frame, true);
        } catch (Exception e) {
            Log.i(TAG, "preview " + e.getMessage());
        }
    }

    /** GET with short timeouts, up to 4 redirects, and a hard byte cap. Null on any problem. */
    private static byte[] fetch(String url, int cap, boolean html, String[] finalUrl) {
        String at = url;
        for (int hop = 0; hop < 5; hop++) {
            java.net.HttpURLConnection conn = null;
            try {
                conn = (java.net.HttpURLConnection) new java.net.URL(at).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) NexusGo link preview");
                conn.setRequestProperty("Accept", html ? "text/html,application/xhtml+xml" : "image/*");
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String next = conn.getHeaderField("Location");
                    if (next == null) return null;
                    at = LinkPreview.resolve(at, next);
                    if (at.isEmpty()) return null;
                    continue;
                }
                if (code != 200) return null;
                String type = conn.getContentType() == null ? "" : conn.getContentType().toLowerCase(java.util.Locale.ROOT);
                if (html ? !type.contains("html") : !type.startsWith("image/")) return null;
                if (conn.getContentLengthLong() > cap && !html) return null;
                finalUrl[0] = at;
                try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) >= 0) {
                        int room = cap - out.size();
                        if (room <= 0) { if (html) break; return null; } // a page's head is at the top; an image must be whole
                        out.write(buf, 0, Math.min(n, room));
                    }
                    return out.toByteArray();
                }
            } catch (Exception e) {
                return null;
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        return null;
    }

    /** A small JPEG (max 320 px) as base64, under the receiver's cap, or null. */
    private static String previewThumb(byte[] image) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(image, 0, image.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
            int sample = 1;
            while (bounds.outWidth / sample > 640 || bounds.outHeight / sample > 640) sample *= 2;
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            Bitmap src = BitmapFactory.decodeByteArray(image, 0, image.length, opts);
            if (src == null) return null;
            int w = src.getWidth(), h = src.getHeight();
            float scale = Math.min(1f, 320f / Math.max(w, h));
            Bitmap scaled = scale < 1f ? Bitmap.createScaledBitmap(src, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), true) : src;
            String out = null;
            for (int quality : new int[] { 70, 50, 35 }) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                scaled.compress(Bitmap.CompressFormat.JPEG, quality, bos);
                String b64 = java.util.Base64.getEncoder().encodeToString(bos.toByteArray());
                if (b64.length() <= LinkPreview.MAX_THUMB_B64) { out = b64; break; }
            }
            if (scaled != src) scaled.recycle();
            src.recycle();
            return out;
        } catch (Throwable e) {
            return null; // includes OutOfMemoryError on a hostile image
        }
    }

    private static void onPreview(Peer peer, JSONObject msg) {
        String id = msg.optString("id");
        JSONObject clean = null;
        synchronized (history) {
            for (JSONObject entry : history) {
                if (!id.equals(entry.optString("id")) || entry.optBoolean("mine") || !peer.id.equals(entry.optString("peerId"))) continue;
                clean = LinkPreview.clean(msg.optJSONObject("preview"), entry.optString("text"));
                if (clean != null) { try { entry.put("preview", clean); } catch (Exception ignored) {} }
            }
        }
        if (clean == null) return;
        saveHistory();
        JSObject ev = new JSObject();
        ev.put("type", "preview");
        ev.put("peerId", peer.id);
        ev.put("id", id);
        try { ev.put("preview", JSObject.fromJSONObject(clean)); } catch (Exception e) { return; }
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
        File copy = sentCopy(id, name);
        if (copy != null) sentCopies.put(id, copy);
    }

    /** Files I sent are kept in app storage (files/sent/<id>/<name>) so they can be opened and shared later. */
    private static final Map<String, File> sentCopies = new ConcurrentHashMap<>();

    private static File sentCopy(String id, String name) {
        try {
            String safeId = id != null && id.matches("[0-9a-zA-Z_-]{1,64}") ? id : Integer.toHexString(String.valueOf(id).hashCode());
            String clean = (name == null ? "" : name).replaceAll("[^\\p{L}\\p{N}._ -]", "_").trim();
            if (clean.length() > 80) clean = clean.substring(clean.length() - 80);
            if (clean.isEmpty() || clean.startsWith(".")) clean = "file" + clean;
            File dir = new File(new File(app.getFilesDir(), "sent"), safeId);
            if (!dir.exists() && !dir.mkdirs()) return null;
            return new File(dir, clean);
        } catch (Exception e) {
            Log.w(TAG, "sent copy " + e.getMessage());
            return null;
        }
    }

    private static void appendSent(String id, String data, long at) {
        File copy = sentCopies.get(id);
        if (copy == null) return;
        try (java.io.RandomAccessFile raf = new java.io.RandomAccessFile(copy, "rw")) {
            byte[] bytes = java.util.Base64.getDecoder().decode(data);
            raf.seek(at >= 0 ? at : raf.length());
            raf.write(bytes);
        } catch (Exception e) {
            Log.w(TAG, "keep sent copy " + e.getMessage());
            sentCopies.remove(id);
            dropSent(copy);
        }
    }

    /** Removes a kept copy of a file I sent, and its folder. */
    private static void dropSent(File copy) {
        if (copy == null) return;
        File dir = copy.getParentFile();
        copy.delete();
        if (dir != null && "sent".equals(dir.getParentFile() == null ? "" : dir.getParentFile().getName())) dir.delete();
    }

    static void filePart(String peerId, String id, String data, long at) throws Exception {
        Peer peer = requireLinked(peerId);
        JSONObject msg = new JSONObject();
        msg.put("type", "file-part");
        msg.put("id", id);
        msg.put("data", data);
        if (at >= 0) msg.put("at", at);
        msg.put("from", myId);
        write(peer.link, msg);
        appendSent(id, data, at);
        dataSaved.addSent((data == null ? 0 : data.length()) * 3L / 4L, System.currentTimeMillis());
        saveDataSaved();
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
        File copy = sentCopies.remove(id);
        if (copy != null) {
            if (copy.length() == size) ev.put("uri", Uri.fromFile(copy).toString());
            else dropSent(copy);
        }
        record(ev);
        emit(ev);
    }

    static void fileCancel(String peerId, String id) {
        if (id != null) {
            cancelledOut.add(id);
            pausedOut.remove(id);
            pausedIn.remove(id);
            if (outQueue.remove(id)) saveOutQueue();
            dropSent(sentCopies.remove(id));
            Socket out = outStreams.remove(id);
            if (out != null) try { out.close(); } catch (Exception ignored) {}
        }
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
                    applyPower();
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
                    if (peer != null) heardRoom(peer, msg.optJSONObject("room"));
                    if (peer != null) {
                        // Answer a new neighbour's beacon right away (once, unicast) so it finds us now, not on our next 2 s tick.
                        long now = System.currentTimeMillis();
                        if (msg.optBoolean("beacon") && !authed(peer) && now - peer.repliedAt > 1500 && !host.isEmpty()) {
                            peer.repliedAt = now;
                            try { sendTo(beaconBytes(false), host); } catch (Exception ignored) {}
                        }
                        considerDial(peer);
                    }
                }
            } catch (Exception e) {
                if (running) Log.w(TAG, "udp " + e.getMessage());
                sleep(1000);
            }
        }
    }

    private static int burst = 4;

    private static void beacon() {
        burst = 4;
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
                    if (authed(peer)) {
                        try { write(peer.link, new JSONObject().put("type", "ping")); } catch (Exception ignored) {}
                    }
                }
                announceRoom(false);
                if (!liveTransfers.isEmpty()) showTransfers(); // drops paused or vanished transfers
                boolean roomsChanged;
                String lostRoom = null;
                synchronized (rooms) {
                    roomsChanged = rooms.expire(now);
                    if (rooms.hostGone(now)) { lostRoom = rooms.joinedId; rooms.leave(); roomsChanged = true; }
                }
                if (lostRoom != null) {
                    JSObject closed = new JSObject();
                    closed.put("type", "room-closed");
                    closed.put("room", lostRoom);
                    closed.put("reason", "lost");
                    emit(closed);
                }
                if (roomsChanged) emitRooms();
                for (Peer peer : peers.values()) {
                    boolean online = authed(peer) || (peer.verified && now - peer.seen < ONLINE_MS);
                    if (peer.online != online) {
                        peer.online = online;
                        if (!online) peer.noticed = 0;
                        changed = true;
                    }
                }
                if (changed) emitState();
                applyPower();
                // A quick burst right after start, then the steady 2 s beat: phones that open the app together see each other in under a second.
                // With the screen off and nothing moving, the beat slows (see PowerPolicy).
                nap(burst > 0 ? 350 : power.beaconMs(transferring(), System.currentTimeMillis()));
                if (burst > 0) burst--;
            } catch (Exception e) {
                Log.w(TAG, "beacon " + e.getMessage());
                sleep(2000);
            }
        }
    }

    private static void considerDial(Peer peer) {
        if (isBlocked(peer.id)) return;
        if (tcpPort <= 0 || authed(peer) || peer.host == null || peer.host.isEmpty() || peer.port <= 0) return;
        // The lower device id opens the socket. One direction avoids two links tearing each other down.
        if (myId.compareTo(peer.id) > 0) return;
        tryLink(peer);
    }

    private static void tryLink(Peer peer) {
        if (peer == null || authed(peer) || isBlocked(peer.id)) return;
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
            socket.setSoTimeout(LINK_TIMEOUT_MS);
            socket.setKeepAlive(true);
            InputStream raw = socket.getInputStream();
            java.io.PrintWriter out = writer(socket);
            link = new Link(socket, out);
            link.initiator = initiator;
            if (initiator) sendHello(link);
            String first = readRawLine(raw);
            if (first == null) throw new java.io.EOFException("closed");
            if (!initiator && first.startsWith("{\"type\":\"file-stream\"")) {
                receiveStream(socket, raw, new JSONObject(first));
                return;
            }
            java.io.BufferedReader in = new java.io.BufferedReader(new java.io.InputStreamReader(raw, StandardCharsets.UTF_8), 1 << 16);
            String line = first;
            for (; line != null; line = in.readLine()) {
                JSONObject msg;
                try { msg = new JSONObject(line); } catch (Exception ignored) { continue; }
                link.lastRx = System.currentTimeMillis();
                String type = msg.optString("type");
                if ("ping".equals(type)) {
                    if (link.peer != null && link.proved) link.peer.seen = link.lastRx;
                    continue;
                }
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
            pauseIncoming(link.peer.id);
            roomUnlinked(link.peer);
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
        if (!myAvatar.isEmpty()) hello.put("avatar", myAvatar);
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
        if (msg.has("avatar")) peer.avatar = cleanAvatar(msg.optString("avatar"));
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
        if (isBlocked(link.peer.id)) {
            try { link.socket.close(); } catch (Exception ignored) {}
            return;
        }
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
            boolean currentStale = System.currentTimeMillis() - current.lastRx > STALE_MS;
            if (currentShouldLive && !mineShouldLive && !currentStale) {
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
        resendUnacked(link.peer);
        sendTrace(link.peer);
        roomLinked(link.peer);
        emitState();
    }

    private static void onMessage(Peer peer, JSONObject msg) {
        if (peer == null || isBlocked(peer.id)) return;
        try {
            String type = msg.optString("type");
            if ("trace".equals(type)) { onTrace(peer, msg); return; }
            if (type.startsWith("room-")) { onRoom(peer, msg); return; }
            if ("rename".equals(type)) {
                String previous = peer.name;
                applyRev(peer, msg.optString("name"), msg.optInt("rev"), previous, peer.rev);
                savePeers();
                emitState();
                return;
            }
            if ("profile".equals(type)) {
                peer.about = msg.optString("about", "");
                if (msg.has("avatar")) peer.avatar = cleanAvatar(msg.optString("avatar"));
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
                String state = "read".equals(msg.optString("state")) ? "read" : "delivered";
                List<String> got = new ArrayList<>();
                JSONArray many = msg.optJSONArray("ids");
                if (many != null) for (int i = 0; i < many.length(); i++) got.add(many.optString(i));
                else got.add(msg.optString("id"));
                long readAt = System.currentTimeMillis();
                updateReceipts(peer.id, got, state, readAt);
                for (String id : got) {
                    JSObject ev = new JSObject();
                    ev.put("type", "receipt");
                    ev.put("peerId", peer.id);
                    ev.put("id", id);
                    ev.put("state", state);
                    if ("read".equals(state)) ev.put("readAt", readAt);
                    emit(ev);
                }
                return;
            }
            if ("nudge".equals(type)) {
                onNudge(peer, msg);
                return;
            }
            if ("preview".equals(type)) {
                onPreview(peer, msg);
                return;
            }
            if ("nudge-ack".equals(type)) {
                JSObject ev = new JSObject();
                ev.put("type", "nudge-ack");
                ev.put("peerId", peer.id);
                ev.put("state", "off".equals(msg.optString("state")) ? "off" : "rang");
                ev.put("name", peer.name);
                emit(ev);
                return;
            }
            if ("react".equals(type) || "delete".equals(type) || "edit".equals(type)) {
                HistoryOps.Inbound result;
                synchronized (history) { result = HistoryOps.inbound(history, peer.id, msg); }
                if (result == null) return;
                saveHistory();
                dropFile(result.file);
                emit(JSObject.fromJSONObject(result.event));
                return;
            }
            if ("chat".equals(type)) {
                if (traceExpired(peer.id, msg.optLong("ts", System.currentTimeMillis()))) {
                    // Older than the Leaves-no-trace window: acknowledge it so nobody resends, and don't keep it.
                    write(peer.link, receiptJson(msg.optString("id"), "delivered"));
                    return;
                }
                if (duplicate(msg.optString("id"))) {
                    write(peer.link, receiptJson(msg.optString("id"), "delivered"));
                    return;
                }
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
                Incoming pending = incoming.get(safeId(msg.optString("id")));
                if (pending != null && pending.stream) return; // the stream socket finishes it
                finishIncoming(peer, msg.optString("id"));
                return;
            }
            if ("file-pause".equals(type)) {
                // The sender paused. Keep the partial; show a paused card at what we already have.
                String pid = safeId(msg.optString("id"));
                pausedIn.add(pid);
                Incoming file = incoming.get(pid);
                long have = file != null ? file.have : new File(partDir(), "nx-" + pid).length();
                JSObject ev = new JSObject();
                ev.put("type", "file-paused");
                ev.put("peerId", peer.id);
                ev.put("id", pid);
                ev.put("name", file != null ? file.name : msg.optString("name", "file"));
                ev.put("size", file != null ? file.size : msg.optLong("size"));
                ev.put("sent", have);
                ev.put("mine", false);
                emit(ev);
                return;
            }
            if ("file-hold".equals(type)) { pauseSend(msg.optString("id")); return; }
            if ("file-go".equals(type)) { resumeSend(msg.optString("id")); return; }
            if ("file-cancel".equals(type)) {
                pausedIn.remove(msg.optString("id"));
                Incoming file = incoming.remove(msg.optString("id"));
                if (file == null) {
                    // A paused file has no open handle; drop its partial now rather than in a week.
                    String cid = safeId(msg.optString("id"));
                    if (!cid.isEmpty()) { new File(partDir(), "nx-" + cid).delete(); new File(partDir(), "nx-" + cid + ".meta").delete(); }
                }
                if (file != null) closeIncoming(file, true);
                JSObject ev = new JSObject();
                ev.put("type", "file-cancelled");
                ev.put("peerId", peer.id);
                ev.put("id", msg.optString("id"));
                emit(ev);
                holdWake(false);
                return;
            }
            if ("file-have".equals(type)) {
                java.util.concurrent.CompletableFuture<Long> waiter = offsetWait.remove(msg.optString("id"));
                if (waiter != null) waiter.complete(-3L);
                return;
            }
            if ("file-full".equals(type)) {
                java.util.concurrent.CompletableFuture<Long> waiter = offsetWait.remove(msg.optString("id"));
                if (waiter != null) waiter.complete(-2L);
                return;
            }
            if ("file-nack".equals(type)) {
                JSObject ev = new JSObject();
                ev.put("type", "file-nack");
                ev.put("peerId", peer.id);
                ev.put("id", msg.optString("id"));
                ev.put("sent", msg.optLong("offset"));
                emit(ev);
                return;
            }
            if ("file-offset".equals(type)) {
                java.util.concurrent.CompletableFuture<Long> waiter = offsetWait.remove(msg.optString("id"));
                if (waiter != null) {
                    waiter.complete(msg.optLong("offset"));
                    return;
                }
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
        Incoming stale = incoming.remove(id);
        if (stale != null) {
            closeIncoming(stale, false);
            // A stream left over from before a drop may still be waiting on a dead socket: end it now, so its
            // timeout can't later tear down the resumed transfer.
            Socket old = stale.sock;
            if (old != null) try { old.close(); } catch (Exception ignored) {}
            holdWake(false);
        }
        if (duplicate(msg.optString("id"))) {
            // Already saved. Tell the sender to skip straight to the end.
            JSONObject done = new JSONObject();
            done.put("type", "file-offset");
            done.put("id", msg.optString("id"));
            done.put("offset", msg.optLong("size"));
            write(peer.link, done);
            write(peer.link, receiptJson(msg.optString("id"), "delivered"));
            return;
        }
        String theirSha = msg.optString("sha", "");
        if (HashIndex.validSha(theirSha) && msg.optLong("size") > 0) {
            String local = localCopy(theirSha, msg.optLong("size"));
            if (local != null) { answerHave(peer, msg, theirSha, local); return; }
        }
        long wantSize = msg.optLong("size");
        if (wantSize > 0) {
            // Bytes land in partDir() first and are then moved to Downloads tail-first (moveTailFirst), so the
            // file only needs its own size free, plus a small margin.
            long free = partDir().getUsableSpace();
            File partial = new File(partDir(), "nx-" + id);
            long have0 = partial.exists() ? Math.min(partial.length(), wantSize) : 0;
            long need = (wantSize - have0) + (32L << 20);
            if (free < need) {
                JSONObject full = new JSONObject();
                full.put("type", "file-full");
                full.put("id", msg.optString("id"));
                full.put("need", need);
                full.put("free", free);
                write(peer.link, full);
                JSObject ev = new JSObject();
                ev.put("type", "file-failed");
                ev.put("peerId", peer.id);
                ev.put("id", msg.optString("id"));
                ev.put("name", msg.optString("name", "file"));
                ev.put("text", "Not enough storage to receive " + msg.optString("name", "the file") + ". Free up " + readableSize(need - free) + " and ask them to send it again.");
                ev.put("mine", false);
                emit(ev);
                return;
            }
        }
        pausedIn.remove(id);
        Incoming file = new Incoming();
        file.peerId = peer.id;
        file.sum = msg.optBoolean("sum", false);
        file.stream = msg.optBoolean("stream", false);
        file.token = msg.optString("token", "");
        file.name = msg.optString("name", "file");
        file.mime = msg.optString("mime", "application/octet-stream");
        file.size = msg.optLong("size");
        file.ms = msg.optLong("ms");
        file.file = new File(partDir(), "nx-" + id);
        File meta = new File(partDir(), "nx-" + id + ".meta");
        if (meta.exists() && file.file.exists()) {
            try {
                JSONObject old = new JSONObject(readText(meta));
                if (old.optLong("size") == file.size && file.name.equals(old.optString("name"))) {
                    file.have = file.file.length();
                }
            } catch (Exception ignored) {}
        }
        if (file.have > file.size && file.size > 0) file.have = 0;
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
        if (file == null) {
            nack(peer, msg.optString("id"), -1);
            return;
        }
        long at = msg.optLong("at", -1);
        if (at >= 0 && at != file.have) {
            if (at < file.have) {
                if (file.out != null) { file.out.close(); file.out = null; }
                try (java.io.RandomAccessFile raf = new java.io.RandomAccessFile(file.file, "rw")) { raf.setLength(at); }
                file.have = at;
            } else {
                nack(peer, msg.optString("id"), file.have);
                return;
            }
        }
        if (file.out == null) file.out = new FileOutputStream(file.file, file.have > 0);
        byte[] bytes = java.util.Base64.getDecoder().decode(msg.optString("data"));
        file.out.write(bytes);
        file.have += bytes.length;
        dataSaved.addReceived(bytes.length, System.currentTimeMillis());
        saveDataSaved();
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
        Incoming file = incoming.get(id);
        if (file == null) {
            if (!duplicate(rawId)) nack(peer, rawId, -1);
            return;
        }
        try {
            if (file.out != null) {
                file.out.flush();
                file.out.getFD().sync();
                file.out.close();
                file.out = null;
            }
        } catch (Exception e) {
            Log.w(TAG, "flush " + e.getMessage());
        }
        if (file.size > 0 && file.file.length() != file.size) {
            Log.w(TAG, "short file " + file.file.length() + "/" + file.size);
            incoming.remove(id);
            nack(peer, rawId, file.file.length());
            return;
        }
        incoming.remove(id);
        holdWake(false);
        try {
            new File(partDir(), "nx-" + id + ".meta").delete();
            String audio = null;
            if (file.mime != null && file.mime.startsWith("audio/") && file.file.length() <= 8L * 1024L * 1024L) {
                audio = java.util.Base64.getEncoder().encodeToString(readFully(file.file));
            }
            String thumb = thumbnail(file.file, file.mime);
            String[] savedAt = publish(file);
            String saved = savedAt[0];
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
            ev.put("uri", savedAt[1]);
            if (!file.sha.isEmpty()) {
                ev.put("sha", file.sha);
                hashes.put(savedAt[1], file.sha, file.size > 0 ? file.size : file.file.length(), modifiedOf(Uri.parse(savedAt[1])), file.name, System.currentTimeMillis());
                hashes.saveIfDirty();
            }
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
        if (link == null) throw new java.io.IOException("Not linked");
        synchronized (link) {
            if (link.out == null) throw new java.io.IOException("Link closed");
            link.out.println(msg.toString());
            link.out.flush();
            if (link.out.checkError()) {
                try { link.socket.close(); } catch (Exception ignored) {}
                throw new java.io.IOException("Link lost");
            }
        }
    }

    // ── Native file streaming ─────────────────────────────────────────────

    /** Reads one '\n'-terminated line straight from the socket, so no bytes after it are buffered away. */
    private static String readRawLine(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream line = new ByteArrayOutputStream(256);
        while (true) {
            int b = in.read();
            if (b < 0) return line.size() == 0 ? null : line.toString("UTF-8");
            if (b == '\n') return line.toString("UTF-8");
            line.write(b);
            if (line.size() > 4 * 1024 * 1024) throw new java.io.IOException("Line too long");
        }
    }

    private static void receiveStream(Socket socket, InputStream raw, JSONObject head) {
        String rawId = head.optString("id");
        String id = safeId(rawId);
        Incoming file = incoming.get(id);
        long moved = 0;
        try {
            if (file == null || !file.stream || file.token.isEmpty() || isBlocked(file.peerId) || !file.token.equals(head.optString("token"))) {
                Log.w(TAG, "stream rejected " + id);
                return;
            }
            Peer peer = peers.get(file.peerId);
            long at = head.optLong("offset", 0);
            file.sock = socket;
            synchronized (file) {
                if (file.out != null) { file.out.close(); file.out = null; }
                if (at != file.have) {
                    if (at > file.have) return;
                    try (java.io.RandomAccessFile raf = new java.io.RandomAccessFile(file.file, "rw")) { raf.setLength(at); }
                    file.have = at;
                }
                file.out = new FileOutputStream(file.file, file.have > 0);
            }
            socket.setSoTimeout(30_000);
            byte[] buf = new byte[STREAM_BUF];
            long lastEmit = 0;
            java.security.MessageDigest digest = null;
            if (file.sum) {
                digest = java.security.MessageDigest.getInstance("SHA-256");
                if (file.have > 0) {
                    // Resuming: the checksum covers the whole file, so fold in what is already on disk.
                    try (InputStream old = new FileInputStream(file.file)) {
                        long left = file.have;
                        while (left > 0) {
                            int n = old.read(buf, 0, (int) Math.min(buf.length, left));
                            if (n < 0) throw new java.io.IOException("Partial file shorter than expected");
                            digest.update(buf, 0, n);
                            left -= n;
                        }
                    }
                }
            }
            while (file.have < file.size) {
                int n = raw.read(buf, 0, (int) Math.min(buf.length, file.size - file.have));
                if (n < 0) break;
                file.out.write(buf, 0, n);
                if (digest != null) digest.update(buf, 0, n);
                file.have += n;
                moved += n;
                long now = System.currentTimeMillis();
                if (now - lastEmit > 250) {
                    lastEmit = now;
                    emitProgress(file.peerId, rawId, file.name, file.have, file.size, false);
                }
            }
            if (file.have >= file.size && peer != null) {
                emitProgress(file.peerId, rawId, file.name, file.have, file.size, false);
                if (digest != null) {
                    byte[] theirs = new byte[32];
                    int got = 0;
                    while (got < 32) {
                        int n = raw.read(theirs, got, 32 - got);
                        if (n < 0) break;
                        got += n;
                    }
                    byte[] mine = digest.digest();
                    if (got == 32) file.sha = HashIndex.hex(mine);
                    if (got < 32 || !java.security.MessageDigest.isEqual(theirs, mine)) {
                        Log.w(TAG, "checksum mismatch " + id);
                        incoming.remove(id);
                        closeIncoming(file, true);
                        new File(partDir(), "nx-" + id + ".meta").delete();
                        holdWake(false);
                        try { socket.getOutputStream().write('X'); socket.getOutputStream().flush(); } catch (Exception ignored) {}
                        emitProgress(file.peerId, rawId, file.name, 0, file.size, false);
                        JSObject ev = new JSObject();
                        ev.put("type", "file-failed");
                        ev.put("peerId", file.peerId);
                        ev.put("id", rawId);
                        ev.put("name", file.name);
                        ev.put("text", file.name + " arrived damaged, so I threw it away. Ask them to send it again.");
                        ev.put("mine", false);
                        emit(ev);
                        return;
                    }
                }
                if (incoming.get(id) != file) {
                    // A newer begin replaced this transfer meanwhile. No 'K': the sender resumes and the newer one finishes.
                    Log.w(TAG, "stream superseded " + id);
                    return;
                }
                finishIncoming(peer, rawId);
                if (!duplicate(rawId)) { Log.w(TAG, "not saved " + id); return; } // only ack what was really saved
                try { socket.getOutputStream().write('K'); socket.getOutputStream().flush(); } catch (Exception ignored) {}
            } else {
                Log.i(TAG, "stream paused " + file.have + "/" + file.size);
                pauseOne(id, file);
            }
        } catch (Exception e) {
            Log.i(TAG, "stream " + e.getMessage());
            if (file != null) pauseOne(id, file);
        } finally {
            try { socket.close(); } catch (Exception ignored) {}
            if (moved > 0) { dataSaved.addReceived(moved, System.currentTimeMillis()); flushDataSaved(); }
        }
    }

    private static void pauseOne(String id, Incoming file) {
        if (!incoming.remove(id, file)) return; // only this stream's own transfer, never a newer one for the same id
        closeIncoming(file, false);
        holdWake(false);
        if (pausedIn.contains(id)) return; // the paused card stays
        JSObject ev = new JSObject();
        ev.put("type", "file-cancelled");
        ev.put("peerId", file.peerId);
        ev.put("id", id);
        emit(ev);
    }

    private static void emitProgress(String peerId, String id, String name, long sent, long size, boolean mine) {
        JSObject ev = new JSObject();
        ev.put("type", "file-progress");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("name", name);
        ev.put("sent", sent);
        ev.put("size", size);
        ev.put("mine", mine);
        emit(ev);
        trackTransfer(id, sent, size, mine);
    }

    private static void emitWaiting(String peerId, String id, String name, boolean on) {
        JSObject ev = new JSObject();
        ev.put("type", "file-waiting");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("name", name);
        ev.put("on", on);
        emit(ev);
    }

    /** Starts sending a picked file. Returns at once; progress comes as events. */
    /** Send to many: every item to every phone, phone by phone, as separate transfers. */
    static <T> java.util.List<java.util.Map.Entry<String, T>> fanOut(java.util.List<String> peerIds, java.util.List<T> items) {
        java.util.List<java.util.Map.Entry<String, T>> out = new java.util.ArrayList<>();
        java.util.Set<String> seen = new java.util.LinkedHashSet<>(peerIds);
        for (String peer : seen) {
            if (peer == null || peer.isEmpty()) continue;
            for (T item : items) out.add(new java.util.AbstractMap.SimpleImmutableEntry<>(peer, item));
        }
        return out;
    }

    static JSObject sendUri(String peerId, Uri uri) {
        String name = "file";
        long size = -1;
        try (android.database.Cursor c = app.getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int n = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                int z = c.getColumnIndex(android.provider.OpenableColumns.SIZE);
                if (n >= 0 && !c.isNull(n)) name = c.getString(n);
                if (z >= 0 && !c.isNull(z)) size = c.getLong(z);
            }
        } catch (Exception e) {
            Log.w(TAG, "query " + e.getMessage());
        }
        String mime = app.getContentResolver().getType(uri);
        if (mime == null || mime.isEmpty()) mime = "application/octet-stream";
        String id = randomHex(6);
        final String fName = name;
        final String fMime = mime;
        final long fSize = size;
        OutQueue.Entry entry = new OutQueue.Entry();
        entry.id = id; entry.peerId = peerId; entry.uri = uri.toString(); entry.name = name; entry.mime = mime; entry.size = size;
        outQueue.put(entry);
        saveOutQueue();
        executor.execute(() -> streamWithRetry(peerId, id, uri, fName, fMime, fSize));
        JSObject ret = new JSObject();
        ret.put("id", id);
        ret.put("name", name);
        ret.put("mime", mime);
        ret.put("size", size);
        return ret;
    }

    private static void streamWithRetry(String peerId, String id, Uri uri, String name, String mime, long knownSize) {
        if (!runningOut.add(id)) return;
        try {
            streamLoop(peerId, id, uri, name, mime, knownSize);
        } finally {
            runningOut.remove(id);
            outSent.remove(id);
            if (!pausedOut.contains(id) && outQueue.remove(id)) saveOutQueue();
        }
    }

    private static void streamLoop(String peerId, String id, Uri uri, String name, String mime, long knownSize) {
        long size = knownSize;
        try {
            if (size < 0) size = countBytes(uri);
        } catch (Exception e) {
            failOut(peerId, id, name, "Could not read the file");
            return;
        }
        int damaged = 0;
        for (int attempt = 1; attempt <= 8 && !cancelledOut.contains(id); attempt++) {
            if (pausedOut.contains(id)) {
                if (!parkPaused(peerId, id, name, size)) return;
                attempt = 0; // a resume starts fresh
                continue;
            }
            try {
                streamOnce(peerId, id, uri, name, mime, size);
                return;
            } catch (NoRoom e) {
                failOut(peerId, id, name, "The other phone doesn't have enough free storage for " + name + " (" + readableSize(size) + "). Ask them to free up some space, then send it again.");
                return;
            } catch (Exception e) {
                if (cancelledOut.remove(id)) return;
                if (pausedOut.contains(id)) { attempt--; continue; }
                if (e instanceof ChecksumMismatch && ++damaged >= 3) {
                    failOut(peerId, id, name, name + " kept arriving damaged. Check the Wi-Fi connection and try again.");
                    return;
                }
                Log.i(TAG, "send " + name + " attempt " + attempt + ": " + e.getMessage());
                JSObject gone = new JSObject();
                gone.put("type", "file-cancelled");
                gone.put("peerId", peerId);
                gone.put("id", id);
                emit(gone);
                emitWaiting(peerId, id, name, true);
                Peer peer = peers.get(peerId);
                long until = System.currentTimeMillis() + 30L * 60_000L;
                sleep(1500);
                while (peer != null && !authed(peer) && !cancelledOut.contains(id) && !pausedOut.contains(id) && System.currentTimeMillis() < until) sleep(1000);
                emitWaiting(peerId, id, name, false);
            }
        }
        if (!cancelledOut.remove(id)) failOut(peerId, id, name, "Could not send " + name);
    }

    /** Waits while paused. Returns false if the send was cancelled meanwhile. */
    private static boolean parkPaused(String peerId, String id, String name, long size) {
        Long sent = outSent.get(id);
        OutQueue.Entry entry = outQueue.get(id);
        long at = sent != null ? sent : entry != null ? entry.sent : 0;
        emitPaused(peerId, id, name, at, size);
        while (pausedOut.contains(id) && !cancelledOut.contains(id)) sleep(400);
        if (cancelledOut.remove(id)) return false;
        // Wait for the link before trying, so a resume while offline doesn't burn attempts.
        Peer peer = peers.get(peerId);
        while (peer != null && !authed(peer) && !cancelledOut.contains(id) && !pausedOut.contains(id)) sleep(1000);
        return !cancelledOut.remove(id);
    }

    private static void emitPaused(String peerId, String id, String name, long sent, long size) {
        liveTransfers.remove(id);
        showTransfers();
        JSObject ev = new JSObject();
        ev.put("type", "file-paused");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("name", name);
        ev.put("sent", sent);
        ev.put("size", size);
        ev.put("mine", true);
        emit(ev);
    }

    private static void saveOutQueue() {
        if (app != null) prefs().edit().putString("outq", outQueue.toJson()).apply();
    }

    private static JSONArray pausedArray() {
        JSONArray arr = new JSONArray();
        for (OutQueue.Entry e : outQueue.all()) {
            if (!e.paused) continue;
            try {
                Long live = outSent.get(e.id);
                arr.put(new JSONObject().put("id", e.id).put("peerId", e.peerId).put("name", e.name)
                    .put("size", e.size).put("sent", live != null ? live : e.sent).put("mine", true));
            } catch (Exception ignored) {}
        }
        return arr;
    }

    /** Pauses a send from this phone, or asks the other phone to pause one it is sending. */
    static void pauseTransfer(String peerId, String id) {
        if (id == null || id.isEmpty()) return;
        if (outQueue.get(id) != null) { pauseSend(id); return; }
        tellPeer(peerId, "file-hold", id);
    }

    static void resumeTransfer(String peerId, String id) {
        if (id == null || id.isEmpty()) return;
        if (outQueue.get(id) != null) { resumeSend(id); return; }
        tellPeer(peerId, "file-go", id);
    }

    private static void tellPeer(String peerId, String type, String id) {
        Peer peer = peers.get(peerId);
        if (peer == null || !authed(peer)) return;
        try { write(peer.link, new JSONObject().put("type", type).put("id", id)); } catch (Exception ignored) {}
    }

    private static void pauseSend(String id) {
        OutQueue.Entry entry = outQueue.get(id);
        if (entry == null || !pausedOut.add(id)) return;
        Long sent = outSent.get(id);
        outQueue.setPaused(id, true, sent == null ? -1 : sent);
        saveOutQueue();
        // Tell the receiver first so it keeps a "Paused" card, then close the stream; the partial stays.
        Peer peer = peers.get(entry.peerId);
        if (peer != null && authed(peer)) {
            try {
                write(peer.link, new JSONObject().put("type", "file-pause").put("id", id)
                    .put("name", entry.name).put("size", entry.size));
            } catch (Exception ignored) {}
        }
        Socket out = outStreams.remove(id);
        if (out != null) try { out.close(); } catch (Exception ignored) {}
        if (!runningOut.contains(id)) emitPaused(entry.peerId, id, entry.name, entry.sent, entry.size);
    }

    private static void resumeSend(String id) {
        OutQueue.Entry entry = outQueue.get(id);
        if (entry == null) return;
        pausedOut.remove(id);
        outQueue.setPaused(id, false, -1);
        saveOutQueue();
        emitProgress(entry.peerId, id, entry.name, entry.sent, entry.size, true);
        if (!runningOut.contains(id)) {
            Uri uri = Uri.parse(entry.uri);
            executor.execute(() -> streamWithRetry(entry.peerId, id, uri, entry.name, entry.mime, entry.size));
        }
    }

    /** After a restart: paused sends wait for a tap; interrupted ones carry on from the receiver's offset. */
    private static void resumeQueued() {
        for (OutQueue.Entry e : outQueue.all()) {
            if (peers.get(e.peerId) == null) { outQueue.remove(e.id); continue; }
            if (e.paused) { pausedOut.add(e.id); continue; }
            Uri uri = Uri.parse(e.uri);
            executor.execute(() -> streamWithRetry(e.peerId, e.id, uri, e.name, e.mime, e.size));
        }
        saveOutQueue();
    }

    private static void failOut(String peerId, String id, String name, String text) {
        liveTransfers.remove(id);
        JSObject ev = new JSObject();
        ev.put("type", "file-failed");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("name", name);
        ev.put("text", text);
        emit(ev);
    }

    private static long countBytes(Uri uri) throws Exception {
        try (InputStream in = app.getContentResolver().openInputStream(uri)) {
            if (in == null) throw new java.io.IOException("Unreadable");
            byte[] buf = new byte[STREAM_BUF];
            long total = 0;
            int n;
            while ((n = in.read(buf)) >= 0) total += n;
            return total;
        }
    }

    private static void streamOnce(String peerId, String id, Uri uri, String name, String mime, long size) throws Exception {
        Peer peer = requireLinked(peerId);
        String token = randomHex(16);
        java.util.concurrent.CompletableFuture<Long> offset = new java.util.concurrent.CompletableFuture<>();
        offsetWait.put(id, offset);
        JSONObject begin = new JSONObject();
        begin.put("type", "file-begin");
        begin.put("id", id);
        begin.put("name", name);
        begin.put("mime", mime);
        begin.put("size", size);
        begin.put("ms", 0);
        begin.put("from", myId);
        begin.put("stream", true);
        begin.put("sum", true);
        begin.put("token", token);
        String sha = shaFor(uri, size, id);
        if (sha != null) begin.put("sha", sha); // older phones ignore it and take the bytes as before
        long have;
        try {
            write(peer.link, begin);
            have = offset.get(10, java.util.concurrent.TimeUnit.SECONDS);
        } finally {
            offsetWait.remove(id);
        }
        if (have == -2) throw new NoRoom();
        if (have == -3) { recordSkipped(peerId, id, uri, name, mime, size, sha); return; }
        have = OutQueue.resumeFrom(have, size);
        outSent.put(id, have);
        holdWake(true);
        String streamedSha = null;
        long moved = 0;
        Socket socket = new Socket();
        try {
            socket.setSendBufferSize(STREAM_BUF);
            socket.connect(new InetSocketAddress(peer.host, peer.port), 5000);
            socket.setSoTimeout(30_000);
            outStreams.put(id, socket);
            OutputStream os = new java.io.BufferedOutputStream(socket.getOutputStream(), STREAM_BUF);
            // "type" must lead the line: the receiver checks this prefix before it parses anything.
            String headLine = "{\"type\":\"file-stream\",\"id\":" + JSONObject.quote(id)
                + ",\"token\":" + JSONObject.quote(token) + ",\"offset\":" + have + "}";
            os.write((headLine + "\n").getBytes(StandardCharsets.UTF_8));
            long sent = have;
            long lastEmit = 0;
            try (InputStream in = app.getContentResolver().openInputStream(uri)) {
                if (in == null) throw new java.io.IOException("Unreadable");
                byte[] buf = new byte[STREAM_BUF];
                java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
                // Resuming: the checksum covers the whole file, so read (not skip) the part the other phone already has.
                long skip = have;
                while (skip > 0) {
                    int k = in.read(buf, 0, (int) Math.min(buf.length, skip));
                    if (k < 0) throw new java.io.IOException("Source shorter");
                    digest.update(buf, 0, k);
                    skip -= k;
                }
                while (sent < size) {
                    if (cancelledOut.contains(id)) throw new java.io.IOException("Cancelled");
                    if (pausedOut.contains(id)) throw new java.io.IOException("Paused");
                    int n = in.read(buf, 0, (int) Math.min(buf.length, size - sent));
                    if (n < 0) break;
                    os.write(buf, 0, n);
                    digest.update(buf, 0, n);
                    sent += n;
                    moved += n;
                    long now = System.currentTimeMillis();
                    if (now - lastEmit > 250) {
                        outSent.put(id, sent);
                        lastEmit = now;
                        emitProgress(peerId, id, name, sent, size, true);
                    }
                }
                if (sent != size) throw new java.io.IOException("Source ended early");
                byte[] whole = digest.digest();
                streamedSha = HashIndex.hex(whole);
                os.write(whole);
            }
            os.flush();
            emitProgress(peerId, id, name, sent, size, true);
            socket.shutdownOutput();
            // The receiver closes once the file is saved; wait for that before calling it sent.
            InputStream back = socket.getInputStream();
            socket.setSoTimeout(300_000);
            int status = back.read();
            while (back.read() >= 0) { /* drain */ }
            if (status == 'X') throw new ChecksumMismatch();
        } finally {
            outStreams.remove(id);
            try { socket.close(); } catch (Exception ignored) {}
            holdWake(false);
            if (moved > 0) { dataSaved.addSent(moved, System.currentTimeMillis()); flushDataSaved(); }
        }
        JSONObject end = new JSONObject();
        end.put("type", "file-end");
        end.put("id", id);
        end.put("name", name);
        end.put("mime", mime);
        end.put("size", size);
        end.put("from", myId);
        try { write(peer.link, end); } catch (Exception ignored) {}
        JSObject ev = new JSObject();
        ev.put("type", "file");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("name", name);
        ev.put("mime", mime);
        ev.put("size", size);
        ev.put("ms", 0);
        ev.put("mine", true);
        ev.put("receipt", "sent");
        ev.put("seen", true);
        ev.put("uri", uri.toString());
        ev.put("ts", System.currentTimeMillis());
        String done = streamedSha != null ? streamedSha : sha;
        if (done != null) {
            ev.put("sha", done);
            hashes.put(uri.toString(), done, size, modifiedOf(uri), name, System.currentTimeMillis());
            hashes.saveIfDirty();
        }
        String thumb = thumbnailUri(uri, mime);
        if (thumb != null) ev.put("thumb", thumb);
        record(ev);
        emit(ev);
    }

    // ---- Smart sync ----

    static HashIndex hashes = new HashIndex(null);
    /** Skips and bytes they saved, for the data-saved counter. */
    static final java.util.concurrent.atomic.AtomicLong skippedBytes = new java.util.concurrent.atomic.AtomicLong();

    private static long modifiedOf(Uri uri) {
        try {
            if ("file".equals(uri.getScheme())) return new File(uri.getPath()).lastModified();
            try (android.database.Cursor c = app.getContentResolver().query(uri, new String[] { MediaStore.MediaColumns.DATE_MODIFIED }, null, null, null)) {
                if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getLong(0);
            }
        } catch (Exception ignored) {}
        return 0;
    }

    /** Size of a copy, or -1 when it's gone or unreadable. */
    private static long sizeOfUri(Uri uri) {
        try {
            if ("file".equals(uri.getScheme())) { File f = new File(uri.getPath()); return f.isFile() ? f.length() : -1; }
            try (android.database.Cursor c = app.getContentResolver().query(uri, new String[] { android.provider.OpenableColumns.SIZE }, null, null, null)) {
                if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getLong(0);
            }
        } catch (Exception ignored) {}
        return -1;
    }

    private static InputStream openUri(Uri uri) throws Exception {
        return "file".equals(uri.getScheme()) ? new FileInputStream(new File(uri.getPath())) : app.getContentResolver().openInputStream(uri);
    }

    /** The SHA-256 to offer before sending: cached, or computed now for files up to PREHASH_MAX. */
    private static String shaFor(Uri uri, long size, String id) {
        if (size <= 0) return null; // nothing to save on an empty file, and its bytes say nothing about which file it is
        long modified = modifiedOf(uri);
        String cached = hashes.cached(uri.toString(), size, modified);
        if (cached != null) return cached;
        if (size > HashIndex.PREHASH_MAX) return null; // hashed while it streams, so the next send can skip
        try (InputStream in = openUri(uri)) {
            if (in == null) return null;
            String sha = HashIndex.sha256(in, () -> cancelledOut.contains(id) || pausedOut.contains(id));
            if (sha != null) { hashes.put(uri.toString(), sha, size, modified, "", System.currentTimeMillis()); hashes.saveIfDirty(); }
            return sha;
        } catch (Exception e) {
            return null;
        }
    }

    /** A copy of these bytes this phone still has, checked on disk; stale index entries are dropped. */
    private static String localCopy(String sha, long size) {
        for (HashIndex.Entry e : hashes.find(sha, size)) {
            Uri u = Uri.parse(e.uri);
            long now = sizeOfUri(u);
            long mod = modifiedOf(u);
            if (now == size && (e.modified <= 0 || mod <= 0 || mod == e.modified)) return e.uri;
            hashes.remove(e.uri);
        }
        hashes.saveIfDirty();
        return null;
    }

    private static void answerHave(Peer peer, JSONObject msg, String sha, String local) throws Exception {
        String rawId = msg.optString("id");
        JSONObject have = new JSONObject();
        have.put("type", "file-have");
        have.put("id", rawId);
        write(peer.link, have);
        if (duplicate(rawId)) return;
        boolean here = seenHere(peer);
        JSObject ev = new JSObject();
        ev.put("type", "file");
        ev.put("peerId", peer.id);
        ev.put("id", rawId);
        ev.put("name", msg.optString("name", "file"));
        ev.put("mime", msg.optString("mime", "application/octet-stream"));
        ev.put("size", msg.optLong("size"));
        ev.put("ms", msg.optLong("ms"));
        ev.put("uri", local);
        ev.put("sha", sha);
        ev.put("skipped", true);
        ev.put("mine", false);
        ev.put("seen", here);
        ev.put("ts", System.currentTimeMillis());
        String thumb = thumbnailUri(Uri.parse(local), msg.optString("mime", ""));
        if (thumb != null) ev.put("thumb", thumb);
        record(ev);
        emit(ev);
        skippedBytes.addAndGet(Math.max(0, msg.optLong("size")));
        onSkipped(msg.optLong("size"));
        write(peer.link, receiptJson(rawId, here ? "read" : "delivered"));
    }

    private static void recordSkipped(String peerId, String id, Uri uri, String name, String mime, long size, String sha) {
        JSObject ev = new JSObject();
        ev.put("type", "file");
        ev.put("peerId", peerId);
        ev.put("id", id);
        ev.put("name", name);
        ev.put("mime", mime);
        ev.put("size", size);
        ev.put("ms", 0);
        ev.put("mine", true);
        ev.put("receipt", "delivered");
        ev.put("seen", true);
        ev.put("skipped", true);
        ev.put("uri", uri.toString());
        if (sha != null) ev.put("sha", sha);
        ev.put("ts", System.currentTimeMillis());
        String thumb = thumbnailUri(uri, mime);
        if (thumb != null) ev.put("thumb", thumb);
        record(ev);
        emit(ev); // the file event also clears the transfer card; no progress after it
        skippedBytes.addAndGet(Math.max(0, size));
        onSkipped(size);
    }

    /** Smart-sync skips count separately in the data-saved counter. */
    private static void onSkipped(long bytes) { dataSaved.addSkipped(bytes, System.currentTimeMillis()); saveDataSaved(); }

    static final DataSaved dataSaved = new DataSaved(null);
    private static long dataSavedAt;

    /** Written at most every 2 s while bytes flow, and always at the end of a transfer. */
    static void saveDataSaved() {
        long now = System.currentTimeMillis();
        if (now - dataSavedAt < 2000) return;
        dataSavedAt = now;
        flushDataSaved();
    }

    static void flushDataSaved() {
        dataSavedAt = System.currentTimeMillis();
        try { prefs().edit().putString("dataSaved", dataSaved.toJson().toString()).apply(); } catch (Exception ignored) {}
    }

    static JSObject dataSavedJson() {
        try { return new JSObject(dataSaved.summary(System.currentTimeMillis()).toString()); } catch (Exception e) { return new JSObject(); }
    }

    static JSObject dataSavedReset() {
        dataSaved.reset(System.currentTimeMillis());
        flushDataSaved();
        return dataSavedJson();
    }

    /**
     * Background indexer: hashes files in history that came in before smart sync (or whose hash was never kept),
     * one at a time with pauses, never the whole gallery. Stops when the app stops.
     */
    private static void indexLoop() {
        try { Thread.sleep(20_000); } catch (InterruptedException e) { return; }
        android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
        while (running) {
            List<JSONObject> todo = new ArrayList<>();
            synchronized (history) {
                for (JSONObject ev : history) {
                    if (!"file".equals(ev.optString("type")) || ev.optBoolean("deleted")) continue;
                    String u = ev.optString("uri", "");
                    if (u.isEmpty() || hashes.has(u)) continue;
                    todo.add(ev);
                    if (todo.size() >= 20) break;
                }
            }
            int done = 0;
            for (JSONObject ev : todo) {
                if (!running) return;
                if (runningOut.size() > 0 || !incoming.isEmpty()) break; // never compete with a transfer
                Uri u = Uri.parse(ev.optString("uri"));
                long size = sizeOfUri(u);
                if (size < 0 || size > (4L << 30)) { hashes.put(u.toString(), "0".repeat(64), Math.max(0, size), -1, "unreadable", 0); continue; }
                try (InputStream in = openUri(u)) {
                    if (in == null) continue;
                    String sha = HashIndex.sha256(in, () -> !running || runningOut.size() > 0 || !incoming.isEmpty());
                    if (sha != null) { hashes.put(u.toString(), sha, size, modifiedOf(u), ev.optString("name"), System.currentTimeMillis()); done++; }
                } catch (Exception e) {
                    hashes.put(u.toString(), "0".repeat(64), 0, -1, "unreadable", 0); // don't retry it every round
                }
                try { Thread.sleep(200); } catch (InterruptedException e) { return; }
            }
            hashes.saveIfDirty();
            try { Thread.sleep(done > 0 ? 5_000 : 60_000); } catch (InterruptedException e) { return; }
        }
    }

    private static String thumbnailUri(Uri uri, String mime) {
        try {
            Bitmap bitmap = null;
            if (mime.startsWith("image/")) {
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                try (InputStream in = app.getContentResolver().openInputStream(uri)) { BitmapFactory.decodeStream(in, null, bounds); }
                int sample = 1;
                while (bounds.outWidth / sample > 960 || bounds.outHeight / sample > 960) sample *= 2;
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inSampleSize = Math.max(1, sample);
                try (InputStream in = app.getContentResolver().openInputStream(uri)) { bitmap = BitmapFactory.decodeStream(in, null, opts); }
            } else if (mime.startsWith("video/")) {
                MediaMetadataRetriever retriever = new MediaMetadataRetriever();
                retriever.setDataSource(app, uri);
                bitmap = retriever.getFrameAtTime(500_000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                retriever.release();
            }
            if (bitmap == null) return null;
            byte[] jpeg = jpeg(bitmap);
            return jpeg.length > 90_000 ? null : java.util.Base64.getEncoder().encodeToString(jpeg);
        } catch (Exception e) {
            return null;
        }
    }

    private static void nack(Peer peer, String id, long offset) {
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "file-nack");
            msg.put("id", id);
            msg.put("offset", Math.max(0, offset));
            write(peer.link, msg);
        } catch (Exception ignored) {}
    }

    /** Keeps the partial file so the sender can resume, and clears the receiver's progress card. */
    private static void pauseIncoming(String peerId) {
        for (Map.Entry<String, Incoming> entry : incoming.entrySet()) {
            Incoming file = entry.getValue();
            if (!peerId.equals(file.peerId)) continue;
            incoming.remove(entry.getKey());
            closeIncoming(file, false);
            holdWake(false);
            JSObject ev = new JSObject();
            ev.put("type", "file-cancelled");
            ev.put("peerId", peerId);
            ev.put("id", entry.getKey());
            emit(ev);
        }
    }

    /** Chats that went out on a link that later died may never have arrived. Send them again; the receiver drops duplicates. */
    private static void resendUnacked(Peer peer) {
        List<JSONObject> due = new ArrayList<>();
        long cutoff = System.currentTimeMillis() - RESEND_MS;
        synchronized (history) {
            for (JSONObject ev : history) {
                if (!ev.optBoolean("mine") || !"chat".equals(ev.optString("type"))) continue;
                if (!peer.id.equals(ev.optString("peerId")) || ev.optLong("ts") < cutoff) continue;
                String receipt = ev.optString("receipt", "sent");
                if (!"sent".equals(receipt) && !"queued".equals(receipt)) continue;
                due.add(ev);
            }
        }
        for (JSONObject ev : due) {
            try {
                JSONObject msg = new JSONObject();
                msg.put("type", "chat");
                msg.put("id", ev.optString("id"));
                msg.put("text", ev.optString("text"));
                msg.put("from", myId);
                msg.put("name", myName);
                msg.put("ts", ev.optLong("ts"));
                write(peer.link, msg);
            } catch (Exception e) {
                break;
            }
        }
    }

    private static boolean removeTheirs(String peerId, String id) {
        if (id == null || id.isEmpty()) return false;
        boolean removed;
        synchronized (history) {
            removed = history.removeIf(ev -> id.equals(ev.optString("id")) && peerId.equals(ev.optString("peerId")) && !ev.optBoolean("mine"));
        }
        if (removed) saveHistory();
        return removed;
    }

    private static java.io.PrintWriter writer(Socket socket) throws java.io.IOException {
        return new java.io.PrintWriter(new java.io.OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8), false);
    }

    /** One frame that covers many messages, so opening a busy chat sends a single read receipt. */
    private static JSONObject batchReceiptJson(List<String> ids, String state) throws Exception {
        JSONObject msg = new JSONObject();
        msg.put("type", "receipt");
        msg.put("state", state);
        msg.put("id", ids.get(ids.size() - 1));
        JSONArray all = new JSONArray();
        for (String id : ids) all.put(id);
        msg.put("ids", all);
        return msg;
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
        if (purgedIds.contains(id)) return true; // purged by Leaves no trace: a resend doesn't bring it back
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

    /** Applies a delivered or read receipt; the first read also stamps readAt, shown as "Seen 11:15 AM". */
    private static void updateReceipts(String peerId, List<String> ids, String state, long readAt) {
        synchronized (history) {
            for (JSONObject ev : history) {
                if (!ev.optBoolean("mine") || !peerId.equals(ev.optString("peerId")) || !ids.contains(ev.optString("id"))) continue;
                if (rank(state) >= rank(ev.optString("receipt", ""))) {
                    try {
                        ev.put("receipt", state);
                        if ("read".equals(state) && !ev.has("readAt")) ev.put("readAt", readAt);
                    } catch (Exception ignored) {}
                }
            }
        }
        saveHistory();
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

    private static JSObject eventOf(JSONObject msg, String peerId, boolean mine) throws Exception {
        JSObject ev = new JSObject();
        ev.put("type", "chat");
        ev.put("peerId", peerId);
        ev.put("id", msg.optString("id"));
        ev.put("text", msg.optString("text"));
        ev.put("ts", msg.optLong("ts", System.currentTimeMillis()));
        ev.put("mine", mine);
        ev.put("name", mine ? myName : msg.optString("name"));
        JSONObject quote = cleanReply(msg.optJSONObject("reply"));
        if (quote != null) ev.put("reply", JSObject.fromJSONObject(quote));
        JSONObject preview = LinkPreview.clean(msg.optJSONObject("preview"), msg.optString("text"));
        if (preview != null) ev.put("preview", JSObject.fromJSONObject(preview));
        return ev;
    }

    static JSONObject cleanReply(JSONObject reply) {
        if (reply == null) return null;
        String id = reply.optString("id", "");
        if (!id.matches("[0-9a-zA-Z_-]{1,64}")) return null;
        String text = reply.optString("text", "");
        if (text.length() > 160) text = text.substring(0, 160);
        String from = reply.optString("from", "");
        if (from.length() > 64) from = from.substring(0, 64);
        try {
            JSONObject out = new JSONObject();
            out.put("id", id);
            out.put("text", text);
            out.put("from", from);
            return out;
        } catch (Exception e) {
            return null;
        }
    }

    private static void loadIdentity() {
        JSONObject saved = readJson(new File(app.getFilesDir(), "identity.json"));
        if (saved != null && saved.has("priv") && saved.has("pub")) {
            myPriv = saved.optString("priv");
            myPub = saved.optString("pub");
            myName = saved.optString("name");
            myAbout = saved.optString("about", "");
            myAvatar = cleanAvatar(saved.optString("avatar", ""));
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
            obj.put("avatar", myAvatar);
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
            peer.avatar = cleanAvatar(obj.optString("avatar", ""));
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
                obj.put("avatar", peer.avatar == null ? "" : peer.avatar);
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
        me.put("avatar", myAvatar);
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
            if (!peer.verified || peer.name == null || peer.name.isEmpty() || isBlocked(peer.id)) continue;
            JSObject obj = new JSObject();
            obj.put("id", peer.id);
            obj.put("name", peer.name);
            obj.put("host", peer.host == null ? "" : peer.host);
            obj.put("port", peer.port);
            obj.put("linked", authed(peer));
            obj.put("online", peer.online || authed(peer));
            obj.put("about", peer.about == null ? "" : peer.about);
            obj.put("avatar", peer.avatar == null ? "" : peer.avatar);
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

    // ---- Rooms: a host-relayed group chat announced in the discovery beacon ----

    static final RoomState rooms = new RoomState();

    private static JSONObject roomFrame(String type, String roomId) throws Exception {
        return new JSONObject().put("type", type).put("room", roomId);
    }

    private static void sendQuiet(Peer peer, JSONObject msg) {
        if (peer == null || !authed(peer)) return;
        try { write(peer.link, msg); } catch (Exception e) { Log.i(TAG, "room write " + e.getMessage()); }
    }

    private static void heardRoom(Peer host, JSONObject room) {
        boolean changed;
        synchronized (rooms) {
            int before = rooms.nearby.size();
            if (room == null) {
                rooms.forgetHost(host.id);
            } else {
                RoomState.Nearby old = rooms.nearby.get(room.optString("id"));
                String oldKey = old == null ? "" : old.name + old.count;
                rooms.heard(room.optString("id"), room.optString("name"), host.id, host.name, room.optInt("count", 1), System.currentTimeMillis());
                RoomState.Nearby now = rooms.nearby.get(room.optString("id"));
                if (now != null && !(now.name + now.count).equals(oldKey)) { emitRoomsLater(); return; }
            }
            changed = rooms.nearby.size() != before;
        }
        if (changed) emitRooms();
    }

    /**
     * Also announce the room over every proved link: UDP broadcast is often filtered (client isolation,
     * multicast-off routers, emulators), while linked phones can always hear it this way.
     */
    private static void announceRoom(boolean only) {
        JSONObject msg;
        try {
            synchronized (rooms) {
                if (!rooms.hosting()) return;
                msg = roomFrame("room-announce", rooms.hostedId).put("name", rooms.hostedName).put("count", rooms.count());
            }
        } catch (Exception e) { return; }
        for (Peer p : peers.values()) if (!isBlocked(p.id)) sendQuiet(p, msg);
    }

    private static void emitRoomsLater() { executor.execute(NexusEngine::emitRooms); }

    static JSObject roomsJson() {
        JSObject out = new JSObject();
        try {
            synchronized (rooms) {
                JSArray near = new JSArray();
                for (RoomState.Nearby n : rooms.nearby.values()) {
                    if (n.id.equals(rooms.joinedId) || n.id.equals(rooms.hostedId)) continue;
                    if (isBlocked(n.hostId)) continue;
                    JSObject r = new JSObject();
                    r.put("id", n.id); r.put("name", n.name); r.put("host", n.hostId); r.put("hostName", n.hostName); r.put("count", n.count);
                    near.put(r);
                }
                out.put("nearby", near);
                if (rooms.hosting()) {
                    JSObject r = new JSObject();
                    r.put("id", rooms.hostedId); r.put("name", rooms.hostedName); r.put("host", myId); r.put("hostName", myName);
                    r.put("mine", true);
                    JSArray members = new JSArray();
                    members.put(new JSObject().put("id", myId).put("name", myName).put("host", true));
                    for (java.util.Map.Entry<String, String> m : rooms.members.entrySet()) members.put(new JSObject().put("id", m.getKey()).put("name", m.getValue()));
                    r.put("members", members);
                    out.put("current", r);
                } else if (rooms.joined()) {
                    JSObject r = new JSObject();
                    r.put("id", rooms.joinedId); r.put("name", rooms.joinedName); r.put("host", rooms.joinedHost);
                    Peer host = peers.get(rooms.joinedHost);
                    r.put("hostName", host == null ? "" : host.name);
                    r.put("connected", host != null && authed(host));
                    r.put("pending", rooms.joinedMembers.isEmpty());
                    JSArray members = new JSArray();
                    for (String[] m : rooms.joinedMembers) {
                        JSObject one = new JSObject().put("id", m[0]).put("name", m[0].equals(myId) ? myName : m[1]);
                        if (m[0].equals(rooms.joinedHost)) one.put("host", true);
                        members.put(one);
                    }
                    r.put("members", members);
                    out.put("current", r);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "rooms json " + e.getMessage());
        }
        return out;
    }

    static void emitRooms() {
        JSObject ev = roomsJson();
        ev.put("type", "rooms");
        emit(ev);
    }

    static JSObject roomCreate(String rawName) throws Exception {
        String name = RoomState.cleanRoomName(rawName);
        if (name.isEmpty()) throw new IllegalArgumentException("Give the room a name");
        if (tcpPort <= 0) throw new IllegalStateException("Connect to Wi-Fi to start a room");
        roomLeave();
        roomEnd();
        synchronized (rooms) { rooms.host(randomHex(6), name); }
        burst = 4; // announce it on the next few fast ticks
        announceRoom(true);
        emitRooms();
        return roomsJson();
    }

    static JSObject roomEnd() {
        List<Peer> tell = new ArrayList<>();
        String id;
        synchronized (rooms) {
            if (!rooms.hosting()) return roomsJson();
            id = rooms.hostedId;
            for (String m : rooms.members.keySet()) { Peer p = peers.get(m); if (p != null) tell.add(p); }
            rooms.endHosting();
        }
        for (Peer p : tell) { try { sendQuiet(p, roomFrame("room-end", id)); } catch (Exception ignored) {} }
        try {
            JSONObject gone = roomFrame("room-announce", id).put("gone", true);
            for (Peer p : peers.values()) sendQuiet(p, gone);
        } catch (Exception ignored) {}
        emitRooms();
        return roomsJson();
    }

    static JSObject roomJoin(String roomId) throws Exception {
        RoomState.Nearby n;
        synchronized (rooms) { n = rooms.nearby.get(roomId); }
        if (n == null) throw new IllegalArgumentException("That room isn't nearby any more");
        Peer host = peers.get(n.hostId);
        if (host == null || !host.verified) throw new IllegalArgumentException("Can't reach the room's host");
        if (isBlocked(host.id)) throw new IllegalArgumentException("You blocked this room's host");
        roomEnd();
        roomLeave();
        synchronized (rooms) { rooms.join(roomId, host.id, n.name); }
        if (authed(host)) sendQuiet(host, roomFrame("room-join", roomId).put("name", myName));
        else tryLink(host); // roomLinked sends the join once the link is proved
        emitRooms();
        return roomsJson();
    }

    static JSObject roomLeave() {
        Peer host;
        String id;
        synchronized (rooms) {
            if (!rooms.joined()) return roomsJson();
            id = rooms.joinedId;
            host = peers.get(rooms.joinedHost);
            rooms.leave();
        }
        try { sendQuiet(host, roomFrame("room-leave", id)); } catch (Exception ignored) {}
        emitRooms();
        return roomsJson();
    }

    /** Everyone else in my current room: my members when I host, otherwise the host and the other members. */
    private static List<String> roomOthers() {
        List<String> out = new ArrayList<>();
        synchronized (rooms) {
            if (rooms.hosting()) out.addAll(rooms.members.keySet());
            else if (rooms.joined()) {
                out.add(rooms.joinedHost);
                for (String[] m : rooms.joinedMembers) if (!m[0].equals(myId) && !m[0].equals(rooms.joinedHost)) out.add(m[0]);
            }
        }
        return out;
    }

    private static String currentRoom() {
        synchronized (rooms) { return rooms.hosting() ? rooms.hostedId : rooms.joinedId; }
    }

    private static JSObject roomEvent(JSONObject msg, boolean mine) throws Exception {
        JSObject ev = new JSObject();
        ev.put("type", "room-msg");
        ev.put("room", msg.optString("room"));
        ev.put("peerId", "room:" + msg.optString("room"));
        ev.put("id", msg.optString("id"));
        ev.put("text", msg.optString("text"));
        ev.put("from", msg.optString("from"));
        ev.put("name", msg.optString("name"));
        ev.put("ts", msg.optLong("ts"));
        ev.put("mine", mine);
        JSONObject file = msg.optJSONObject("file");
        if (file != null) ev.put("file", new JSObject(file.toString()));
        return ev;
    }

    static JSObject roomSend(String text) throws Exception {
        String clean = text == null ? "" : text.trim();
        if (clean.isEmpty()) throw new IllegalArgumentException("Nothing to send");
        if (clean.length() > 8000) clean = clean.substring(0, 8000);
        String room = currentRoom();
        if (room.isEmpty()) throw new IllegalStateException("You're not in a room");
        JSONObject msg = roomFrame("room-msg", room)
            .put("id", randomHex(8)).put("text", clean).put("from", myId).put("name", myName).put("ts", System.currentTimeMillis());
        boolean hosting;
        synchronized (rooms) { hosting = rooms.hosting(); if (hosting) rooms.firstSeen(msg.getString("id")); }
        if (hosting) {
            for (String m : roomOthers()) sendQuiet(peers.get(m), msg);
        } else {
            Peer host;
            synchronized (rooms) { host = peers.get(rooms.joinedHost); }
            if (host == null || !authed(host)) throw new java.io.IOException("Can't reach the room's host right now");
            write(host.link, msg);
        }
        JSObject ev = roomEvent(msg, true);
        record(ev);
        emit(ev);
        return ev;
    }

    /** Sends a file to every other member directly (the send-to-many fan-out), plus a room note so it shows in the room. */
    static JSObject roomSendFile(Uri uri) throws Exception {
        String room = currentRoom();
        if (room.isEmpty()) throw new IllegalStateException("You're not in a room");
        List<String> others = roomOthers();
        if (others.isEmpty()) throw new IllegalStateException("Nobody else is in the room yet");
        try (InputStream probe = app.getContentResolver().openInputStream(uri)) {
            if (probe == null) throw new java.io.IOException("no stream");
        } catch (Exception e) {
            throw new IllegalArgumentException("Couldn't read that file. Pick it again.");
        }
        String msgId = randomHex(8);
        long ts = System.currentTimeMillis();
        JSObject first = null;
        int sent = 0;
        for (java.util.Map.Entry<String, Uri> job : fanOut(others, java.util.Collections.singletonList(uri))) {
            Peer peer = peers.get(job.getKey());
            if (peer == null || !peer.verified) continue;
            JSObject out = sendUri(job.getKey(), job.getValue());
            if (first == null) first = out;
            sent++;
            JSONObject file = new JSONObject().put("name", out.optString("name")).put("size", out.optLong("size")).put("mime", out.optString("mime")).put("fileId", out.optString("id"));
            JSONObject note = roomFrame("room-msg", room).put("id", msgId).put("text", "").put("from", myId).put("name", myName).put("ts", ts)
                .put("file", file).put("direct", true);
            sendQuiet(peer, note); // reaches them as the file starts; queued files still land in their 1:1 chat
        }
        if (first == null) throw new java.io.IOException("Nobody in the room is reachable right now");
        JSONObject mine = roomFrame("room-msg", room).put("id", msgId).put("text", "").put("from", myId).put("name", myName).put("ts", ts)
            .put("file", new JSONObject().put("name", first.optString("name")).put("size", first.optLong("size")).put("mime", first.optString("mime")).put("fileId", first.optString("id")).put("count", sent));
        JSObject ev = roomEvent(mine, true);
        record(ev);
        emit(ev);
        return ev;
    }

    private static void broadcastRoomState() {
        JSONObject msg;
        List<String> to;
        try {
            synchronized (rooms) {
                if (!rooms.hosting()) return;
                JSONArray members = new JSONArray();
                members.put(new JSONObject().put("id", myId).put("name", myName));
                for (java.util.Map.Entry<String, String> m : rooms.members.entrySet()) members.put(new JSONObject().put("id", m.getKey()).put("name", m.getValue()));
                msg = roomFrame("room-state", rooms.hostedId).put("name", rooms.hostedName).put("members", members);
                to = new ArrayList<>(rooms.members.keySet());
            }
        } catch (Exception e) { return; }
        for (String m : to) sendQuiet(peers.get(m), msg);
        emitRooms();
    }

    private static final java.util.Set<String> roomSeen = java.util.Collections.synchronizedSet(new java.util.LinkedHashSet<>());

    private static void onRoom(Peer peer, JSONObject msg) throws Exception {
        String type = msg.optString("type");
        String room = msg.optString("room");
        if (!RoomState.validRoomId(room)) return;
        switch (type) {
            case "room-announce": {
                if (msg.optBoolean("gone")) {
                    boolean had;
                    synchronized (rooms) { RoomState.Nearby n = rooms.nearby.get(room); had = n != null && n.hostId.equals(peer.id); if (had) rooms.nearby.remove(room); }
                    if (had) emitRooms();
                } else {
                    heardRoom(peer, new JSONObject().put("id", room).put("name", msg.optString("name")).put("count", msg.optInt("count", 1)));
                }
                return;
            }
            case "room-join": {
                boolean ok;
                synchronized (rooms) { ok = rooms.addMember(room, peer.id, peer.name); }
                if (ok) broadcastRoomState();
                else sendQuiet(peer, roomFrame("room-full", room).put("reason", rooms.hosting() && rooms.hostedId.equals(room) ? "full" : "gone"));
                return;
            }
            case "room-leave": {
                boolean gone;
                synchronized (rooms) { gone = rooms.hostedId.equals(room) && rooms.removeMember(peer.id); }
                if (gone) broadcastRoomState();
                return;
            }
            case "room-state": {
                synchronized (rooms) {
                    if (!rooms.joinedId.equals(room) || !rooms.joinedHost.equals(peer.id)) return;
                    rooms.joinedMembers.clear();
                    JSONArray members = msg.optJSONArray("members");
                    for (int i = 0; members != null && i < members.length() && i < RoomState.MAX_MEMBERS; i++) {
                        JSONObject m = members.optJSONObject(i);
                        if (m != null) rooms.joinedMembers.add(new String[] { m.optString("id"), NexusCrypto.cleanName(m.optString("name")) });
                    }
                    String name = RoomState.cleanRoomName(msg.optString("name"));
                    if (!name.isEmpty()) rooms.joinedName = name;
                }
                emitRooms();
                return;
            }
            case "room-end":
            case "room-full": {
                boolean mine;
                synchronized (rooms) {
                    mine = rooms.joinedId.equals(room) && rooms.joinedHost.equals(peer.id);
                    if (mine) rooms.leave();
                    if ("room-end".equals(type)) rooms.nearby.remove(room);
                }
                if (!mine) return;
                JSObject ev = new JSObject();
                ev.put("type", "room-closed");
                ev.put("room", room);
                ev.put("reason", "room-end".equals(type) ? "ended" : msg.optString("reason", "full"));
                emit(ev);
                emitRooms();
                return;
            }
            case "room-msg": {
                String id = msg.optString("id");
                if (id.isEmpty() || id.length() > 40) return;
                boolean hostingIt, member, joinedIt;
                List<String> relay = java.util.Collections.emptyList();
                synchronized (rooms) {
                    hostingIt = rooms.hosting() && rooms.hostedId.equals(room);
                    member = hostingIt && rooms.members.containsKey(peer.id);
                    joinedIt = rooms.joined() && rooms.joinedId.equals(room);
                    if (hostingIt && member && !msg.optBoolean("direct") && rooms.firstSeen(id)) relay = rooms.relayTargets(peer.id);
                }
                boolean fromHost = joinedIt && peer.id.equals(rooms.joinedHost);
                boolean fromMember = false;
                if (joinedIt && msg.optBoolean("direct")) {
                    synchronized (rooms) { for (String[] m : rooms.joinedMembers) if (m[0].equals(peer.id)) fromMember = true; }
                }
                if (!member && !fromHost && !fromMember) return;
                // A relayed message keeps its author; a direct or member one must come from the author.
                if (!fromHost && !msg.optString("from").equals(peer.id)) return;
                if (msg.optString("text").length() > 8000) return;
                for (String m : relay) sendQuiet(peers.get(m), msg);
                if (!roomSeen.add(room + id)) return;
                while (roomSeen.size() > 4000) { java.util.Iterator<String> it = roomSeen.iterator(); it.next(); it.remove(); }
                JSONObject copy = new JSONObject(msg.toString());
                copy.put("name", NexusCrypto.cleanName(copy.optString("name")));
                JSObject ev = roomEvent(copy, false);
                record(ev);
                emit(ev);
                return;
            }
            default:
        }
    }

    /** A proved link to the host of the room I joined: (re)send the join so I'm a member again. */
    private static void roomLinked(Peer peer) {
        try {
            String room = null;
            synchronized (rooms) { if (rooms.joined() && rooms.joinedHost.equals(peer.id)) { room = rooms.joinedId; rooms.hostLostAt = 0; } }
            if (room != null) sendQuiet(peer, roomFrame("room-join", room).put("name", myName));
            synchronized (rooms) {
                if (rooms.hosting()) sendQuiet(peer, roomFrame("room-announce", rooms.hostedId).put("name", rooms.hostedName).put("count", rooms.count()));
            }
        } catch (Exception ignored) {}
        emitRooms();
    }

    private static void roomUnlinked(Peer peer) {
        boolean changed;
        synchronized (rooms) {
            changed = rooms.removeMember(peer.id);
            if (rooms.joined() && rooms.joinedHost.equals(peer.id)) { changed = true; if (rooms.hostLostAt == 0) rooms.hostLostAt = System.currentTimeMillis(); }
        }
        if (changed) {
            if (rooms.hosting()) broadcastRoomState(); else emitRooms();
        }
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
        synchronized (rooms) {
            if (rooms.hosting()) {
                // Not covered by the signature; members only ever talk to the room over the host's proved TCP link.
                obj.put("room", new JSONObject().put("id", rooms.hostedId).put("name", rooms.hostedName).put("count", rooms.count()));
            }
        }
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
        messageChannel();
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

    /* ── Sounds and alerts ─────────────────────────────────────────────── */

    /** Bundled tones in res/raw (original, generated for NexusGo) plus the system default. */
    static final String[] SOUNDS = { "default", "pebble", "bloom", "chirp", "marimba", "bubble" };
    private static final String ALERT_CHANNEL = "nexus_alert_v1";
    private static final long NUDGE_GAP_MS = 30_000;
    private static final Map<String, Long> nudgeSent = new ConcurrentHashMap<>();
    private static final Map<String, Long> nudgeGot = new ConcurrentHashMap<>();

    private static android.content.SharedPreferences prefs() { return app.getSharedPreferences("nexus", Context.MODE_PRIVATE); }

    static String currentSound() {
        String saved = app == null ? "pebble" : prefs().getString("sound", "pebble");
        for (String name : SOUNDS) if (name.equals(saved)) return name;
        return "pebble";
    }

    private static Uri soundUri(String name) {
        if ("default".equals(name)) return android.provider.Settings.System.DEFAULT_NOTIFICATION_URI;
        int res = app.getResources().getIdentifier("tone_" + name, "raw", app.getPackageName());
        return res == 0 ? android.provider.Settings.System.DEFAULT_NOTIFICATION_URI : Uri.parse("android.resource://" + app.getPackageName() + "/" + res);
    }

    /** Android fixes a channel's sound once created, so each tone gets its own channel. */
    private static String messageChannel() {
        String sound = currentSound();
        String id = "nexus_msg_" + sound;
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || Build.VERSION.SDK_INT < 26) return id;
        if (nm.getNotificationChannel(id) == null) {
            NotificationChannel channel = new NotificationChannel(id, "Messages", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Chats and voice messages from phones on this Wi-Fi");
            channel.setSound(soundUri(sound), new android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            channel.enableVibration(true);
            nm.createNotificationChannel(channel);
        }
        // Only one Messages channel is shown in system settings.
        for (NotificationChannel other : nm.getNotificationChannels()) {
            String otherId = other.getId();
            if ((otherId.startsWith("nexus_msg_") || otherId.equals("nexus_messages")) && !otherId.equals(id)) nm.deleteNotificationChannel(otherId);
        }
        return id;
    }

    static void setSound(String name) {
        boolean known = false;
        for (String item : SOUNDS) if (item.equals(name)) known = true;
        if (!known) throw new IllegalArgumentException("Unknown sound");
        prefs().edit().putString("sound", name).apply();
        messageChannel();
    }

    private static android.media.MediaPlayer tonePlayer;

    static synchronized void playTone(String name) {
        try {
            if (tonePlayer != null) { tonePlayer.release(); tonePlayer = null; }
            android.media.MediaPlayer player = new android.media.MediaPlayer();
            player.setAudioAttributes(new android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            player.setDataSource(app, soundUri(name));
            player.setOnCompletionListener(done -> { synchronized (NexusEngine.class) { done.release(); if (tonePlayer == done) tonePlayer = null; } });
            player.prepare();
            player.start();
            tonePlayer = player;
        } catch (Exception e) {
            Log.w(TAG, "tone " + e.getMessage());
        }
    }

    static boolean alertsOn() { return prefs().getBoolean("alerts", true); }

    static java.util.Set<String> alertsOff() { return new java.util.HashSet<>(prefs().getStringSet("alertsOff", new java.util.HashSet<>())); }

    static void setAlerts(boolean on) { prefs().edit().putBoolean("alerts", on).apply(); }

    static void setPeerAlerts(String peerId, boolean on) {
        java.util.Set<String> off = alertsOff();
        if (on) off.remove(peerId); else off.add(peerId);
        prefs().edit().putStringSet("alertsOff", off).apply();
    }

    static JSObject settings() {
        JSObject ret = new JSObject();
        ret.put("sound", currentSound());
        JSArray sounds = new JSArray();
        for (String name : SOUNDS) sounds.put(name);
        ret.put("sounds", sounds);
        ret.put("alerts", alertsOn());
        JSArray off = new JSArray();
        for (String id : alertsOff()) off.put(id);
        ret.put("alertsOff", off);
        JSArray mute = new JSArray();
        for (String id : muted()) mute.put(id);
        ret.put("muted", mute);
        JSArray blockedList = new JSArray();
        for (String id : blocked) blockedList.put(id);
        ret.put("blocked", blockedList);
        return ret;
    }

    /** A call-like ring that is not a call. One per peer every 30 seconds. */
    static void nudge(String peerId) throws Exception {
        Peer peer = requireLinked(peerId);
        long now = System.currentTimeMillis();
        Long last = nudgeSent.get(peer.id);
        if (last != null && now - last < NUDGE_GAP_MS) {
            long wait = (NUDGE_GAP_MS - (now - last) + 999) / 1000;
            throw new IllegalStateException("Wait " + wait + " s before alerting again");
        }
        JSONObject msg = new JSONObject();
        msg.put("type", "nudge");
        msg.put("id", shortId());
        msg.put("ts", now);
        write(peer.link, msg);
        nudgeSent.put(peer.id, now);
    }

    private static void onNudge(Peer peer, JSONObject msg) throws Exception {
        long now = System.currentTimeMillis();
        Long last = nudgeGot.get(peer.id);
        if (last != null && now - last < NUDGE_GAP_MS - 2000) return;
        nudgeGot.put(peer.id, now);
        boolean allowed = alertsOn() && !alertsOff().contains(peer.id);
        JSONObject ack = new JSONObject();
        ack.put("type", "nudge-ack");
        ack.put("id", msg.optString("id"));
        ack.put("state", allowed ? "rang" : "off");
        write(peer.link, ack);
        if (!allowed) return;
        JSObject sys = new JSObject();
        sys.put("type", "system");
        sys.put("peerId", peer.id);
        sys.put("id", "nudge-" + msg.optString("id", shortId()));
        sys.put("text", peer.name + " called for your attention");
        sys.put("ts", now);
        sys.put("mine", false);
        sys.put("seen", seenHere(peer));
        if (!duplicate(sys.getString("id"))) { record(sys); emit(sys); }
        JSObject ev = new JSObject();
        ev.put("type", "nudge");
        ev.put("peerId", peer.id);
        ev.put("name", peer.name);
        emit(ev);
        notifyAlert(peer);
    }

    private static int alertId(Peer peer) { return 0x4E00000 ^ (peer.id.hashCode() & 0xFFFFF); }

    private static void notifyAlert(Peer peer) {
        if (Build.VERSION.SDK_INT >= 33 && app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        long[] pattern = { 0, 700, 350, 700, 350, 1000 };
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(ALERT_CHANNEL) == null) {
            NotificationChannel channel = new NotificationChannel(ALERT_CHANNEL, "Alerts", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("When family calls for your attention. Turn off in NexusGo, You, Allow alerts.");
            int res = app.getResources().getIdentifier("alert_ring", "raw", app.getPackageName());
            Uri ring = res == 0 ? android.provider.Settings.System.DEFAULT_RINGTONE_URI : Uri.parse("android.resource://" + app.getPackageName() + "/" + res);
            channel.setSound(ring, new android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            channel.enableVibration(true);
            channel.setVibrationPattern(pattern);
            nm.createNotificationChannel(channel);
        }
        Intent open = new Intent(app, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("nexus_peer", peer.id);
        PendingIntent pending = PendingIntent.getActivity(
            app, alertId(peer), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(app, ALERT_CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_nexus)
            .setContentTitle(peer.name + " is calling for your attention")
            .setContentText("Not a call. Tap to reply.")
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setTimeoutAfter(20_000)
            .addAction(new Notification.Action.Builder(null, "Reply", pending).build())
            .build();
        // Rings like a phone until opened, dismissed, or 20 seconds pass.
        notification.flags |= Notification.FLAG_INSISTENT;
        nm.notify(alertId(peer), notification);
    }

    static void dismissAlert(String peerId) {
        Peer peer = peers.get(peerId);
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (peer != null && nm != null) nm.cancel(alertId(peer));
    }

    // ---- Chat notifications: one per chat, grouped, with inline Reply and Mark as read ----

    private static final String CHAT_GROUP = "nexus_chats";
    private static final int SUMMARY_ID = 0x4E10000;
    /** Unread lines per chat shown in its notification (newest last), cleared when the chat is read. */
    private static final Map<String, List<String[]>> notifLines = new ConcurrentHashMap<>();

    private static int chatNotifId(String peerId) { return Math.abs(peerId.hashCode() == Integer.MIN_VALUE ? 1 : peerId.hashCode()); }

    private static void notifyMessage(Peer peer, String body, boolean file) {
        if (app == null) return;
        if (muted().contains(peer.id)) return;
        if (foreground) {
            // In the app but not in this chat: play the chosen tone instead of a banner.
            if (!file) playTone(currentSound());
            return;
        }
        List<String[]> lines = notifLines.computeIfAbsent(peer.id, k -> new ArrayList<>());
        synchronized (lines) {
            lines.add(new String[] { body == null ? "" : body, String.valueOf(System.currentTimeMillis()), "them" });
            while (lines.size() > 8) lines.remove(0);
        }
        showChatNotification(peer, file ? "nexus_files" : messageChannel(), false);
    }

    private static void showChatNotification(Peer peer, String channel, boolean quiet) {
        if (Build.VERSION.SDK_INT >= 33 && app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        List<String[]> lines = notifLines.get(peer.id);
        if (lines == null) return;
        int nid = chatNotifId(peer.id);
        Intent open = new Intent(app, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("nexus_peer", peer.id);
        PendingIntent pending = PendingIntent.getActivity(app, nid, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        android.app.Person me = new android.app.Person.Builder().setName("You").setKey(myId).build();
        android.app.Person them = new android.app.Person.Builder().setName(peer.name).setKey(peer.id).build();
        Notification.MessagingStyle style = new Notification.MessagingStyle(me);
        int unread = 0;
        synchronized (lines) {
            for (String[] line : lines) {
                boolean mine = "me".equals(line[2]);
                if (!mine) unread++;
                style.addMessage(new Notification.MessagingStyle.Message(line[0], Long.parseLong(line[1]), mine ? null : them));
            }
        }
        // Reply: needs a mutable PendingIntent so the system can attach the typed text.
        Intent reply = new Intent(app, NexusNotifReceiver.class).setAction(NexusNotifReceiver.REPLY).putExtra("nexus_peer", peer.id);
        int mutable = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        PendingIntent replyPi = PendingIntent.getBroadcast(app, nid, reply, PendingIntent.FLAG_UPDATE_CURRENT | mutable);
        android.app.RemoteInput input = new android.app.RemoteInput.Builder(NexusNotifReceiver.KEY_TEXT).setLabel("Reply to " + peer.name).build();
        Notification.Action replyAction = new Notification.Action.Builder(
            android.graphics.drawable.Icon.createWithResource(app, R.drawable.ic_stat_nexus), "Reply", replyPi)
            .addRemoteInput(input).setAllowGeneratedReplies(true).build();
        Intent read = new Intent(app, NexusNotifReceiver.class).setAction(NexusNotifReceiver.READ).putExtra("nexus_peer", peer.id);
        PendingIntent readPi = PendingIntent.getBroadcast(app, nid + 1, read, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Action readAction = new Notification.Action.Builder(
            android.graphics.drawable.Icon.createWithResource(app, R.drawable.ic_stat_nexus), "Mark as read", readPi).build();
        Notification.Builder b = new Notification.Builder(app, channel)
            .setSmallIcon(R.drawable.ic_stat_nexus)
            .setStyle(style)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setGroup(CHAT_GROUP)
            .setShortcutId(null)
            .setOnlyAlertOnce(quiet)
            .addAction(replyAction)
            .addAction(readAction);
        if (unread > 0) b.setNumber(unread);
        nm.notify(nid, b.build());
        showSummary(nm, channel);
    }

    /** The group header Android shows once two or more chats have notifications. */
    private static void showSummary(NotificationManager nm, String channel) {
        int chats = 0, total = 0;
        Notification.InboxStyle inbox = new Notification.InboxStyle();
        for (Map.Entry<String, List<String[]>> e : notifLines.entrySet()) {
            Peer p = peers.get(e.getKey());
            if (p == null) continue;
            int n = 0;
            synchronized (e.getValue()) { for (String[] l : e.getValue()) if (!"me".equals(l[2])) n++; }
            if (n == 0) continue;
            chats++; total += n;
            inbox.addLine(p.name + "  " + n + (n == 1 ? " message" : " messages"));
        }
        if (chats < 2) { nm.cancel(SUMMARY_ID); return; }
        Intent open = new Intent(app, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(app, SUMMARY_ID, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String title = total + " messages from " + chats + " chats";
        inbox.setSummaryText(title);
        Notification summary = new Notification.Builder(app, channel)
            .setSmallIcon(R.drawable.ic_stat_nexus)
            .setContentTitle(title)
            .setStyle(inbox)
            .setGroup(CHAT_GROUP)
            .setGroupSummary(true)
            .setGroupAlertBehavior(Notification.GROUP_ALERT_CHILDREN)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build();
        nm.notify(SUMMARY_ID, summary);
    }

    /** Opening or reading a chat clears its notification. */
    static void clearChatNotification(String peerId) {
        if (app == null || peerId == null || peerId.isEmpty()) return;
        if (notifLines.remove(peerId) == null) return;
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        nm.cancel(chatNotifId(peerId));
        showSummary(nm, messageChannel());
    }

    static void replyFromNotification(String peerId, String text) throws Exception {
        sendChat(peerId, text, null);
        markSeen(peerId);
        Peer peer = peers.get(peerId);
        List<String[]> lines = notifLines.get(peerId);
        if (peer == null || lines == null) return;
        // Show what was sent, then let it settle; the conversation is read now.
        synchronized (lines) {
            for (java.util.Iterator<String[]> it = lines.iterator(); it.hasNext();) { String[] l = it.next(); if (!"me".equals(l[2])) l[2] = "read"; }
            lines.add(new String[] { text, String.valueOf(System.currentTimeMillis()), "me" });
        }
        showChatNotification(peer, messageChannel(), true);
        new java.util.Timer(true).schedule(new java.util.TimerTask() { @Override public void run() { clearChatNotification(peerId); } }, 4000);
    }

    static void readFromNotification(String peerId) {
        markSeen(peerId);
        clearChatNotification(peerId);
        JSObject ev = new JSObject();
        ev.put("type", "seen-all");
        ev.put("peerId", peerId);
        emit(ev);
    }

    static void replyFailed(String peerId) {
        Peer peer = peers.get(peerId);
        List<String[]> lines = notifLines.get(peerId);
        if (peer == null || lines == null) return;
        synchronized (lines) { lines.add(new String[] { "Couldn't send. Open NexusGo to try again.", String.valueOf(System.currentTimeMillis()), "me" }); }
        showChatNotification(peer, messageChannel(), true);
    }

    // ---- One grouped transfer notification ----

    private static final int TRANSFER_ID = 0x4E20000;
    private static final Map<String, long[]> liveTransfers = new ConcurrentHashMap<>(); // id -> {sent, size, mine, updatedAt}
    private static volatile long transferShownAt;

    private static void trackTransfer(String id, long sent, long size, boolean mine) {
        if (size <= 0) return;
        if (sent >= size) liveTransfers.remove(id);
        else liveTransfers.put(id, new long[] { sent, size, mine ? 1 : 0, System.currentTimeMillis() });
        long now = System.currentTimeMillis();
        if (now - transferShownAt < 1000 && !liveTransfers.isEmpty()) return;
        transferShownAt = now;
        showTransfers();
    }

    private static void showTransfers() {
        if (app == null) return;
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        long now = System.currentTimeMillis();
        liveTransfers.values().removeIf(t -> now - t[3] > 15_000); // paused or gone quiet
        if (liveTransfers.isEmpty()) { nm.cancel(TRANSFER_ID); return; }
        if (Build.VERSION.SDK_INT >= 33 && app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        long sent = 0, size = 0;
        int out = 0, in = 0;
        for (long[] t : liveTransfers.values()) { sent += t[0]; size += t[1]; if (t[2] == 1) out++; else in++; }
        int pct = size > 0 ? (int) Math.min(100, sent * 100 / size) : 0;
        String title = out > 0 && in > 0 ? "Sending " + out + " and receiving " + in
            : out > 0 ? (out == 1 ? "Sending 1 file" : "Sending " + out + " files")
            : (in == 1 ? "Receiving 1 file" : "Receiving " + in + " files");
        Intent open = new Intent(app, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(app, TRANSFER_ID, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(app, transferChannel())
            .setSmallIcon(R.drawable.ic_stat_nexus)
            .setContentTitle(title)
            .setContentText(readableSize(sent) + " of " + readableSize(size) + " · " + pct + "%")
            .setProgress(100, pct, false)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setContentIntent(pi)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .build();
        nm.notify(TRANSFER_ID, n);
    }

    private static String transferChannel() {
        String id = "nexus_transfers";
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && nm.getNotificationChannel(id) == null) {
            NotificationChannel ch = new NotificationChannel(id, "Transfers", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Progress while files are sent or received");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        return id;
    }

    private static String[] publish(Incoming file) throws Exception {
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
            try (android.os.ParcelFileDescriptor pfd = app.getContentResolver().openFileDescriptor(uri, "rw")) {
                if (pfd == null) throw new java.io.IOException("Downloads unavailable");
                try (FileOutputStream os = new FileOutputStream(pfd.getFileDescriptor())) {
                    moveTailFirst(file.file, os.getChannel());
                }
            } catch (Exception e) {
                app.getContentResolver().delete(uri, null, null);
                throw e;
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            app.getContentResolver().update(uri, values, null, null);
            file.file.delete();
            return new String[] { "Downloads", uri.toString() };
        }
        File dir = app.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) return new String[] { file.file.getAbsolutePath(), Uri.fromFile(file.file).toString() };
        if (!dir.exists()) dir.mkdirs();
        File dest = new File(dir, uniqueName(file.name));
        try (java.io.RandomAccessFile os = new java.io.RandomAccessFile(dest, "rw")) {
            moveTailFirst(file.file, os.getChannel());
        }
        file.file.delete();
        return new String[] { "NexusGo", Uri.fromFile(dest).toString() };
    }

    private static long partSwept;

    /**
     * Partial downloads live in no-backup app storage, not the cache: Android trims the cache when the
     * disk is nearly full, which is exactly when a big download is running. Week-old leftovers go.
     */
    static File partDir() {
        File dir = new File(app.getNoBackupFilesDir(), "incoming");
        if (!dir.exists()) dir.mkdirs();
        long now = System.currentTimeMillis();
        if (now - partSwept > 6 * 60 * 60 * 1000L) {
            partSwept = now;
            File[] kids = dir.listFiles();
            if (kids != null) for (File kid : kids) if (now - kid.lastModified() > 7L * 24 * 60 * 60 * 1000L) kid.delete();
        }
        return dir;
    }

    static final int MOVE_BLOCK = 8 << 20;

    /**
     * Moves src into dst from the end backwards, shrinking src after every block. Both copies never
     * exist in full at once, so receiving needs about 1x the file size free (plus one block), not 2x.
     */
    static void moveTailFirst(File src, java.nio.channels.FileChannel dst) throws java.io.IOException {
        try (java.io.RandomAccessFile raf = new java.io.RandomAccessFile(src, "rw");
             java.nio.channels.FileChannel in = raf.getChannel()) {
            java.nio.ByteBuffer buf = java.nio.ByteBuffer.allocate(MOVE_BLOCK);
            long end = in.size();
            while (end > 0) {
                long start = Math.max(0, end - MOVE_BLOCK);
                buf.clear();
                buf.limit((int) (end - start));
                while (buf.hasRemaining()) {
                    if (in.read(buf, start + buf.position()) < 0) throw new java.io.IOException("short read");
                }
                buf.flip();
                long at = start;
                while (buf.hasRemaining()) at += dst.write(buf, at);
                dst.force(false);
                in.truncate(start);
                end = start;
            }
        }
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
        if (delete && file.file != null) {
            file.file.delete();
            new File(file.file.getPath() + ".meta").delete(); // the resume note goes with the partial
        }
    }

    private static boolean transferring() {
        return transfers > 0 || !liveTransfers.isEmpty();
    }

    private static boolean anyoneNearby() {
        for (Peer peer : peers.values()) if (peer.online) return true;
        return false;
    }

    /** The app just opened: start the foreground service (allowed from the foreground). */
    static void ensureService() {
        if (app != null && !serviceOn) serviceOn = NexusPresenceService.ensure(app);
    }

    /** Takes or lets go of the multicast lock and the foreground service, per PowerPolicy. */
    private static synchronized void applyPower() {
        if (app == null) return;
        long now = System.currentTimeMillis();
        boolean busy = transferring();
        boolean nearby = anyoneNearby();
        power.observe(nearby, busy, now);
        try {
            if (multicastLock != null) {
                boolean want = power.wantMulticast(busy);
                if (want && !multicastLock.isHeld()) multicastLock.acquire();
                else if (!want && multicastLock.isHeld()) multicastLock.release();
            }
        } catch (Exception e) {
            Log.w(TAG, "multicast " + e.getMessage());
        }
        boolean wantService = power.wantService(nearby, busy, now);
        if (wantService && !serviceOn) serviceOn = NexusPresenceService.ensure(app);
        else if (!wantService && serviceOn) { NexusPresenceService.stop(app); serviceOn = false; }
    }

    /** Sleeps up to ms, waking early when the screen comes on or the app opens. */
    private static void nap(long ms) {
        long end = System.currentTimeMillis() + ms;
        wakeBeacon = false;
        while (running && !wakeBeacon) {
            long left = end - System.currentTimeMillis();
            if (left <= 0) return;
            sleep(Math.min(250, left));
        }
    }

    private static void watchScreen() {
        try {
            android.content.IntentFilter filter = new android.content.IntentFilter();
            filter.addAction(Intent.ACTION_SCREEN_ON);
            filter.addAction(Intent.ACTION_SCREEN_OFF);
            android.content.BroadcastReceiver receiver = new android.content.BroadcastReceiver() {
                @Override public void onReceive(Context context, Intent intent) {
                    boolean on = Intent.ACTION_SCREEN_ON.equals(intent.getAction());
                    power.setScreen(on, System.currentTimeMillis());
                    if (on) wakeBeacon = true;
                    executor.execute(NexusEngine::applyPower);
                }
            };
            if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
            else app.registerReceiver(receiver, filter);
        } catch (Exception e) {
            Log.w(TAG, "screen " + e.getMessage());
        }
    }

    private static void holdWake(boolean on) {
        if (on) executor.execute(NexusEngine::applyPower); // a transfer is starting: take the multicast lock and service now
        try {
            if (wakeLock == null) return;
            if (on) {
                transfers += 1;
                if (!wakeLock.isHeld()) wakeLock.acquire(3 * 60 * 60 * 1000L);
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
