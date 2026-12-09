package me.nexusgo.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "NexusLan")
public class NexusLanPlugin extends Plugin {

    static final String LOCAL_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK";

    private static final ExecutorService executor = Executors.newCachedThreadPool();
    private static NexusLanPlugin ui;

    static NexusLanPlugin ui() { return ui; }

    void post(JSObject event) { notifyListeners("lan", event); }

    @Override
    public void load() {
        ui = this;
        NexusEngine.start(getContext().getApplicationContext());
        NexusPresenceService.ensure(getContext().getApplicationContext());
    }

    // Android share sheet: what was shared into NexusGo, waiting for the user to pick who gets it.
    private JSObject shared;
    private final List<Uri> sharedUris = new ArrayList<>();

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        takeShare(intent);
    }

    private void takeShare(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (NexusShareTile.ACTION.equals(action)) {
            // From the Quick Settings tile or widget: JS reads the clipboard once the window has focus.
            intent.setAction("me.nexusgo.SHARE_TAKEN");
            JSObject share = new JSObject();
            share.put("quick", true);
            share.put("items", new com.getcapacitor.JSArray());
            share.put("at", System.currentTimeMillis());
            shared = share;
            JSObject ev = new JSObject();
            ev.put("type", "share");
            ev.put("share", share);
            post(ev);
            return;
        }
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        intent.setAction("me.nexusgo.SHARE_TAKEN"); // handled once, even if the activity is recreated
        List<Uri> uris = new ArrayList<>();
        try {
            if (Intent.ACTION_SEND.equals(action)) {
                Uri one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (one != null) uris.add(one);
            } else {
                ArrayList<Uri> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (many != null) uris.addAll(many);
            }
        } catch (Exception ignored) {}
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        com.getcapacitor.JSArray items = new com.getcapacitor.JSArray();
        for (Uri uri : uris) {
            JSObject item = new JSObject();
            item.put("name", "file");
            item.put("size", -1);
            try (android.database.Cursor c = getContext().getContentResolver().query(uri, null, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int n = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                    int z = c.getColumnIndex(android.provider.OpenableColumns.SIZE);
                    if (n >= 0 && !c.isNull(n)) item.put("name", c.getString(n));
                    if (z >= 0 && !c.isNull(z)) item.put("size", c.getLong(z));
                }
            } catch (Exception ignored) {}
            String mime = getContext().getContentResolver().getType(uri);
            item.put("mime", mime == null ? "application/octet-stream" : mime);
            items.put(item);
        }
        if (uris.isEmpty() && (text == null || text.toString().trim().isEmpty())) return;
        sharedUris.clear();
        sharedUris.addAll(uris);
        JSObject share = new JSObject();
        if (text != null && !text.toString().trim().isEmpty()) share.put("text", text.toString().trim());
        share.put("items", items);
        share.put("at", System.currentTimeMillis());
        shared = share;
        JSObject ev = new JSObject();
        ev.put("type", "share");
        ev.put("share", share);
        post(ev);
    }

    /** What is waiting to be shared, if anything (the app may have started from the share sheet). */
    @PluginMethod
    public void pendingShare(PluginCall call) {
        if (shared == null && getActivity() != null) takeShare(getActivity().getIntent());
        JSObject out = new JSObject();
        if (shared != null) out.put("share", shared);
        call.resolve(out);
    }

    /** Sends every shared file to every chosen phone; each pair is its own transfer with its own progress. */
    @PluginMethod
    public void sendShared(PluginCall call) {
        com.getcapacitor.JSArray peers = call.getArray("peerIds");
        com.getcapacitor.JSArray given = call.getArray("uris"); // forwarding files already on this phone
        com.getcapacitor.JSArray out = new com.getcapacitor.JSArray();
        try {
            List<Uri> uris = new ArrayList<>();
            if (given != null && given.length() > 0) { for (int i = 0; i < given.length(); i++) uris.add(Uri.parse(given.getString(i))); }
            else uris.addAll(sharedUris);
            List<String> ids = new ArrayList<>();
            for (int p = 0; p < peers.length(); p++) ids.add(peers.getString(p));
            for (java.util.Map.Entry<String, Uri> job : NexusEngine.fanOut(ids, uris)) {
                JSObject sent = NexusEngine.sendUri(job.getKey(), job.getValue());
                sent.put("peerId", job.getKey());
                out.put(sent);
            }
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("sent", out);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearShare(PluginCall call) {
        shared = null;
        sharedUris.clear();
        call.resolve();
    }

    @Override
    protected void handleOnResume() {
        NexusEngine.setForeground(true);
        Intent intent = getActivity() == null ? null : getActivity().getIntent();
        if (intent == null) return;
        takeShare(intent);
        String peerId = intent.getStringExtra("nexus_peer");
        if (peerId == null || peerId.isEmpty()) return;
        intent.removeExtra("nexus_peer");
        JSObject ev = new JSObject();
        ev.put("type", "open");
        ev.put("peerId", peerId);
        post(ev);
    }

    @Override
    protected void handleOnPause() {
        NexusEngine.setForeground(false);
    }

    @Override
    protected void handleOnDestroy() {
        if (ui == this) ui = null;
    }

    @PluginMethod
    public void traceGet(PluginCall call) {
        call.resolve(NexusEngine.traceState());
    }

    @PluginMethod
    public void traceSet(PluginCall call) {
        NexusEngine.setTrace(call.getString("mode", "off"), (long) call.getData().optDouble("debugMs", 0));
        call.resolve(NexusEngine.traceState());
    }

    @PluginMethod
    public void traceSweep(PluginCall call) {
        NexusEngine.traceSweep(call.getBoolean("closing", false));
        call.resolve();
    }

    // ── QR guest drop ─────────────────────────────────────────────────────────────────────────
    private Uri dropPicked;
    private Uri dropTree;

    private void wireDrop() {
        GuestDrop.setListener(ev -> post(ev));
    }

    /** Starts a guest drop for a file in chat history ({id}) or the file picked with dropPick. */
    @PluginMethod
    public void dropStart(PluginCall call) {
        wireDrop();
        executor.execute(() -> {
            try {
                GuestDrop.Source src = new GuestDrop.Source();
                String id = call.getString("id", "");
                Uri uri = null;
                String name = "file", mime = "application/octet-stream";
                long size = -1;
                if (id != null && !id.isEmpty()) {
                    JSObject info = NexusEngine.fileInfo(id);
                    if (info == null) throw new IllegalArgumentException("This file is no longer on this phone");
                    uri = Uri.parse(info.getString("uri"));
                    name = info.getString("name", "file");
                    mime = info.getString("mime", "application/octet-stream");
                    size = info.optLong("size", -1);
                } else if (call.getBoolean("folder", false)) {
                    if (dropTree == null) throw new IllegalArgumentException("Pick a folder to share");
                    GuestDrop.Source tree = GuestDrop.fromTree(getContext().getApplicationContext(), dropTree);
                    call.resolve(GuestDrop.start(getContext().getApplicationContext(), tree, call.getData().optLong("ttlMs", 0)));
                    return;
                } else if (dropPicked != null) {
                    uri = dropPicked;
                    String[] meta = describe(uri);
                    name = meta[0];
                    mime = meta[1];
                    size = Long.parseLong(meta[2]);
                }
                if (uri == null) throw new IllegalArgumentException("Pick a file to share");
                src.uris.add(uri);
                src.names.add(name);
                src.sizes.add(size);
                src.name = name;
                src.mime = mime;
                call.resolve(GuestDrop.start(getContext().getApplicationContext(), src, call.getData().optLong("ttlMs", 0)));
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Could not start the guest drop" : e.getMessage());
            }
        });
    }

    /** Picks a file to share by QR, without sending it to anyone. */
    @PluginMethod
    public void dropPick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "dropPicked");
    }

    @ActivityCallback
    private void dropPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            JSObject none = new JSObject();
            none.put("cancelled", true);
            call.resolve(none);
            return;
        }
        dropPicked = uri;
        JSObject o = new JSObject();
        String[] meta = describe(uri);
        o.put("name", meta[0]);
        o.put("mime", meta[1]);
        o.put("size", Long.parseLong(meta[2]));
        call.resolve(o);
    }

    /** Picks a folder (Storage Access Framework) to share by QR as a zip. */
    @PluginMethod
    public void dropPickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "dropPickedFolder");
    }

    @ActivityCallback
    private void dropPickedFolder(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            JSObject none = new JSObject();
            none.put("cancelled", true);
            call.resolve(none);
            return;
        }
        dropTree = uri;
        JSObject o = new JSObject();
        o.put("folder", true);
        call.resolve(o);
    }

    private String[] describe(Uri uri) {
        String name = "file", mime = "application/octet-stream";
        long size = -1;
        try (android.database.Cursor c = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int n = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                int z = c.getColumnIndex(android.provider.OpenableColumns.SIZE);
                if (n >= 0 && !c.isNull(n)) name = c.getString(n);
                if (z >= 0 && !c.isNull(z)) size = c.getLong(z);
            }
        } catch (Exception ignored) {}
        try {
            String m = getContext().getContentResolver().getType(uri);
            if (m != null) mime = m;
        } catch (Exception ignored) {}
        return new String[] { name, mime, String.valueOf(size) };
    }

    // ── Zero Wi-Fi hotspot mode ────────────────────────────────────────────────────────────────
    private PluginCall hotspotPending;

    @PluginMethod
    public void hotspotStart(PluginCall call) {
        HotspotMode.init(getContext(), ev -> post(ev));
        String perm = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.NEARBY_WIFI_DEVICES : Manifest.permission.ACCESS_FINE_LOCATION;
        if (getContext().checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED && getActivity() != null) {
            hotspotPending = call;
            ActivityCompat.requestPermissions(getActivity(), new String[] { perm }, 4402);
            return;
        }
        HotspotMode.start();
        call.resolve(HotspotMode.status());
    }

    @Override
    protected void handleRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.handleRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != 4402 || hotspotPending == null) return;
        PluginCall call = hotspotPending;
        hotspotPending = null;
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (granted) HotspotMode.start();
        JSObject out = HotspotMode.status();
        if (!granted) {
            try {
                out.put("state", "failed");
                out.put("message", Build.VERSION.SDK_INT >= 33
                    ? "Allow Nearby devices to start the hotspot."
                    : "Allow Location to start the hotspot. Android asks for it to use Wi-Fi features.");
            } catch (Exception ignored) {}
        }
        call.resolve(out);
    }

    @PluginMethod
    public void hotspotStop(PluginCall call) {
        HotspotMode.stop();
        call.resolve(HotspotMode.status());
    }

    @PluginMethod
    public void hotspotStatus(PluginCall call) {
        HotspotMode.init(getContext(), ev -> post(ev));
        call.resolve(HotspotMode.status());
    }

    @PluginMethod
    public void dropStop(PluginCall call) {
        GuestDrop.stop("stopped");
        call.resolve();
    }

    @PluginMethod
    public void dropStatus(PluginCall call) {
        call.resolve(GuestDrop.status());
    }

    @PluginMethod
    public void getState(PluginCall call) {
        call.resolve(NexusEngine.getState());
    }

    @PluginMethod
    public void rename(PluginCall call) {
        work(call, () -> NexusEngine.rename(call.getString("name", "")));
    }

    @PluginMethod
    public void profile(PluginCall call) {
        NexusEngine.profile(call.getString("about"), call.getString("avatar"));
        call.resolve();
    }

    @PluginMethod
    public void block(PluginCall call) {
        NexusEngine.block(call.getString("peerId", ""));
        call.resolve();
    }

    @PluginMethod
    public void erase(PluginCall call) {
        NexusEngine.erase();
        call.resolve();
    }

    /**
     * Clipboard, only when the user is in a chat with an empty composer (never in the background).
     * The clip's timestamp is checked first; its text is read only for a clip we have not offered yet,
     * so Android 12+'s "pasted from your clipboard" notice shows at most once per copied item.
     */
    @PluginMethod
    public void clip(PluginCall call) {
        JSObject out = new JSObject();
        try {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) getContext().getSystemService(android.content.Context.CLIPBOARD_SERVICE);
            android.content.ClipDescription desc = cm == null ? null : cm.getPrimaryClipDescription();
            boolean texty = desc != null && (desc.hasMimeType(android.content.ClipDescription.MIMETYPE_TEXT_PLAIN) || desc.hasMimeType(android.content.ClipDescription.MIMETYPE_TEXT_HTML));
            if (desc == null || !texty) { call.resolve(out); return; }
            if (Build.VERSION.SDK_INT >= 33 && desc.getExtras() != null && desc.getExtras().getBoolean(android.content.ClipDescription.EXTRA_IS_SENSITIVE, false)) { call.resolve(out); return; }
            long stamp = Build.VERSION.SDK_INT >= 26 ? desc.getTimestamp() : 0;
            out.put("stamp", stamp);
            // Only fresh copies: something copied hours ago is not what you meant to send now.
            if (stamp != 0 && android.os.SystemClock.elapsedRealtime() - stamp > 10 * 60 * 1000L) { call.resolve(out); return; }
            if (stamp != 0 && stamp == call.getLong("since", -1L)) { call.resolve(out); return; }
            android.content.ClipData data = cm.getPrimaryClip();
            if (data != null && data.getItemCount() > 0) {
                CharSequence text = data.getItemAt(0).coerceToText(getContext());
                if (text != null) {
                    String t = text.toString().trim();
                    if (t.length() > 2000) t = t.substring(0, 2000);
                    if (!t.isEmpty()) out.put("text", t);
                }
            }
        } catch (Exception ignored) {}
        call.resolve(out);
    }

    /** True when LAN traffic is allowed: always below Android 17, and on 17+ only once ACCESS_LOCAL_NETWORK is granted. */
    @PluginMethod
    public void localNetwork(PluginCall call) {
        JSObject out = new JSObject();
        out.put("granted", Build.VERSION.SDK_INT < 37 || getContext().checkSelfPermission(LOCAL_NETWORK) == PackageManager.PERMISSION_GRANTED);
        call.resolve(out);
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getActivity() != null) {
            List<String> need = new ArrayList<>();
            if (getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                need.add(Manifest.permission.POST_NOTIFICATIONS);
            }
            if (getContext().checkSelfPermission(Manifest.permission.NEARBY_WIFI_DEVICES) != PackageManager.PERMISSION_GRANTED) {
                need.add(Manifest.permission.NEARBY_WIFI_DEVICES);
            }
            // Android 17 blocks LAN sockets for apps targeting 37+ until this runtime permission is granted.
            if (Build.VERSION.SDK_INT >= 37 && getContext().checkSelfPermission(LOCAL_NETWORK) != PackageManager.PERMISSION_GRANTED) {
                need.add(LOCAL_NETWORK);
            }
            if (!need.isEmpty()) {
                ActivityCompat.requestPermissions(getActivity(), need.toArray(new String[0]), 4401);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void receipt(PluginCall call) {
        work(call, () -> NexusEngine.receipt(call.getString("peerId"), call.getString("id")));
    }

    @PluginMethod
    public void markSeen(PluginCall call) {
        NexusEngine.markSeen(call.getString("peerId", ""));
        call.resolve();
    }

    @PluginMethod
    public void watching(PluginCall call) {
        NexusEngine.setWatching(call.getString("peerId", ""));
        call.resolve();
    }

    @PluginMethod
    public void typing(PluginCall call) {
        NexusEngine.typing(call.getString("peerId"), call.getBoolean("on", true) == Boolean.TRUE);
        call.resolve();
    }

    @PluginMethod
    public void pair(PluginCall call) {
        Integer port = call.getInt("port");
        NexusEngine.pair(call.getString("id"), call.getString("host"), port == null ? 0 : port);
        call.resolve();
    }

    @PluginMethod
    public void deleteMessage(PluginCall call) {
        Boolean everyone = call.getBoolean("everyone", false);
        work(call, () -> NexusEngine.deleteMessage(call.getString("peerId"), call.getString("id"), Boolean.TRUE.equals(everyone)));
    }

    @PluginMethod
    public void editMessage(PluginCall call) {
        work(call, () -> NexusEngine.editMessage(call.getString("peerId"), call.getString("id"), call.getString("text", "")));
    }

    @PluginMethod
    public void saveToDevice(PluginCall call) {
        String id = call.getString("id", "");
        new Thread(() -> {
            try { call.resolve(NexusEngine.saveToDevice(id)); }
            catch (Exception e) { call.reject(e.getMessage() == null ? "Could not save the file" : e.getMessage()); }
        }, "nexus-save").start();
    }

    @PluginMethod
    public void clearChat(PluginCall call) { work(call, () -> NexusEngine.clearChat(call.getString("peerId", ""))); }

    @PluginMethod
    public void unblock(PluginCall call) { work(call, () -> NexusEngine.unblock(call.getString("peerId", ""))); }

    @PluginMethod
    public void setMute(PluginCall call) {
        work(call, () -> NexusEngine.setMute(call.getString("peerId", ""), Boolean.TRUE.equals(call.getBoolean("on", true))));
    }

    @PluginMethod
    public void share(PluginCall call) {
        if (NexusEngine.share(call.getString("id", ""), call.getString("text", ""))) call.resolve();
        else call.reject("This file is not on this phone");
    }

    @PluginMethod
    public void storage(PluginCall call) { call.resolve(NexusEngine.storage()); }

    @PluginMethod
    public void clearCache(PluginCall call) { work(call, NexusEngine::clearCache); }

    @PluginMethod
    public void openFile(PluginCall call) {
        if (NexusEngine.openFile(call.getString("id", ""))) call.resolve();
        else call.reject("That file is no longer on this phone");
    }

    /** NexusGo is light only: solid bars in the app colour with dark icons. */
    @PluginMethod
    public void systemBars(PluginCall call) {
        String color = call.getString("color", "#FFFFFF");
        if (getActivity() == null) { call.resolve(); return; }
        getActivity().runOnUiThread(() -> {
            MainActivity.paintBars(getActivity(), Color.parseColor(color));
            call.resolve();
        });
    }

    @PluginMethod
    public void sendChat(PluginCall call) {
        work(call, () -> NexusEngine.sendChat(call.getString("peerId"), call.getString("text", ""), call.getString("id"), call.getObject("reply")));
    }

    @PluginMethod
    public void settings(PluginCall call) { call.resolve(NexusEngine.settings()); }

    @PluginMethod
    public void setSound(PluginCall call) {
        work(call, () -> { NexusEngine.setSound(call.getString("sound", "pebble")); NexusEngine.playTone(call.getString("sound", "pebble")); });
    }

    @PluginMethod
    public void previewSound(PluginCall call) { work(call, () -> NexusEngine.playTone(call.getString("sound", "pebble"))); }

    @PluginMethod
    public void setAlerts(PluginCall call) { work(call, () -> NexusEngine.setAlerts(Boolean.TRUE.equals(call.getBoolean("on", true)))); }

    @PluginMethod
    public void setPeerAlerts(PluginCall call) {
        work(call, () -> NexusEngine.setPeerAlerts(call.getString("peerId", ""), Boolean.TRUE.equals(call.getBoolean("on", true))));
    }

    @PluginMethod
    public void nudge(PluginCall call) { work(call, () -> NexusEngine.nudge(call.getString("peerId", ""))); }

    @PluginMethod
    public void dismissAlert(PluginCall call) { work(call, () -> NexusEngine.dismissAlert(call.getString("peerId", ""))); }

    /** Opens the system picker and streams the chosen file natively, without passing bytes through the WebView. */
    @PluginMethod
    public void pickFile(PluginCall call) {
        boolean media = "media".equals(call.getString("kind", "any"));
        Intent intent;
        if (media && Build.VERSION.SDK_INT >= 33) {
            intent = new Intent(MediaStore.ACTION_PICK_IMAGES);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "image/*", "video/*" });
        } else {
            intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            if (media) intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "image/*", "video/*" });
        }
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            JSObject none = new JSObject();
            none.put("cancelled", true);
            call.resolve(none);
            return;
        }
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) {
            // Not every provider offers persistable access; the send still works while the app runs.
        }
        call.resolve(NexusEngine.sendUri(call.getString("peerId"), uri));
    }

    @PluginMethod
    public void react(PluginCall call) {
        work(call, () -> NexusEngine.react(call.getString("peerId"), call.getString("id"), call.getString("emoji", "")));
    }

    @PluginMethod
    public void fileBegin(PluginCall call) {
        work(call, () -> NexusEngine.fileBegin(
            call.getString("peerId"), call.getString("id"), call.getString("name", "file"),
            call.getString("mime", "application/octet-stream"),
            call.getData().optLong("size"), call.getData().optLong("ms")));
    }

    @PluginMethod
    public void filePart(PluginCall call) {
        work(call, () -> NexusEngine.filePart(
            call.getString("peerId"), call.getString("id"), call.getString("data", ""),
            call.getData().optLong("at", -1)));
    }

    @PluginMethod
    public void fileEnd(PluginCall call) {
        work(call, () -> NexusEngine.fileEnd(
            call.getString("peerId"), call.getString("id"), call.getString("name", "file"),
            call.getString("mime", "application/octet-stream"),
            call.getData().optLong("size"), call.getData().optLong("ms"),
            call.getString("thumb"), call.getString("data")));
    }

    @PluginMethod
    public void pauseTransfer(PluginCall call) {
        NexusEngine.pauseTransfer(call.getString("peerId"), call.getString("id"));
        call.resolve();
    }

    @PluginMethod
    public void resumeTransfer(PluginCall call) {
        NexusEngine.resumeTransfer(call.getString("peerId"), call.getString("id"));
        call.resolve();
    }

    @PluginMethod
    public void fileCancel(PluginCall call) {
        NexusEngine.fileCancel(call.getString("peerId"), call.getString("id"));
        call.resolve();
    }

    // ---- Rooms ----

    private void answer(PluginCall call, Answer a) {
        executor.execute(() -> {
            try { call.resolve(a.run()); }
            catch (Exception e) { call.reject(e.getMessage() == null ? "Something went wrong" : e.getMessage()); }
        });
    }

    private interface Answer { JSObject run() throws Exception; }

    /** Quick share with an empty clipboard: pick a picture (the system photo picker, no media permission). */
    @PluginMethod
    public void quickPick(PluginCall call) {
        Intent intent;
        if (Build.VERSION.SDK_INT >= 33) {
            intent = new Intent(MediaStore.ACTION_PICK_IMAGES);
        } else {
            intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/*");
        }
        startActivityForResult(call, intent, "quickPicked");
    }

    @ActivityCallback
    private void quickPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            JSObject none = new JSObject();
            none.put("cancelled", true);
            call.resolve(none);
            return;
        }
        Intent send = new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uri);
        takeShare(send);
        JSObject out = new JSObject();
        if (shared != null) out.put("share", shared);
        call.resolve(out);
    }

    @PluginMethod
    public void dataSaved(PluginCall call) { call.resolve(NexusEngine.dataSavedJson()); }

    @PluginMethod
    public void dataSavedReset(PluginCall call) { answer(call, NexusEngine::dataSavedReset); }

    @PluginMethod
    public void roomsList(PluginCall call) { call.resolve(NexusEngine.roomsJson()); }

    @PluginMethod
    public void roomCreate(PluginCall call) { answer(call, () -> NexusEngine.roomCreate(call.getString("name", ""))); }

    @PluginMethod
    public void roomJoin(PluginCall call) { answer(call, () -> NexusEngine.roomJoin(call.getString("id", ""))); }

    @PluginMethod
    public void roomLeave(PluginCall call) { answer(call, NexusEngine::roomLeave); }

    @PluginMethod
    public void roomEnd(PluginCall call) { answer(call, NexusEngine::roomEnd); }

    @PluginMethod
    public void roomSend(PluginCall call) { answer(call, () -> NexusEngine.roomSend(call.getString("text", ""))); }

    /** Picks a file and fans it out to everyone in the room. */
    @PluginMethod
    public void roomPickFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "roomPicked");
    }

    @ActivityCallback
    private void roomPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            JSObject none = new JSObject();
            none.put("cancelled", true);
            call.resolve(none);
            return;
        }
        try { getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) {}
        answer(call, () -> NexusEngine.roomSendFile(uri));
    }

    /** Sends a file already on this phone (by uri) to the room. */
    @PluginMethod
    public void roomSendUri(PluginCall call) { answer(call, () -> NexusEngine.roomSendFile(Uri.parse(call.getString("uri", "")))); }

    private void work(PluginCall call, Work work) {
        executor.execute(() -> {
            try {
                work.run();
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Send failed" : e.getMessage());
            }
        });
    }

    private interface Work { void run() throws Exception; }
}
