package org.ivanafin.tv

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Newer versions from the app's GitHub releases. A release is newer when its tag (v1.2.3) is, or - the same version
 * released again - when its notes say a higher build: <!-- android 3070 -->. Android itself only accepts an update
 * signed with the same key. Tells the page: __nu({ state, version, percent, message }).
 */
class Updater(private val act: Activity, private val js: (String) -> Unit) {
    private var version = ""
    private var url = ""
    private var busy = false

    private fun tell(state: String, percent: Int = 0, message: String = "") {
        val o = JSONObject().put("state", state).put("version", version).put("percent", percent).put("message", message)
        act.runOnUiThread { js("window.__nu&&__nu($o)") }
    }
    @Suppress("DEPRECATION")
    private fun code(p: PackageInfo): Long = if (Build.VERSION.SDK_INT >= 28) p.longVersionCode else p.versionCode.toLong()
    private fun installed() = act.packageManager.getPackageInfo(act.packageName, 0)
    private fun open(u: String) = (URL(u).openConnection() as HttpURLConnection).apply { connectTimeout = 15000; readTimeout = 30000 }
    private fun run(f: () -> Unit) {
        if (busy) return
        busy = true
        thread {
            try { f() } catch (e: Exception) { Log.e("IvanaFin", "update", e); tell("error", 0, e.message ?: "") } finally { busy = false }
        }
    }

    fun check() = run {
        val c = open(BuildConfig.UPDATES)
        val r = try { JSONObject(c.inputStream.bufferedReader().readText()) } finally { c.disconnect() }
        val tag = r.optString("tag_name").removePrefix("v")
        val build = Regex("<!-- android (\\d+) -->").find(r.optString("body"))?.groupValues?.get(1)?.toLong() ?: 0
        val files = r.getJSONArray("assets")
        url = (0 until files.length()).map { files.getJSONObject(it) }.firstOrNull { it.optString("name") == "IvanaFin.apk" }?.optString("browser_download_url") ?: ""
        val mine = installed()
        val d = compare(tag, mine.versionName ?: "0")
        val newer = url.isNotEmpty() && (d > 0 || (d == 0 && build > code(mine)))
        version = if (newer) tag else ""
        tell(if (newer) "new" else "none")
    }
    private fun compare(a: String, b: String): Int {
        val x = a.split('.', '-').map { it.toIntOrNull() ?: 0 }
        val y = b.split('.', '-').map { it.toIntOrNull() ?: 0 }
        for (i in 0 until 3) { val d = x.getOrElse(i) { 0 }.compareTo(y.getOrElse(i) { 0 }); if (d != 0) return d }
        return 0
    }

    fun install() = run {
        check(url.isNotEmpty()) { "nothing to install" }
        val f = File(act.cacheDir, "update.apk")
        val c = open(url)
        try {
            val all = c.contentLength.toLong()
            var n = 0L
            var shown = -1
            c.inputStream.use { from -> f.outputStream().use { to ->
                val b = ByteArray(65536)
                while (true) {
                    val k = from.read(b)
                    if (k < 0) break
                    to.write(b, 0, k)
                    n += k
                    val pc = if (all > 0) (n * 100 / all).toInt() else 0
                    if (pc != shown) { shown = pc; tell("loading", pc) }
                }
            } }
            check(all <= 0 || n == all) { "the download stopped halfway" }
        } finally { c.disconnect() }
        val p = act.packageManager.getPackageArchiveInfo(f.path, 0)
        check(p != null && p.packageName == act.packageName && code(p) > code(installed())) { "the downloaded file is not an update of this app" }
        val pi = act.packageManager.packageInstaller
        val id = pi.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(act.packageName) })
        pi.openSession(id).use { s ->
            s.openWrite("app", 0, f.length()).use { to -> f.inputStream().use { it.copyTo(to) }; s.fsync(to) }
            listen()
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            s.commit(PendingIntent.getBroadcast(act, id, Intent(DONE).setPackage(act.packageName), flags).intentSender)
        }
        f.delete()
        tell("asking")
    }

    // Android asks the user ("Do you want to update this app?"), then replaces the app and closes it
    private var answer: BroadcastReceiver? = null
    private fun listen() {
        if (answer != null) return
        answer = object : BroadcastReceiver() {
            @Suppress("DEPRECATION")
            override fun onReceive(c: Context, i: Intent) {
                when (val st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                    PackageInstaller.STATUS_PENDING_USER_ACTION -> i.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)?.let { act.startActivity(it) }
                    PackageInstaller.STATUS_SUCCESS -> Unit
                    PackageInstaller.STATUS_FAILURE_ABORTED -> tell("new")
                    else -> tell("error", 0, i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "code $st")
                }
            }
        }
        if (Build.VERSION.SDK_INT >= 33) act.registerReceiver(answer, IntentFilter(DONE), Context.RECEIVER_NOT_EXPORTED)
        else @Suppress("UnspecifiedRegisterReceiverFlag") act.registerReceiver(answer, IntentFilter(DONE))
    }
    fun release() { answer?.let { act.unregisterReceiver(it) }; answer = null }

    private companion object { const val DONE = "org.ivanafin.tv.UPDATE" }
}
