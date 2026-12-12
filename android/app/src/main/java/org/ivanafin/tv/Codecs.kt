package org.ivanafin.tv

import android.media.MediaCodecInfo.CodecProfileLevel
import android.media.MediaCodecList
import android.os.Build
import org.json.JSONObject

/** What this device's video chip can play, for the device profile the page sends to the server. */
object Codecs {
    private val MIMES = mapOf(
        "h264" to "video/avc", "hevc" to "video/hevc", "av1" to "video/av01", "vp9" to "video/x-vnd.on2.vp9", "vp8" to "video/x-vnd.on2.vp8",
        "mpeg2video" to "video/mpeg2", "mpeg4" to "video/mp4v-es", "vc1" to "video/wvc1", "dv" to "video/dolby-vision",
    )

    fun json(): JSONObject {
        val out = JSONObject()
        val all = try { MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos.filter { !it.isEncoder } } catch (e: Exception) { return out }
        for ((name, mime) in MIMES) {
            var w = 0; var h = 0; var ten = false; var hw = false
            for (c in all) {
                val type = c.supportedTypes.firstOrNull { it.equals(mime, true) } ?: continue
                val hard = if (Build.VERSION.SDK_INT >= 29) c.isHardwareAccelerated else !(c.name.startsWith("OMX.google.") || c.name.startsWith("c2.android."))
                // (Android's own software AV1 decoder is too slow for films)
                if (!hard && name == "av1") continue
                try {
                    val caps = c.getCapabilitiesForType(type)
                    val v = caps.videoCapabilities ?: continue
                    if (hw && !hard) continue
                    if (hard && !hw) { w = 0; h = 0; ten = false }
                    hw = hw || hard
                    w = maxOf(w, v.supportedWidths.upper); h = maxOf(h, v.supportedHeights.upper)
                    ten = ten || caps.profileLevels.any {
                        (name == "hevc" && (it.profile == CodecProfileLevel.HEVCProfileMain10 || it.profile == CodecProfileLevel.HEVCProfileMain10HDR10)) ||
                            (name == "h264" && it.profile == CodecProfileLevel.AVCProfileHigh10)
                    }
                } catch (e: Exception) { /* a decoder that can't describe itself */ }
            }
            if (w > 0) out.put(name, JSONObject().put("w", w).put("h", h).put("ten", ten).put("hw", hw))
        }
        return out
    }
}
