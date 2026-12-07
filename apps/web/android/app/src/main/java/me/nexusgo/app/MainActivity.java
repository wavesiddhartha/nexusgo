package me.nexusgo.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** The app background. NexusGo is light only, so the bars always match it. */
    static final int BAR_COLOR = Color.parseColor("#F7F6F3");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NexusLanPlugin.class);
        super.onCreate(savedInstanceState);
        // Light bars with dark icons, whatever the phone's dark-mode setting is.
        EdgeToEdge.enable(this,
            SystemBarStyle.light(BAR_COLOR, BAR_COLOR),
            SystemBarStyle.light(BAR_COLOR, BAR_COLOR));
        paintBars(this, BAR_COLOR);
    }

    @Override
    public void onResume() {
        super.onResume();
        paintBars(this, BAR_COLOR);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
    }

    /** Solid bar colour (no translucent scrim) and dark status and navigation icons. */
    @SuppressWarnings("deprecation")
    static void paintBars(Activity activity, int color) {
        Window window = activity.getWindow();
        View decor = window.getDecorView();
        // On Android 15+ the bars are transparent and the page shows through; on older WebViews
        // Capacitor pads the decor view, so its background is what fills the bar area.
        decor.setBackgroundColor(color);
        if (Build.VERSION.SDK_INT < 35) {
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
        }
        if (Build.VERSION.SDK_INT >= 29) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, decor);
        bars.setAppearanceLightStatusBars(true);
        bars.setAppearanceLightNavigationBars(true);
    }
}
