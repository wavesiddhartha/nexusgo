package me.nexusgo.app;

import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** Quick Settings tile "NexusGo Share": opens Send to… with the clipboard, or a picture picker when it's empty. */
public class NexusShareTile extends TileService {
    static final String ACTION = "me.nexusgo.app.QUICK_SHARE";

    static Intent quickIntent(android.content.Context c) {
        return new Intent(c, MainActivity.class).setAction(ACTION)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }

    @Override
    public void onStartListening() {
        Tile tile = getQsTile();
        if (tile == null) return;
        tile.setLabel("NexusGo Share");
        tile.setIcon(Icon.createWithResource(this, R.drawable.ic_stat_nexus));
        tile.setState(Tile.STATE_INACTIVE);
        tile.updateTile();
    }

    @Override
    public void onClick() {
        Intent open = quickIntent(this);
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 7, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        } else {
            startActivityAndCollapse(open);
        }
    }
}
