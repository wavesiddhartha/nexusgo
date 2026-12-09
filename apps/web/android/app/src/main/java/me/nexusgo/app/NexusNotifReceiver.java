package me.nexusgo.app;

import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

/** Inline Reply and Mark as read from a chat notification, without opening the app. */
public class NexusNotifReceiver extends BroadcastReceiver {
    static final String REPLY = "me.nexusgo.app.REPLY";
    static final String READ = "me.nexusgo.app.MARK_READ";
    static final String KEY_TEXT = "nexus_reply";

    @Override
    public void onReceive(Context context, Intent intent) {
        String peerId = intent.getStringExtra("nexus_peer");
        if (peerId == null || peerId.isEmpty()) return;
        String action = intent.getAction();
        CharSequence typed = null;
        if (REPLY.equals(action)) {
            Bundle input = RemoteInput.getResultsFromIntent(intent);
            if (input != null) typed = input.getCharSequence(KEY_TEXT);
        }
        final String text = typed == null ? "" : typed.toString().trim();
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                NexusEngine.start(context);
                if (REPLY.equals(action) && !text.isEmpty()) NexusEngine.replyFromNotification(peerId, text);
                else if (READ.equals(action)) NexusEngine.readFromNotification(peerId);
            } catch (Exception e) {
                Log.w("NexusLan", "notif action " + e.getMessage());
                NexusEngine.replyFailed(peerId);
            } finally {
                pending.finish();
            }
        }, "nexus-notif").start();
    }
}
