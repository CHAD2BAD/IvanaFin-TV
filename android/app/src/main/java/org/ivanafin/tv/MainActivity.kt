package org.ivanafin.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputMethodManager
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import org.json.JSONObject

/**
 * IvanaFin on Android TV / Fire TV: the same app as on Samsung and LG (src/, shown in a WebView), with Android's own
 * player for films and episodes. The film is drawn behind the page; while it plays the page is see-through.
 * The page's side of this is src/js/native.js.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var root: FrameLayout
    private lateinit var video: VideoPlayer
    private lateinit var updater: Updater
    private val main = Handler(Looper.getMainLooper())
    private var pageReady = false
    private val awake = HashSet<String>() // what keeps the screen on: "video", "audio"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        setContentView(root)
        fullscreen()
        video = VideoPlayer(this, root) { js(it) }
        updater = Updater(this) { js(it) }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG || BuildConfig.APPLICATION_ID.endsWith(".tv"))
        openPage()
    }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    @Suppress("DEPRECATION")
    private fun openPage() {
        pageReady = false
        web = object : WebView(this) {
            // the keyboard's button: Search / Done instead of Previous + Next
            override fun onCreateInputConnection(a: EditorInfo): InputConnection? {
                val c = super.onCreateInputConnection(a)
                a.imeOptions = a.imeOptions and (EditorInfo.IME_FLAG_NAVIGATE_NEXT or EditorInfo.IME_FLAG_NAVIGATE_PREVIOUS).inv()
                val act = a.imeOptions and EditorInfo.IME_MASK_ACTION
                if (act == EditorInfo.IME_ACTION_NEXT || act == EditorInfo.IME_ACTION_UNSPECIFIED || act == EditorInfo.IME_ACTION_NONE) a.imeOptions = (a.imeOptions and EditorInfo.IME_MASK_ACTION.inv()) or EditorInfo.IME_ACTION_DONE
                return c
            }
        }.apply {
            setBackgroundColor(Color.TRANSPARENT)
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER
            if (Build.VERSION.SDK_INT >= 26) defaultFocusHighlightEnabled = false // (Android's line around the whole screen)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                // the page is inside the app and asks the user's own Jellyfin server for everything, as on the TVs
                allowFileAccess = true
                allowUniversalAccessFromFileURLs = true
                // laid out 1920 wide, as on a Samsung TV (index.html says width=1920)
                useWideViewPort = true
                loadWithOverviewMode = true
                textZoom = 100
                minimumFontSize = 1
                minimumLogicalFontSize = 1
                setNeedInitialFocus(false) // (else it selects the first button by itself whenever it gets the focus)
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = !r.url.toString().startsWith(PAGE)
                override fun onPageFinished(v: WebView, url: String) { pageReady = true }
                override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean {
                    // out of memory: start the page again (the sign-in and settings are kept)
                    video.stop()
                    root.removeView(v)
                    v.destroy()
                    openPage()
                    return true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                    if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) android.util.Log.e("IvanaFin", "${m.message()} (${m.sourceId()}:${m.lineNumber()})")
                    return true
                }
            }
            addJavascriptInterface(Bridge(), "IvfAndroid")
        }
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        web.requestFocus()
        web.loadUrl(PAGE)
    }

    private fun js(code: String) { if (pageReady) web.evaluateJavascript(code, null) }

    // ---- the remote ----
    // Arrows and OK go to the page by themselves; Back and the media keys are sent with the codes Samsung uses.
    override fun dispatchKeyEvent(e: KeyEvent): Boolean {
        val code = when (e.keyCode) {
            KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE -> 10009
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> 10252
            KeyEvent.KEYCODE_MEDIA_PLAY -> 415
            KeyEvent.KEYCODE_MEDIA_PAUSE -> 19
            KeyEvent.KEYCODE_MEDIA_STOP -> 413
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> 417
            KeyEvent.KEYCODE_MEDIA_REWIND -> 412
            KeyEvent.KEYCODE_MEDIA_NEXT -> 10233
            KeyEvent.KEYCODE_MEDIA_PREVIOUS -> 10232
            else -> 0
        }
        // OK once per press: held a little long it repeats, and the page cannot tell (e.repeat is false in the WebView) -
        // the repeat pressed what the next page selects (a song opened paused)
        if (e.action == KeyEvent.ACTION_DOWN && e.repeatCount > 0 && (e.keyCode == KeyEvent.KEYCODE_DPAD_CENTER || e.keyCode == KeyEvent.KEYCODE_ENTER)) return true
        if (code == 0) return super.dispatchKeyEvent(e)
        if (!pageReady) return if (code == 10009) super.dispatchKeyEvent(e) else true
        if (code == 10009 && keyboardOpen()) {
            if (e.action == KeyEvent.ACTION_UP) keyboard(false)
            return true
        }
        // (Back once per press: held down it would walk out of the app)
        if (e.action == KeyEvent.ACTION_DOWN && !(code == 10009 && e.repeatCount > 0)) js("window.__nk&&__nk($code)")
        return true
    }

    private fun keyboardOpen(): Boolean {
        if (Build.VERSION.SDK_INT >= 30) return root.rootWindowInsets?.isVisible(WindowInsets.Type.ime()) == true
        // (older: the keyboard covers part of the window)
        val r = android.graphics.Rect()
        root.getWindowVisibleDisplayFrame(r)
        return root.height - r.bottom > root.height / 6
    }

    private fun keyboard(show: Boolean) {
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        if (show) { web.requestFocus(); imm.showSoftInput(web, 0) } else imm.hideSoftInputFromWindow(web.windowToken, 0)
    }

    private fun keepAwake(who: String, on: Boolean) {
        if (on) awake.add(who) else awake.remove(who)
        if (awake.isEmpty()) window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    private fun openMoonlight(): Boolean {
        val g = BuildConfig.GAMES.split('|')
        if (g.size == 4) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW).setClassName(MOONLIGHT, "$MOONLIGHT.ShortcutTrampoline")
                    .putExtra("UUID", g[0]).putExtra("Name", g[1]).putExtra("AppId", g[2]).putExtra("AppName", g[3]))
                return true
            } catch (e: Exception) { /* not that version of Moonlight: just open it */ }
        }
        return try {
            val i = packageManager.getLeanbackLaunchIntentForPackage(MOONLIGHT) ?: packageManager.getLaunchIntentForPackage(MOONLIGHT) ?: return false
            startActivity(i)
            true
        } catch (e: Exception) { false }
    }

    /** What the page can ask for (window.IvfAndroid). Called on the WebView's own thread. */
    inner class Bridge {
        private fun ui(f: () -> Unit) { main.post(f) }
        private val info by lazy {
            JSONObject().put("name", if (Build.MANUFACTURER.equals("Amazon", true)) "Fire TV" else "Android TV")
                .put("model", Build.MODEL).put("codecs", Codecs.json()).toString()
        }
        @JavascriptInterface fun info(): String = info
        @JavascriptInterface fun exit() = ui { finish() }
        @JavascriptInterface fun keepAwake(who: String, on: Boolean) = ui { this@MainActivity.keepAwake(who, on) }
        @JavascriptInterface fun keyboardOpen(): Boolean = this@MainActivity.keyboardOpen()
        @JavascriptInterface fun keyboard(show: Boolean) = ui { this@MainActivity.keyboard(show) }
        @JavascriptInterface fun moonlight(): Boolean = openMoonlight()

        @JavascriptInterface fun open() = ui { video.show(true) }
        @JavascriptInterface fun close() = ui { video.show(false) }
        @JavascriptInterface fun load(gen: Int, json: String) = ui { video.load(gen, JSONObject(json)) }
        @JavascriptInterface fun play() = ui { video.play() }
        @JavascriptInterface fun pause() = ui { video.pause() }
        @JavascriptInterface fun seek(ms: Double) = ui { video.seek(ms.toLong()) }
        @JavascriptInterface fun rate(r: Double) = ui { video.rate(r.toFloat()) }
        @JavascriptInterface fun fit(f: String) = ui { video.fit(f) }
        @JavascriptInterface fun stop() = ui { video.stop() }
        @JavascriptInterface fun subs(json: String) = ui { video.subs(JSONObject(json)) }
        @JavascriptInterface fun updates(): Boolean = BuildConfig.UPDATES.isNotEmpty()
        @JavascriptInterface fun updateCheck() = updater.check()
        @JavascriptInterface fun updateInstall() = updater.install()
        @JavascriptInterface fun mute(on: Boolean) = ui { video.mute(on) }
    }

    // ---- leaving and coming back ----
    private fun fullscreen() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
            View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    }
    override fun onWindowFocusChanged(has: Boolean) { super.onWindowFocusChanged(has); if (has) { fullscreen(); web.requestFocus() } }

    // Home pressed or another app opened: the page stops the film (its place is saved on the server) and pauses
    // the music; it gets a moment to tell the server before it is put to sleep
    private val sleep = Runnable { web.onPause() }
    override fun onStop() {
        super.onStop()
        js("window.__nbg&&__nbg()")
        main.postDelayed(sleep, 1500)
    }
    override fun onStart() {
        super.onStart()
        main.removeCallbacks(sleep)
        web.onResume()
    }
    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        video.release()
        updater.release()
        root.removeView(web)
        // (a moment to tell the server what onStop asked for)
        val old = web
        Handler(Looper.getMainLooper()).postDelayed({ old.destroy() }, 1500)
        super.onDestroy()
    }

    companion object {
        const val PAGE = "file:///android_asset/www/index.html"
        const val MOONLIGHT = "com.limelight"
    }
}
