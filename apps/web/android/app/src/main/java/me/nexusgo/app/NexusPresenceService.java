package me.nexusgo.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

/** Keeps discovery and messages alive while NexusGo is in the background. */
public class NexusPresenceService extends Service {

    static final int NOTE_ID = 41;

    /** Starts the service; false when Android refuses (a background start on Android 12+). */
    static boolean ensure(Context context) {
        try {
            Intent intent = new Intent(context, NexusPresenceService.class);
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
            else context.startService(intent);
            return true;
        } catch (Exception e) {
            Log.w("NexusLan", "presence " + e.getMessage());
            return false;
        }
    }

    /** Lets the process idle: nobody nearby and nothing moving for a while (see PowerPolicy). */
    static void stop(Context context) {
        try {
            context.stopService(new Intent(context, NexusPresenceService.class));
            Log.i("NexusLan", "presence stopped: nobody nearby");
        } catch (Exception e) {
            Log.w("NexusLan", "presence stop " + e.getMessage());
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NexusEngine.start(getApplicationContext());
        Notification note = build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTE_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        } else {
            startForeground(NOTE_ID, note);
        }
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification build() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null && nm.getNotificationChannel("nexus_presence") == null) {
            NotificationChannel channel = new NotificationChannel(
                "nexus_presence", "On this Wi-Fi", NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            nm.createNotificationChannel(channel);
        }
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
            this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, "nexus_presence")
            .setSmallIcon(R.drawable.ic_stat_nexus)
            .setContentTitle("NexusGo")
            .setContentText("On this Wi-Fi")
            .setContentIntent(pending)
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .build();
    }
}
