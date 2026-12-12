package org.ivanafin.tv

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener

/**
 * Blu-ray transport streams (.m2ts): packets of 192 bytes, a 4-byte time in front of each ordinary 188-byte one.
 * ExoPlayer only knows the ordinary kind, so the 4 bytes are left out here. Ordinary files pass through unchanged:
 * which of the two it is shows at the start of the file, which the player always reads first.
 */
@OptIn(UnstableApi::class)
class M2tsSource private constructor(private val from: DataSource, private val file: Kind) : DataSource {
    /** One film's file (the player opens it several times). */
    private class Kind { @Volatile var bluRay = false }
    class Factory(private val from: DataSource.Factory) : DataSource.Factory {
        private val kind = Kind()
        override fun createDataSource(): DataSource = M2tsSource(from.createDataSource(), kind)
    }

    private val box = ByteArray(RAW * 64)
    private var at = 0 // the next byte in box to hand on
    private var end = 0
    private var on = false // taking the 4 bytes out
    private var done = false

    override fun addTransferListener(l: TransferListener) = from.addTransferListener(l)
    override fun getUri(): Uri? = from.uri
    override fun getResponseHeaders(): Map<String, List<String>> = from.responseHeaders
    override fun close() = from.close()

    override fun open(spec: DataSpec): Long {
        at = 0; end = 0; done = false
        val pos = spec.position
        if (pos > 0 && !file.bluRay) { on = false; return from.open(spec) }
        val skip = (pos % NET).toInt()
        val raw = from.open(spec.buildUpon().setPosition(pos / NET * RAW).setLength(C.LENGTH_UNSET.toLong()).build())
        fill(RAW * 4)
        if (pos == 0L) {
            file.bluRay = end >= RAW * 4 && (0 until 4).all { box[it * RAW + 4] == SYNC }
            if (!file.bluRay) { on = false; return raw }
        }
        on = true
        at = skip + 4
        val rest = if (raw == C.LENGTH_UNSET.toLong()) raw else raw / RAW * NET - skip
        return if (spec.length == C.LENGTH_UNSET.toLong()) rest else if (rest < 0) spec.length else minOf(rest, spec.length)
    }

    /** The next packets, whole ones (but for the end of the file). */
    private fun fill(least: Int = RAW) {
        at = 0; end = 0
        while (end < box.size && !done) {
            val n = from.read(box, end, box.size - end)
            if (n == C.RESULT_END_OF_INPUT) done = true else end += n
            if (end >= least && end % RAW == 0) break
        }
    }

    override fun read(to: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) return 0
        if (!on) {
            if (at < end) return hand(to, offset, minOf(length, end - at))
            return if (done) C.RESULT_END_OF_INPUT else from.read(to, offset, length)
        }
        if (at >= end) { if (done) return C.RESULT_END_OF_INPUT; fill(); at = 4 }
        if (at % RAW < 4) at += 4 - at % RAW
        if (at >= end) return C.RESULT_END_OF_INPUT
        return hand(to, offset, minOf(length, RAW - at % RAW, end - at))
    }
    private fun hand(to: ByteArray, offset: Int, n: Int): Int { System.arraycopy(box, at, to, offset, n); at += n; return n }

    private companion object {
        const val RAW = 192
        const val NET = 188
        const val SYNC = 0x47.toByte()
    }
}
