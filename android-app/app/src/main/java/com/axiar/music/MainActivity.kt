package com.axiar.music

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK

        requestAndroidRuntimePermissions()
        startService(Intent(this, AxiarAutoMediaService::class.java))

        webView = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.allowFileAccess = false
            settings.setSupportMultipleWindows(false)
            // Keep a standard modern Chrome Mobile UA so Google OAuth & YouTube IFrame work cleanly
            settings.userAgentString = settings.userAgentString.replace("; wv", "")
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        webView.addJavascriptInterface(AxiarAndroidJsBridge(), "axiarAndroid")

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                runOnUiThread {
                    val allowed = request.resources.filter {
                        it == PermissionRequest.RESOURCE_AUDIO_CAPTURE ||
                            it == PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID
                    }.toTypedArray()
                    if (allowed.isNotEmpty()) {
                        request.grant(allowed)
                    } else {
                        request.deny()
                    }
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val host = uri.host.orEmpty().lowercase()
                val appHost = Uri.parse(BuildConfig.AXIAR_WEB_URL).host.orEmpty().lowercase()

                // Keep AXIAR app + embedded YouTube & Firebase auth flows inside WebView/Custom Tabs cleanly
                if (host == appHost || host.endsWith(".run.app") || host.endsWith("firebaseapp.com")) {
                    return false
                }
                if (host.contains("accounts.google.com") || host.contains("discord.gg") || host.contains("youtube.com")) {
                    openInChromeCustomTab(uri.toString())
                    return true
                }
                return false
            }
        }

        setContentView(webView)

        AxiarAutoBridgeBus.onCommandToWeb = { payload ->
            dispatchCommandToWeb(payload)
        }

        val startUrl = if (intent?.data?.host == "carmode") {
            "${BuildConfig.AXIAR_WEB_URL}/?view=carmode"
        } else {
            BuildConfig.AXIAR_WEB_URL
        }
        webView.loadUrl(startUrl)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // First let AXIAR close open overlays (Car Mode / Full-Screen Player / Settings) cleanly
                dispatchCommandToWeb(JSONObject().put("type", "back-pressed"))
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    moveTaskToBack(true)
                }
            }
        })
    }

    override fun onDestroy() {
        AxiarAutoBridgeBus.onCommandToWeb = null
        super.onDestroy()
    }

    private fun dispatchCommandToWeb(payload: JSONObject) {
        val escaped = JSONObject.quote(payload.toString())
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__axiarDispatchAndroidCommand && window.__axiarDispatchAndroidCommand($escaped);",
                null
            )
        }
    }

    private fun openInChromeCustomTab(url: String) {
        try {
            val customTabs = CustomTabsIntent.Builder()
                .setShowTitle(true)
                .build()
            customTabs.launchUrl(this, Uri.parse(url))
        } catch (_: Exception) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }
    }

    private fun requestAndroidRuntimePermissions() {
        val needed = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.RECORD_AUDIO)
        }
        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), 9001)
        }
    }

    private fun performNativeHaptic(kind: String) {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            if (!vibrator.hasVibrator()) return

            val durationMs = when (kind) {
                "confirm" -> 22L
                "warning" -> 35L
                "beat" -> 10L
                else -> 12L
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(
                    VibrationEffect.createOneShot(durationMs, VibrationEffect.DEFAULT_AMPLITUDE)
                )
            }
        } catch (_: Exception) {
            // Ignore devices without vibration motor
        }
    }

    inner class AxiarAndroidJsBridge {
        @JavascriptInterface
        fun isNativeAndroid(): Boolean = true

        @JavascriptInterface
        fun isAndroidAutoConnected(): Boolean = AxiarAutoBridgeBus.isCarConnected

        @JavascriptInterface
        fun syncNowPlaying(jsonPayload: String) {
            AxiarAutoBridgeBus.updateNowPlayingFromJson(jsonPayload)
        }

        @JavascriptInterface
        fun syncAutoCatalog(jsonPayload: String) {
            AxiarAutoBridgeBus.updateCatalogFromJson(jsonPayload)
        }

        @JavascriptInterface
        fun haptic(kind: String) {
            performNativeHaptic(kind)
        }

        @JavascriptInterface
        fun setKeepScreenOn(enabled: Boolean) {
            runOnUiThread {
                if (enabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
            }
        }

        @JavascriptInterface
        fun shareTrack(title: String, artist: String, url: String) {
            runOnUiThread {
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, "Listen on AXIAR")
                    putExtra(Intent.EXTRA_TEXT, "Listening to $title by $artist on AXIAR: $url")
                }
                startActivity(Intent.createChooser(sendIntent, "Share Song"))
            }
        }

        @JavascriptInterface
        fun openExternalUrl(url: String) {
            if (url.startsWith("https://") || url.startsWith("http://")) {
                runOnUiThread { openInChromeCustomTab(url) }
            }
        }
    }
}
