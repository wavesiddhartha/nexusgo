package me.nexusgo.app;

import android.app.Application;

/** Starts LAN discovery with the process so a returning phone is still itself. */
public class NexusApp extends Application {

    @Override
    public void onCreate() {
        super.onCreate();
        NexusEngine.start(this);
        NexusPresenceService.ensure(this);
    }
}
