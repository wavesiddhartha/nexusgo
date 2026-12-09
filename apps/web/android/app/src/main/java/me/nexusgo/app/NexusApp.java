package me.nexusgo.app;

import android.app.Application;
import androidx.appcompat.app.AppCompatDelegate;

/** Starts LAN discovery with the process so a returning phone is still itself. */
public class NexusApp extends Application {

    @Override
    public void onCreate() {
        super.onCreate();
        // NexusGo has one look: light. Keep it even when the phone is in dark mode.
        AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_NO);
        NexusEngine.start(this);
        NexusPresenceService.ensure(this);
    }
}
