package com.gtrans.assistant

/**
 * 讀懂系統留下的當機紀錄（tombstone，protobuf 格式）：是哪個執行緒、當在哪個函式庫的哪個函式。
 * 自己解析，不靠外部函式庫；欄位編號照 Android 的 tombstone.proto。
 */
object CrashReport {
    class Frame(val fn: String, val off: Long, val file: String, val relPc: Long, val buildId: String) {
        val lib: String get() = file.substringAfterLast('/').ifEmpty { "?" }
        fun text(): String {
            val name = fn.substringBefore('(').take(72)
            return if (name.isNotEmpty()) "$lib $name+$off" else "$lib pc 0x" + java.lang.Long.toHexString(relPc)
        }
    }
    class Th(val id: Int, val name: String, val frames: List<Frame>)
    class Tomb(
        val signal: String, val code: String, val abort: String, val pid: Int, val tid: Int,
        val threads: List<Th>, val causes: List<String>, val fault: Long?, val logs: List<String>,
        val time: String, val uptime: Long, val libs: Map<String, String>,
    ) {
        val crashed: Th? get() = threads.firstOrNull { it.id == tid } ?: threads.firstOrNull()
    }

    private class Rd(val b: ByteArray, var p: Int, val end: Int) {
        fun varint(): Long {
            var r = 0L
            var sh = 0
            while (p < end) {
                val x = b[p++].toInt() and 0xff
                if (sh < 64) r = r or ((x and 0x7f).toLong() shl sh)
                if (x and 0x80 == 0) break
                sh += 7
            }
            return r
        }
        fun fixed(n: Int): Long {
            var v = 0L
            for (i in 0 until n) v = v or ((b[p + i].toLong() and 0xff) shl (8 * i))
            p += n
            return v
        }
    }

    /** 一個欄位：num = 編號；len < 0 表示是數值（value），否則資料在 b[start, start+len) */
    private class Fld(val num: Int, val value: Long, val start: Int, val len: Int)

    private fun fields(b: ByteArray, start: Int, len: Int): List<Fld> {
        val out = ArrayList<Fld>()
        val r = Rd(b, start, start + len)
        while (r.p < r.end) {
            val tag = r.varint()
            val num = (tag ushr 3).toInt()
            when ((tag and 7L).toInt()) {
                0 -> out.add(Fld(num, r.varint(), 0, -1))
                1 -> { if (r.p + 8 > r.end) return out; out.add(Fld(num, r.fixed(8), 0, -1)) }
                2 -> {
                    val n = r.varint()
                    if (n < 0 || r.p + n > r.end) return out
                    out.add(Fld(num, 0L, r.p, n.toInt()))
                    r.p += n.toInt()
                }
                5 -> { if (r.p + 4 > r.end) return out; out.add(Fld(num, r.fixed(4), 0, -1)) }
                else -> return out
            }
        }
        return out
    }

    private fun str(b: ByteArray, f: Fld) = if (f.len < 0) "" else String(b, f.start, f.len, Charsets.UTF_8)

    private fun frame(b: ByteArray, f: Fld): Frame {
        var fn = ""; var off = 0L; var file = ""; var rel = 0L; var bid = ""
        for (x in fields(b, f.start, f.len)) when (x.num) {
            1 -> rel = x.value
            4 -> fn = str(b, x)
            5 -> off = x.value
            6 -> file = str(b, x)
            8 -> bid = str(b, x)
        }
        return Frame(fn, off, file, rel, bid)
    }

    private fun thread(b: ByteArray, f: Fld): Th {
        var id = 0; var name = ""
        val frames = ArrayList<Frame>()
        for (x in fields(b, f.start, f.len)) when (x.num) {
            1 -> id = x.value.toInt()
            2 -> name = str(b, x)
            4 -> if (x.len >= 0 && frames.size < 64) frames.add(frame(b, x))
        }
        return Th(id, name, frames)
    }

    fun parse(raw: ByteArray): Tomb? = runCatching {
        var signal = ""; var code = ""; var abort = ""; var pid = 0; var tid = 0
        var fault: Long? = null
        val threads = ArrayList<Th>()
        val causes = ArrayList<String>()
        val logs = ArrayList<String>()
        var time = ""; var uptime = 0L
        val libs = LinkedHashMap<String, String>()
        for (f in fields(raw, 0, raw.size)) when (f.num) {
            4 -> time = str(raw, f)
            20 -> uptime = f.value
            // 載入的函式庫和它的版本指紋（之後對照原始碼行號用）
            17 -> if (f.len >= 0) {
                var name = ""; var bid = ""
                for (x in fields(raw, f.start, f.len)) when (x.num) { 7 -> name = str(raw, x); 8 -> bid = str(raw, x) }
                if (bid.isNotEmpty() && name.contains("/data/app/")) libs[name.substringAfterLast('/')] = bid
            }
            5 -> pid = f.value.toInt()
            6 -> tid = f.value.toInt()
            10 -> if (f.len >= 0) {
                var has = false; var addr = 0L
                for (x in fields(raw, f.start, f.len)) when (x.num) {
                    2 -> signal = str(raw, x)
                    4 -> code = str(raw, x)
                    8 -> has = x.value != 0L
                    9 -> addr = x.value
                }
                if (has) fault = addr
            }
            14 -> abort = str(raw, f)
            15 -> if (f.len >= 0) for (x in fields(raw, f.start, f.len)) if (x.num == 1) causes.add(str(raw, x))
            // map<uint32, Thread>：每一筆是 {1: tid, 2: Thread}
            16 -> if (f.len >= 0) for (x in fields(raw, f.start, f.len)) if (x.num == 2 && x.len >= 0) threads.add(thread(raw, x))
            // 當掉前的系統訊息（logcat 尾巴）
            18 -> if (f.len >= 0) for (x in fields(raw, f.start, f.len)) if (x.num == 2 && x.len >= 0) {
                var tag = ""; var msg = ""; var pri = 0L
                for (y in fields(raw, x.start, x.len)) when (y.num) { 4 -> pri = y.value; 5 -> tag = str(raw, y); 6 -> msg = str(raw, y) }
                if (msg.isNotBlank()) logs.add((if (pri >= 6) "E " else if (pri == 5L) "W " else "  ") + tag + ": " + msg.trim().take(300))
            }
        }
        if (signal.isEmpty() && threads.isEmpty()) null
        else Tomb(signal, code, abort, pid, tid, threads, causes, fault, logs, time, uptime, libs)
    }.getOrNull()

    private val SYSTEM = setOf("libc.so", "libc++.so", "libc++_shared.so", "libm.so", "libdl.so", "linker64", "libart.so", "libbase.so",
        "libutils.so", "libandroid_runtime.so", "libcutils.so", "liblog.so", "app_process64", "libnativehelper.so", "libbinder.so", "libartbase.so")

    /** 出事的函式庫：當掉的執行緒裡第一個不是系統基本函式庫的 */
    fun culprit(t: Tomb): String? {
        val fr = t.crashed?.frames ?: return null
        return (fr.firstOrNull { it.file.contains("/data/app/") && it.lib !in SYSTEM } ?: fr.firstOrNull { it.lib !in SYSTEM && it.file.isNotEmpty() })?.lib
    }

    /** 給聊天畫面看的短版 */
    fun short(t: Tomb): String = buildString {
        val th = t.crashed
        append("🔎 當掉的位置：").append(t.signal.ifEmpty { "?" })
        if (t.code.isNotEmpty()) append("（").append(t.code).append("）")
        culprit(t)?.let { append("，出事的函式庫：").append(it) }
        append('\n')
        if (t.abort.isNotBlank()) append("訊息：").append(t.abort.trim().take(220)).append('\n')
        t.causes.firstOrNull()?.let { append("原因：").append(it.take(160)).append('\n') }
        if (th != null) {
            append("執行緒：").append(th.name.ifEmpty { th.id.toString() }).append('\n')
            th.frames.take(12).forEachIndexed { i, f -> append('#').append(i).append(' ').append(f.text().take(96)).append('\n') }
        }
        val errs = t.logs.filter { it.startsWith("E ") || it.startsWith("W ") }.takeLast(3)
        if (errs.isNotEmpty()) { append("當掉前的訊息：\n"); errs.forEach { append(it.take(160)).append('\n') } }
    }.trimEnd()

    /** 存成檔案的完整版 */
    fun full(t: Tomb, extra: String): String = buildString {
        append("離線助理 當機紀錄\n").append(extra).append('\n')
        if (t.time.isNotEmpty()) append("time=").append(t.time).append("  process uptime=").append(t.uptime).append("s\n")
        append("signal=").append(t.signal).append(" code=").append(t.code).append(" pid=").append(t.pid).append(" tid=").append(t.tid)
        t.fault?.let { append(" fault=0x").append(java.lang.Long.toHexString(it)) }
        append('\n')
        if (t.abort.isNotBlank()) append("abort message: ").append(t.abort.trim()).append('\n')
        t.causes.forEach { append("cause: ").append(it).append('\n') }
        fun dump(th: Th, max: Int) {
            append("\n--- thread ").append(th.id).append(" \"").append(th.name).append("\"").append(if (th.id == t.tid) "  <== 當掉的執行緒" else "").append('\n')
            th.frames.take(max).forEachIndexed { i, f ->
                append('#').append(i.toString().padStart(2, '0')).append(" pc ").append(java.lang.Long.toHexString(f.relPc).padStart(8, '0')).append("  ")
                    .append(f.file.ifEmpty { "?" })
                if (f.fn.isNotEmpty()) append(" (").append(f.fn.take(160)).append('+').append(f.off).append(')')
                if (f.buildId.isNotEmpty()) append(" [").append(f.buildId.take(16)).append(']')
                append('\n')
            }
        }
        t.crashed?.let { dump(it, 64) }
        // 其他執行緒：只列跟 AI 引擎有關的（看當時還有誰在跑）
        val mine = Regex("llamajni|litert|LiteRt|onnxruntime|sherpa|mediapipe|webview|qnn|Qnn", RegexOption.IGNORE_CASE)
        t.threads.filter { it.id != t.crashed?.id && it.frames.any { f -> mine.containsMatchIn(f.file) } }.take(12).forEach { dump(it, 10) }
        append("\n其他執行緒：").append(t.threads.filter { it.id != t.crashed?.id }.joinToString(", ") { it.name.ifEmpty { it.id.toString() } }.take(1500)).append('\n')
        if (t.libs.isNotEmpty()) { append("\n--- 函式庫版本指紋 ---\n"); t.libs.forEach { (k, v) -> append(k).append(" = ").append(v).append('\n') } }
        if (t.logs.isNotEmpty()) { append("\n--- 當掉前的系統訊息 ---\n"); t.logs.takeLast(60).forEach { append(it).append('\n') } }
    }
}
