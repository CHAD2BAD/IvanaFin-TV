package org.ivanafin.tv

import android.net.Uri
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener

/**
 * A quicker start for .mkv films with many subtitles. The file's seek table ("Cues", at its end) is read whole before
 * the film starts, and some programs also list every subtitle line in it: Interstellar has 304,612 entries (7 MB),
 * 11,517 of them for the picture, and the player took ~4 s to go through them. Here the table is read in one go and
 * handed on with the picture's entries only (what most films have in it anyway), the rest as empty space of the same
 * length, so every place in the file stays the same. Which track is the picture shows in the track list at the start of
 * the file, which the player always reads first; a file without one there, and anything else, passes through unchanged.
 */
@OptIn(UnstableApi::class)
class CuesSource private constructor(private val from: DataSource) : DataSource {
    class Factory(private val from: DataSource.Factory) : DataSource.Factory {
        override fun createDataSource(): DataSource = CuesSource(from.createDataSource())
    }

    private var first = ByteArray(0) // handed on before what follows in the file
    private var at = 0
    private var video = 0 // the picture's track number in this film (the player reads one film with one source); 0 = not known

    override fun addTransferListener(l: TransferListener) = from.addTransferListener(l)
    override fun getUri(): Uri? = from.uri
    override fun getResponseHeaders(): Map<String, List<String>> = from.responseHeaders
    override fun close() { first = ByteArray(0); at = 0; from.close() }

    override fun open(spec: DataSpec): Long {
        first = ByteArray(0); at = 0
        val length = from.open(spec)
        if (spec.position == 0L) {
            video = 0
            first = take(4)
            if (first.size == 4 && number(first, 0, 4) == EBML.toInt()) { first += take(START); video = picture(first) }
            return length
        }
        if (video == 0 || spec.length != C.LENGTH_UNSET.toLong()) return length
        val head = take(12)
        first = head
        if (head.size < 12 || number(head, 0, 4) != CUES.toInt()) return length
        val size = Ebml.size(head, 4)
        val start = 4 + Ebml.width(head, 4)
        if (size < SMALL || size > BIG || (length != C.LENGTH_UNSET.toLong() && start + size > length)) return length
        val t = System.currentTimeMillis()
        val table = head + take(start + size.toInt() - head.size)
        first = if (table.size == start + size.toInt()) less(table, start, video) ?: table else table
        Log.i("IvanaFin", "seek table: ${table.size} bytes, ${if (first === table) "as it is" else "only the picture's entries"}, ${System.currentTimeMillis() - t} ms")
        return length
    }

    private fun take(n: Int): ByteArray {
        val b = ByteArray(n)
        var have = 0
        while (have < n) {
            val k = from.read(b, have, n - have)
            if (k == C.RESULT_END_OF_INPUT) return b.copyOf(have)
            have += k
        }
        return b
    }

    override fun read(b: ByteArray, offset: Int, length: Int): Int {
        if (at >= first.size) return from.read(b, offset, length)
        val n = minOf(length, first.size - at)
        System.arraycopy(first, at, b, offset, n)
        at += n
        if (at == first.size) { first = ByteArray(0); at = 0 }
        return n
    }

    companion object {
        private const val CUES = 0x1C53BB6BL
        private const val EBML = 0x1A45DFA3L
        private const val SEGMENT = 0x18538067L
        private const val CLUSTER = 0x1F43B675L
        private const val TRACKS = 0x1654AE6BL
        private const val START = 65536
        private const val POINT = 0xBBL
        private const val PLACE = 0xB7L
        private const val TRACK = 0xF7L
        private const val SMALL = 100_000L
        private const val BIG = 64_000_000L

        /** The picture's track number, from the start of the file; 0 = the track list isn't there (whole). */
        fun picture(b: ByteArray): Int {
            try {
                var p = 0
                while (p < b.size) {
                    val id = Ebml.id(b, p)
                    val w = Ebml.idWidth(b, p)
                    val body = p + w + Ebml.width(b, p + w)
                    if (id == SEGMENT) { p = body; continue } // (everything else is inside it)
                    val end = body + Ebml.size(b, p + w)
                    if (id == CLUSTER || end > b.size || end <= p) return 0
                    if (id == TRACKS) return picture(b, body, end.toInt())
                    p = end.toInt()
                }
            } catch (e: IndexOutOfBoundsException) { /* not there */ }
            return 0
        }
        private fun picture(b: ByteArray, from: Int, to: Int): Int {
            var found = 0
            each(b, from, to) { id, s, e ->
                var number = 0
                var type = 0
                if (id == 0xAEL) each(b, s, e) { i, x, y -> if (i == 0xD7L) number = number(b, x, y) else if (i == 0x83L) type = number(b, x, y) }
                if (type == 1 && found == 0) found = number
            }
            return found
        }
        private inline fun each(b: ByteArray, from: Int, to: Int, f: (id: Long, start: Int, end: Int) -> Unit) {
            var p = from
            while (p < to) {
                val w = Ebml.idWidth(b, p)
                val body = p + w + Ebml.width(b, p + w)
                val end = body + Ebml.size(b, p + w)
                if (end > to || end <= p) throw IndexOutOfBoundsException()
                f(Ebml.id(b, p), body, end.toInt())
                p = end.toInt()
            }
        }
        private fun number(b: ByteArray, from: Int, to: Int): Int { var v = 0; for (i in from until to) v = v shl 8 or (b[i].toInt() and 255); return v }

        /** The table (its entries from `start` on) with one track's entries, the same length; null = leave it as it is. */
        fun less(table: ByteArray, start: Int, track: Int): ByteArray? {
            val out = ByteArray(table.size)
            var to = HEAD
            var p = start
            var kept = 0
            try {
                while (p < table.size) {
                    val w = Ebml.idWidth(table, p)
                    val body = p + w + Ebml.width(table, p + w)
                    val end = body + Ebml.size(table, p + w).toInt()
                    if (end > table.size || end <= p) return null
                    if (Ebml.id(table, p) == POINT && has(table, body, end, track)) {
                        // (room for this entry and for the header of the empty space after it)
                        if (to + (end - p) + VOID > out.size) return null
                        System.arraycopy(table, p, out, to, end - p)
                        to += end - p
                        kept++
                    }
                    p = end
                }
            } catch (e: IndexOutOfBoundsException) { return null }
            if (kept < 10) return null // (not the track number that was expected)
            put(out, 0, CUES, 4)
            size(out, 4, (to - HEAD).toLong())
            out[to] = 0xEC.toByte()
            size(out, to + 1, (out.size - to - VOID).toLong())
            return out
        }
        private fun has(b: ByteArray, from: Int, to: Int, track: Int): Boolean {
            each(b, from, to) { id, s, e ->
                if (id == PLACE && has(b, s, e, track)) return true
                if (id == TRACK) return number(b, s, e) == track
            }
            return false
        }
        private const val HEAD = 12 // id (4) + size (8)
        private const val VOID = 9 // id (1) + size (8)
        private fun put(b: ByteArray, at: Int, v: Long, n: Int) { for (i in 0 until n) b[at + i] = (v shr (8 * (n - 1 - i))).toByte() }
        private fun size(b: ByteArray, at: Int, v: Long) { put(b, at, v, 8); b[at] = 1 }
    }

    /** Matroska's numbers: the place of the first 1 bit says how many bytes there are. */
    private object Ebml {
        fun idWidth(b: ByteArray, p: Int) = Integer.numberOfLeadingZeros(b[p].toInt() and 255) - 23
        fun width(b: ByteArray, p: Int) = idWidth(b, p)
        fun id(b: ByteArray, p: Int): Long { var v = 0L; for (i in 0 until idWidth(b, p)) v = v shl 8 or (b[p + i].toLong() and 255); return v }
        fun size(b: ByteArray, p: Int): Long {
            val w = width(b, p)
            var v = (b[p].toLong() and 255) and ((1L shl (8 - w)) - 1)
            for (i in 1 until w) v = v shl 8 or (b[p + i].toLong() and 255)
            return v
        }
    }
}
