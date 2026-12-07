package me.nexusgo.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "NexusLan")
public class NexusLanPlugin extends Plugin {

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

    @Override
    protected void handleOnResume() {
        NexusEngine.setForeground(true);
        Intent intent = getActivity() == null ? null : getActivity().getIntent();
        if (intent == null) return;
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
    public void getState(PluginCall call) {
        call.resolve(NexusEngine.getState());
    }

    @PluginMethod
    public void rename(PluginCall call) {
        work(call, () -> NexusEngine.rename(call.getString("name", "")));
    }

    @PluginMethod
    public void profile(PluginCall call) {
        NexusEngine.profile(call.getString("about", ""));
        call.resolve();
    }

    @PluginMethod
    public void erase(PluginCall call) {
        NexusEngine.erase();
        call.resolve();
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
        work(call, () -> NexusEngine.deleteMessage(call.getString("peerId"), call.getString("id")));
    }

    @PluginMethod
    public void sendChat(PluginCall call) {
        work(call, () -> NexusEngine.sendChat(call.getString("peerId"), call.getString("text", "")));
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
            call.getString("peerId"), call.getString("id"), call.getString("data", "")));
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
    public void fileCancel(PluginCall call) {
        NexusEngine.fileCancel(call.getString("peerId"), call.getString("id"));
        call.resolve();
    }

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
