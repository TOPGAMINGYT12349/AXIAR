# Keep JavascriptInterface bridge methods intact in release builds
-keepclassmembers class com.axiar.music.MainActivity$AxiarAndroidJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.axiar.music.AxiarAutoMediaService { *; }
