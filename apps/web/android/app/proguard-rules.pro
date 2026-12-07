-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

-keep class com.getcapacitor.** { *; }
-keep class me.nexusgo.app.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod public *;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.Permission <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keep public class * extends com.getcapacitor.Plugin { *; }

-dontwarn com.getcapacitor.**
