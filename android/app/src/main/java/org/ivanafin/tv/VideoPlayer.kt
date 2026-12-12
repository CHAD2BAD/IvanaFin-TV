package org.ivanafin.tv

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.text.Spanned
import android.text.TextUtils
import android.text.style.CharacterStyle
import android.text.style.StyleSpan
import android.text.style.UnderlineSpan
import android.util.Log
import android.view.Gravity
import android.view.SurfaceView
import android.view.View
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.common.text.CueGroup
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.DecoderReuseEvaluation
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.Renderer
import androidx.media3.exoplayer.audio.AudioRendererEventListener
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.MediaCodecAudioRenderer
import androidx.media3.exoplayer.audio.ForwardingAudioSink
import androidx.media3.exoplayer.mediacodec.MediaCodecInfo
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.exoplayer.text.TextOutput
import androidx.media3.exoplayer.text.TextRenderer
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.text.DefaultSubtitleParserFactory
import androidx.media3.extractor.text.SubtitleParser
import androidx.media3.session.MediaSession
import androidx.media3.ui.SubtitleView
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONArray
import org.json.JSONObject

/**
 * The film, drawn behind the page: ExoPlayer told what to do by the page (src/js/native.js) and telling it what
 * happens, as the events of an HTML <video>: __nv(load number, event, position ms, length ms, detail).
 */
@OptIn(UnstableApi::class)
class VideoPlayer(private val act: Activity, private val root: FrameLayout, private val js: (String) -> Unit) : Player.Listener {
    private val main = Handler(Looper.getMainLooper())
    private val surface = SurfaceView(act).apply { visibility = View.GONE }
    private val pictureSubs = SubtitleView(act).apply { visibility = View.GONE; setBackgroundColor(Color.TRANSPARENT) }
    private var exo: ExoPlayer? = null
    private var session: MediaSession? = null
    private var gen = 0
    private var muted = false
    private var ready = false // the film's length and tracks are known (HTML: loadedmetadata)
    private var seeking = false
    private var failures = 0
    private var noDolbyVision = false
    private var audio = -1
    private var audioId = ""
    private var audioCount = 0
    private var subs = -1
    private var subsId = ""
    private var subsCount = 0
    private var textSubs = false // written ones: drawn by the page; pictures are drawn here
    private var tracksDone = false
    private var fit = "contain"
    private var size = VideoSize.UNKNOWN

    // (a converted film's first piece can take the server ~10 s)
    private val http = DefaultHttpDataSource.Factory().setConnectTimeoutMs(15000).setReadTimeoutMs(60000).setAllowCrossProtocolRedirects(true)

    init {
        root.addView(surface, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
        root.addView(pictureSubs, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
        root.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, or, ob -> if (r - l != or - ol || b - t != ob - ot) main.post { place() } }
    }

    private fun player(): ExoPlayer = exo ?: run {
        val renderers = object : DefaultRenderersFactory(act) {
            override fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioOutputPlaybackParams: Boolean): AudioSink? {
                val sink = super.buildAudioSink(context, enableFloatOutput, enableAudioOutputPlaybackParams) ?: return null
                return object : ForwardingAudioSink(sink) {
                    private fun no(f: Format) = muted && f.sampleMimeType != MimeTypes.AUDIO_RAW
                    override fun supportsFormat(format: Format) = !no(format) && super.supportsFormat(format)
                    override fun getFormatSupport(format: Format) = if (no(format)) AudioSink.SINK_FORMAT_UNSUPPORTED else super.getFormatSupport(format)
                }
            }
            // (see PicturesLater)
            override fun buildTextRenderers(context: Context, output: TextOutput, looper: Looper, extensionRendererMode: Int, out: ArrayList<Renderer>) {
                super.buildTextRenderers(context, output, looper, extensionRendererMode, out)
                out.forEach { if (it is TextRenderer) it.experimentalSetLegacyDecodingEnabled(true) }
            }
            // Amazon's Dolby decoder takes 4096 bytes at a time unless told otherwise; 7.1 Atmos comes in pieces of
            // 6656 (Interstellar) and then never plays
            override fun buildAudioRenderers(
                context: Context, extensionRendererMode: Int, mediaCodecSelector: MediaCodecSelector, enableDecoderFallback: Boolean,
                audioSink: AudioSink, eventHandler: Handler, eventListener: AudioRendererEventListener, out: ArrayList<Renderer>,
            ) {
                super.buildAudioRenderers(context, extensionRendererMode, mediaCodecSelector, enableDecoderFallback, audioSink, eventHandler, eventListener, out)
                val i = out.indexOfFirst { it is MediaCodecAudioRenderer }
                if (i >= 0) out[i] = object : MediaCodecAudioRenderer(context, codecAdapterFactory, mediaCodecSelector, enableDecoderFallback, eventHandler, eventListener, audioSink) {
                    override fun getCodecMaxInputSize(codecInfo: MediaCodecInfo, format: Format, streamFormats: Array<Format>) =
                        maxOf(super.getCodecMaxInputSize(codecInfo, format, streamFormats), 64 * 1024)
                }
            }
        }
            // DTS, TrueHD and the like: passed on to a soundbar / receiver that takes them, else decoded here (FFmpeg)
            .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)
            .setEnableDecoderFallback(true)
            .setMediaCodecSelector { mime, secure, tunnel ->
                // (no Dolby Vision decoder: the picture's HDR10 / HDR10+ layer is played by the HEVC decoder. Said here,
                // because the player does that by itself for profile 8 but not for 7 - it left the picture out)
                MediaCodecSelector.DEFAULT.getDecoderInfos(if (noDolbyVision && mime == MimeTypes.VIDEO_DOLBY_VISION) MimeTypes.VIDEO_H265 else mime, secure, tunnel)
            }
        ExoPlayer.Builder(act, renderers)
            .setMediaSourceFactory(DefaultMediaSourceFactory(CuesSource.Factory(http)).setSubtitleParserFactory(PicturesLater))
            .setLoadControl(DefaultLoadControl.Builder().setTargetBufferBytes(96 * 1024 * 1024).setBufferDurationsMs(50000, 50000, 2000, 4000).build())
            .build().also {
                it.setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
                it.setHandleAudioBecomingNoisy(true)
                it.addListener(this)
                it.addAnalyticsListener(notes)
                it.setVideoSurfaceView(surface)
                if (muted) it.volume = 0f
                exo = it
            }
    }

    /**
     * Picture subtitles (Blu-ray, DVD) are made into pictures when they are shown. The player's own way is to do that for
     * every subtitle track of the film while it loads: with Interstellar's 76 tracks that kept a Fire TV stick's loading at
     * a quarter of what its Wi-Fi gives, too slow for the film. Written ones are little work and go the usual way.
     */
    private object PicturesLater : SubtitleParser.Factory {
        private val all = DefaultSubtitleParserFactory()
        override fun supportsFormat(f: Format) = f.sampleMimeType != MimeTypes.APPLICATION_PGS && f.sampleMimeType != MimeTypes.APPLICATION_VOBSUB && all.supportsFormat(f)
        override fun getCueReplacementBehavior(f: Format) = all.getCueReplacementBehavior(f)
        override fun create(f: Format): SubtitleParser = all.create(f)
    }

    // ---- from the page ----
    fun show(on: Boolean) {
        surface.visibility = if (on) View.VISIBLE else View.GONE
        pictureSubs.visibility = surface.visibility
        if (on) return
        stop()
        session?.release()
        session = null
    }

    fun load(g: Int, o: JSONObject) {
        val p = player()
        gen = 0 // (the old film's last events are not about this one)
        p.stop()
        ready = false
        seeking = false
        tracksDone = false
        failures = 0
        size = VideoSize.UNKNOWN
        noDolbyVision = o.optBoolean("noDv")
        audio = o.optInt("audio", -1)
        audioId = o.optString("audioId")
        audioCount = o.optInt("audios")
        wantSubs(o)
        p.trackSelectionParameters = p.trackSelectionParameters.buildUpon().clearOverrides().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true).build()
        val item = MediaItem.Builder().setUri(o.getString("url"))
        if (o.optBoolean("hls")) item.setMimeType(MimeTypes.APPLICATION_M3U8)
        p.setPlaybackSpeed(o.optDouble("rate", 1.0).toFloat())
        p.playWhenReady = false
        gen = g
        // (.ts may be a Blu-ray's .m2ts, which the player can't read by itself. Its length = the last time in the file,
        // looked for in the last 1.9 MB: in the usual 0.1 MB there may be none, and then skipping doesn't work)
        if (o.optBoolean("ts")) p.setMediaSource(ProgressiveMediaSource.Factory(M2tsSource.Factory(http), DefaultExtractorsFactory().setTsExtractorTimestampSearchBytes(1880000)).createMediaSource(item.build()), o.optLong("start"))
        else p.setMediaItem(item.build(), o.optLong("start"))
        p.prepare()
        if (session == null) session = MediaSession.Builder(act, p).setCallback(AllControllers).build()
    }

    private fun wantSubs(o: JSONObject) {
        subs = o.optInt("subs", -1)
        subsId = o.optString("subsId")
        subsCount = o.optInt("subsCount")
        textSubs = o.optBoolean("text")
        pictureSubs.setCues(emptyList())
    }
    /** Other subtitles, or none, while the film goes on. */
    fun subs(o: JSONObject) {
        if (textSubs) tell("cues", "[]") // (the line on screen goes at once)
        wantSubs(o)
        val p = exo ?: return
        if (!tracksDone) return // (chosen when the file's tracks are known)
        val b = p.trackSelectionParameters.buildUpon().clearOverridesOfType(C.TRACK_TYPE_TEXT)
        val ok = pick(b, p.currentTracks, C.TRACK_TYPE_TEXT, subs, subsId, subsCount)
        p.trackSelectionParameters = b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, !ok).build()
        if (subs >= 0 && !ok) tell("nosubs")
    }
    fun play() { exo?.play() }
    fun pause() { exo?.pause() }
    fun seek(ms: Long) { val p = exo ?: return; seeking = true; p.seekTo(ms) }
    fun rate(r: Float) { exo?.setPlaybackSpeed(r) }
    fun fit(f: String) { fit = f; place() }
    // (sound passed on to a soundbar / receiver as it is has no volume here: muted, it is decoded)
    fun mute(on: Boolean) {
        muted = on
        exo?.volume = if (on) 0f else 1f
    }
    fun stop() {
        gen = 0 // (nothing more to say about this film)
        main.removeCallbacks(clock)
        pictureSubs.setCues(emptyList())
        exo?.let { it.stop(); it.clearMediaItems() }
    }
    fun release() {
        stop()
        session?.release()
        session = null
        exo?.release()
        exo = null
    }

    // ---- to the page ----
    private fun tell(what: String, detail: String = "") {
        if (gen == 0) return
        val p = exo ?: return
        val d = p.duration
        js("window.__nv&&__nv($gen,'$what',${p.currentPosition},${if (d == C.TIME_UNSET) 0 else d},${JSONObject.quote(detail)})")
    }
    private val clock = object : Runnable {
        override fun run() { tell("time"); main.postDelayed(this, 250) }
    }

    override fun onPlaybackStateChanged(state: Int) {
        when (state) {
            Player.STATE_BUFFERING -> tell("waiting")
            Player.STATE_READY -> {
                if (!ready) { ready = true; tell("meta") }
                if (seeking) { seeking = false; tell("seeked") }
            }
            Player.STATE_ENDED -> tell("ended")
        }
    }
    override fun onIsPlayingChanged(on: Boolean) {
        main.removeCallbacks(clock)
        if (on) { tell("playing"); main.postDelayed(clock, 250) }
    }
    // paused / started, also by something other than the page (another app's sound, Alexa)
    override fun onPlayWhenReadyChanged(on: Boolean, reason: Int) = tell(if (on) "on" else "off")
    override fun onPlayerError(e: PlaybackException) {
        Log.e("IvanaFin", "playback: ${e.errorCodeName}", e)
        tell("error", e.errorCodeName + ": " + (e.cause?.message ?: e.message))
    }

    // the wanted sound track / picture subtitles, once the file's tracks are known: the n-th of its kind in the file,
    // or by the file's own track number when the player sees fewer of them than the server
    private fun pick(b: TrackSelectionParameters.Builder, t: Tracks, type: Int, n: Int, id: String, count: Int): Boolean {
        if (n < 0) return false
        // (in the file's order - the list itself is sorted by decoder)
        val groups = t.groups.filter { it.type == type }.sortedBy { it.mediaTrackGroup.id.toIntOrNull() ?: 0 }
        val g = (if (groups.size == count) groups.getOrNull(n) else groups.firstOrNull { it.getTrackFormat(0).id == id }) ?: return false
        if (type == C.TRACK_TYPE_TEXT && !g.isSupported) return false
        b.setOverrideForType(TrackSelectionOverride(g.mediaTrackGroup, 0))
        return true
    }
    override fun onTracksChanged(t: Tracks) {
        if (tracksDone || t.isEmpty || gen == 0) return
        tracksDone = true
        val p = exo ?: return
        val b = p.trackSelectionParameters.buildUpon()
        val a = pick(b, t, C.TRACK_TYPE_AUDIO, audio, audioId, audioCount)
        val s = pick(b, t, C.TRACK_TYPE_TEXT, subs, subsId, subsCount)
        if (s) b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
        if (a || s) p.trackSelectionParameters = b.build()
        Log.i("IvanaFin", "tracks: sound $audio of $audioCount, subtitles $subs of $subsCount; in the file " +
            t.groups.joinToString { it.mediaTrackGroup.id + ":" + it.getTrackFormat(0).sampleMimeType + ":" + it.getTrackFormat(0).language + (if (it.isSupported) "" else " (can't)") })
        if ((audio >= 0 && !a) || (subs >= 0 && !s)) tell("tracks", "sound $a, subtitles $s")
        if (subs >= 0 && !s) tell("nosubs")
    }
    override fun onCues(c: CueGroup) {
        if (textSubs) tell("cues", JSONArray(c.cues.mapNotNull { it.text }.filter { it.isNotBlank() }.map { html(it) }).toString())
        else pictureSubs.setCues(c.cues)
    }
    /** A subtitle's text with its italics, bold and underlining. */
    private fun html(t: CharSequence): String {
        if (t !is Spanned) return TextUtils.htmlEncode(t.toString())
        val out = StringBuilder()
        var i = 0
        while (i < t.length) {
            val end = t.nextSpanTransition(i, t.length, CharacterStyle::class.java)
            var s = TextUtils.htmlEncode(t.subSequence(i, end).toString())
            for (x in t.getSpans(i, end, CharacterStyle::class.java)) {
                if (x is UnderlineSpan) s = "<u>$s</u>"
                if (x is StyleSpan) {
                    if (x.style and Typeface.ITALIC != 0) s = "<i>$s</i>"
                    if (x.style and Typeface.BOLD != 0) s = "<b>$s</b>"
                }
            }
            out.append(s)
            i = end
        }
        return out.toString()
    }

    override fun onVideoSizeChanged(s: VideoSize) { size = s; place() }
    private fun place() {
        val rw = root.width
        val rh = root.height
        var w = rw
        var h = rh
        if (size.width > 0 && size.height > 0 && rw > 0 && rh > 0 && fit != "fill") {
            val r = size.width * size.pixelWidthHeightRatio / size.height
            val wide = r > rw.toFloat() / rh
            if (wide == (fit == "contain")) h = Math.round(rw / r) else w = Math.round(rh * r)
        }
        for (v in listOf<View>(surface, pictureSubs)) {
            val lp = v.layoutParams
            if (lp.width != w || lp.height != h) v.layoutParams = FrameLayout.LayoutParams(w, h, Gravity.CENTER)
        }
    }

    /** What plays the film, for the log (adb logcat -s IvanaFin). */
    private val notes = object : AnalyticsListener {
        private fun note(s: String) { Log.i("IvanaFin", s) }
        override fun onVideoInputFormatChanged(e: AnalyticsListener.EventTime, f: Format, r: DecoderReuseEvaluation?) = note("picture " + Format.toLogString(f))
        override fun onAudioInputFormatChanged(e: AnalyticsListener.EventTime, f: Format, r: DecoderReuseEvaluation?) = note("sound " + Format.toLogString(f))
        override fun onVideoDecoderInitialized(e: AnalyticsListener.EventTime, name: String, at: Long, took: Long) = note("picture decoder $name")
        override fun onAudioDecoderInitialized(e: AnalyticsListener.EventTime, name: String, at: Long, took: Long) = note("sound decoder $name")
        override fun onAudioTrackInitialized(e: AnalyticsListener.EventTime, c: AudioSink.AudioTrackConfig) = note("sound out: encoding ${c.encoding}, ${c.sampleRate} Hz, channels ${Integer.bitCount(c.channelConfig)}")
        override fun onDroppedVideoFrames(e: AnalyticsListener.EventTime, n: Int, ms: Long) = note("dropped $n frames in $ms ms")
        // a decoder that refuses every piece: the player itself would try for ever, with nothing to see or hear
        override fun onAudioCodecError(e: AnalyticsListener.EventTime, x: Exception) = failed(x)
        override fun onVideoCodecError(e: AnalyticsListener.EventTime, x: Exception) = failed(x)
        private fun failed(x: Exception) {
            if (++failures != 40) return
            Log.e("IvanaFin", "decoder keeps failing", x)
            tell("error", "decoder: " + x.message)
            stop()
        }
        override fun onPlaybackStateChanged(e: AnalyticsListener.EventTime, state: Int) {
            val p = exo ?: return
            note("state " + arrayOf("?", "idle", "buffering", "ready", "ended")[state] + " at ${p.currentPosition}, ${p.totalBufferedDuration} ms ahead, loading ${p.isLoading}")
        }
        override fun onAudioUnderrun(e: AnalyticsListener.EventTime, size: Int, sizeMs: Long, gap: Long) = note("sound ran dry")
    }

    // Alexa and other remotes may pause / play / skip
    private object AllControllers : MediaSession.Callback {
        override fun onConnectAsync(s: MediaSession, c: MediaSession.ControllerInfo): ListenableFuture<MediaSession.ConnectionResult> =
            Futures.immediateFuture(
                MediaSession.ConnectionResult.AcceptedResultBuilder(s, c)
                    .setAvailablePlayerCommands(MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS).build(),
            )
    }
}
