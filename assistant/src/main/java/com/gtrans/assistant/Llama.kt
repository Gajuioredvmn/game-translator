package com.gtrans.assistant

/**
 * llama.cpp 引擎（跑 GGUF 模型，例如 Inkling 2 Mini）。只能在同一條背景執行緒使用。
 */
class Llama private constructor(private var handle: Long, private val style: String?) : AutoCloseable {
    /** 模型檔名（當掉時顯示用） */
    var name = ""

    fun interface TextCallback { fun onText(utf8: ByteArray) }

    /** 一則對話訊息（image = 這則前面附一張圖） */
    data class Msg(val role: String, val text: String, val image: Boolean = false)

    /** 有沒有載入看圖模組 */
    var canSee = false
        private set

    fun loadVision(path: String): Boolean {
        canSee = LlamaJni.nativeLoadVision(handle, path)
        return canSee
    }

    private val history = ArrayList<Msg>()

    private var stops: Array<String> = emptyArray()

    /** 用模型自帶格式組 prompt；模型格式不支援就用通用的 ChatML 格式 */
    private fun format(msgs: List<Msg>, think: Boolean = false): String {
        if (style == "inkling") {
            // Inkling 2：平常思考程度 0（直接回答，快）；難題 0.7（先想再答）
            stops = if (think) arrayOf("<|content_model_end_sampling|>", "<|message_user|>", "<|message_system|>")
            else arrayOf("<|end_message|>", "<|content_model_end_sampling|>", "<|message_user|>", "<|message_system|>")
            val sb = StringBuilder()
            var effort = false
            for (m in msgs) {
                if (!effort && m.role != "system") {
                    sb.append("<|message_system|><|content_text|>Thinking effort level: ").append(if (think) "0.7" else "0")
                        .append("<|end_message|>"); effort = true
                }
                val tok = when (m.role) { "user" -> "<|message_user|>"; "assistant" -> "<|message_model|>"; else -> "<|message_system|>" }
                // 圖片自己一個訊息區塊（看圖模組會自動加 <|content_image|>）
                if (m.image) sb.append(tok).append(LlamaJni.nativeMarker()).append("<|end_message|>")
                sb.append(tok).append("<|content_text|>").append(m.text).append("<|end_message|>")
                if (m.role == "assistant") sb.append("<|content_model_end_sampling|>")
            }
            sb.append(if (think) "<|message_model|>" else "<|message_model|><|content_text|>")
            return sb.toString()
        }
        stops = arrayOf("<|im_end|>", "<|endoftext|>", "<end_of_turn>", "<|eot_id|>")
        val t = LlamaJni.nativeTemplate(handle, msgs.map { it.role }.toTypedArray(),
            msgs.map { it.text.toByteArray(Charsets.UTF_8) }.toTypedArray())
        if (t != null) return String(t, Charsets.UTF_8)
        stops = arrayOf("<|im_end|>", "<|im_start|>")
        val sb = StringBuilder()
        for (m in msgs) sb.append("<|im_start|>").append(m.role).append('\n').append(m.text).append("<|im_end|>\n")
        sb.append("<|im_start|>assistant\n")
        return sb.toString()
    }

    private fun decode(b: ByteArray) = String(b, Charsets.UTF_8).trimEnd('�')
        .replace(Regex("<\\|[a-z_0-9]+\\|>"), "")

    private fun raw(b: ByteArray) = String(b, Charsets.UTF_8).trimEnd('\ufffd')

    /** 思考模式：只取正式回答（<|content_text|> 那段），思考過程不顯示 */
    private fun answerOf(r: String): String? {
        val i = r.lastIndexOf("<|content_text|>")
        if (i < 0) return null
        return r.substring(i + "<|content_text|>".length).substringBefore("<|end_message|>")
            .replace(Regex("<\\|[a-z_0-9]+\\|>"), "")
    }

    private fun run(msgs: List<Msg>, maxTokens: Int, temp: Float, think: Boolean = false, onPartial: (String) -> Unit): String? {
        val prompt = format(msgs, think).toByteArray(Charsets.UTF_8)
        val cb = TextCallback { b ->
            if (think) onPartial(answerOf(raw(b)) ?: "（認真想中…）") else onPartial(decode(b))
        }
        crumb("回答中（$name，最多 $maxTokens 字）")
        val out = LlamaJni.nativeGenerate(handle, prompt, maxTokens, temp, 1.12f, stops, cb)
        crumb("回答結束（$name）")
        if (out == null) return null
        return if (think) (answerOf(raw(out)) ?: decode(out)) else decode(out)
    }

    /** 一次回答最多寫幾個字（全力模式要留空間給思考） */
    @Volatile var maxChat = 1536

    /** 聊天：會記住前面的對話；太長就自動丟掉最舊的 */
    fun chat(system: String, user: String, think: Boolean = false, onPartial: (String) -> Unit): String {
        history.add(Msg("user", user))
        while (true) {
            val msgs = listOf(Msg("system", system)) + history
            val r = run(msgs, if (think) 2560 else maxChat, 0.7f, think, onPartial)
            if (r != null) {
                history.add(Msg("assistant", r))
                return r
            }
            // 對話太長：刪掉最舊的一來一回
            if (history.size <= 1) throw IllegalStateException("問題太長了，請縮短一點")
            history.removeAt(0)
            if (history.isNotEmpty() && history[0].role == "assistant") history.removeAt(0)
        }
    }

    /** 附一張圖問問題（rgb = w*h*3 像素）。圖片只在這一回合看得到 */
    fun chatImage(system: String, user: String, rgb: ByteArray, w: Int, h: Int, onPartial: (String) -> Unit): String {
        val msgs = listOf(Msg("system", system)) + history.takeLast(4) + Msg("user", user, image = true)
        val prompt = format(msgs, false).toByteArray(Charsets.UTF_8)
        val out = LlamaJni.nativeGenerateImage(handle, prompt, rgb, w, h, 768, 0.7f, stops, TextCallback { onPartial(decode(it)) })
            ?: throw IllegalStateException(LlamaJni.nativeLastError())
        val r = decode(out)
        history.add(Msg("user", "（傳了一張圖）$user"))
        history.add(Msg("assistant", r))
        return r
    }

    /** 長篇寫作（例如寫遊戲程式）：不影響聊天紀錄，可以看到寫的進度 */
    fun write(system: String, user: String, maxTokens: Int, temp: Float, onPartial: (String) -> Unit): String =
        write(system, user, maxTokens, temp, "", "", onPartial)

    /**
     * 長篇寫作，並且先替模型寫好回答的開頭（prefill）：
     * special 是模型專用的格式符號（例如 GPT-OSS 跳過思考直接回答），shown 是看得到的開頭（例如 ```html）。
     * 這樣模型不會先長篇思考，直接接著寫。回傳 = shown + 模型寫的
     */
    fun write(system: String, user: String, maxTokens: Int, temp: Float, special: String, shown: String, onPartial: (String) -> Unit): String {
        val prompt = (format(listOf(Msg("system", system), Msg("user", user)), false) + special + shown).toByteArray(Charsets.UTF_8)
        crumb("寫長文中（$name，最多 $maxTokens 字）")
        // 寫程式／設定檔不加「避免重複」的處罰（程式本來就會一直重複符號和變數名稱，罰了會寫壞）
        val out = LlamaJni.nativeGenerate(handle, prompt, maxTokens, temp, 1.0f, stops, TextCallback { onPartial(shown + decode(it)) })
        crumb("寫長文結束（$name）")
        if (out == null) throw IllegalStateException(LlamaJni.nativeLastError().takeIf { it.startsWith("引擎錯誤") } ?: "內容太長")
        return shown + decode(out)
    }

    /** 不影響聊天紀錄的一次問答 */
    fun once(system: String, user: String, maxTokens: Int = 256): String =
        run(listOf(Msg("system", system), Msg("user", user)), maxTokens, 0f, false) {} ?: throw IllegalStateException("內容太長")

    /** 存檔用：目前的對話（不含圖片） */
    fun exportHistory(): List<Pair<String, String>> = history.filter { !it.image }.map { it.role to it.text }

    /** 讀檔用：換成之前存的對話 */
    fun importHistory(list: List<Pair<String, String>>) {
        newChat()
        list.forEach { (r, t) -> history.add(Msg(r, t)) }
    }

    fun newChat() {
        history.clear()
        LlamaJni.nativeReset(handle)
    }

    fun cancel() { if (handle != 0L) LlamaJni.nativeCancel(handle) }

    override fun close() {
        if (handle != 0L) {
            crumb("釋放模型 $name")
            LlamaJni.nativeFree(handle); handle = 0
            crumb("模型已釋放 $name")
        }
    }

    companion object {
        /** 當掉時知道正在做什麼：最近幾件事寫進一個小檔案，下次開 App 顯示 */
        @Volatile var crumbFile: java.io.File? = null
            private set
        /** 上一次執行（可能是當掉的那次）最後在做的幾件事 */
        @Volatile var prevCrumbs = ""
            private set
        /** 開 App 時呼叫一次：先把上一次留下的紀錄讀起來，之後才開始寫新的 */
        fun initFiles(dir: java.io.File) {
            if (crumbFile != null) return
            synchronized(crumbs) {
                if (crumbFile != null) return
                val f = java.io.File(dir, "crumb.txt")
                prevCrumbs = runCatching { f.readText() }.getOrDefault("")
                logFile = java.io.File(dir, "llama_log.txt")
                crumbFile = f
            }
        }
        private val crumbs = ArrayDeque<String>()
        fun crumb(s: String) {
            runCatching {
                synchronized(crumbs) {
                    crumbs.addLast(s + " @" + java.text.SimpleDateFormat("HH:mm:ss").format(java.util.Date()))
                    while (crumbs.size > 8) crumbs.removeFirst()
                    crumbFile?.writeText(crumbs.joinToString("\n"))
                }
            }
        }

        /** 引擎自己的訊息（載入過程、錯誤、GGML 斷言）寫到這個檔案；上一次執行的留在 .prev */
        @Volatile var logFile: java.io.File? = null
        @Volatile private var logStarted = false
        /** 上一次執行留下的引擎訊息（當機報告用） */
        fun lastLog(): java.io.File? = logFile?.let { f -> if (logStarted) java.io.File(f.path + ".prev") else f }?.takeIf { it.exists() }
        private fun startLog() {
            if (logStarted) return
            val f = logFile ?: return
            synchronized(crumbs) {
                if (logStarted) return
                runCatching { if (f.exists()) { val prev = java.io.File(f.path + ".prev"); prev.delete(); f.renameTo(prev) } }
                runCatching { LlamaJni.nativeLogFile(f.absolutePath) }
                logStarted = true
            }
        }

        fun load(path: String, style: String? = null, maxCtx: Int = 8192): Llama {
            startLog()
            crumb("載入模型 " + java.io.File(path).name + "（記憶 $maxCtx）")
            // Snapdragon 8 Elite：6 顆效能核心給 AI 用
            val threads = (Runtime.getRuntime().availableProcessors() - 2).coerceIn(2, 6)
            // 記憶體（RAM）不夠建立對話時，改用比較短的對話記憶再試
            var err = ""
            for (ctxLen in intArrayOf(16384, 8192, 4096, 2048).filter { it <= maxCtx }) {
                val h = LlamaJni.nativeLoad(path, ctxLen, threads)
                if (h != 0L) { crumb("模型已載入 " + java.io.File(path).name); return Llama(h, style).also { it.name = java.io.File(path).name } }
                err = LlamaJni.nativeLastError()
                if (!err.contains("記憶體")) break
                System.gc()
            }
            throw IllegalStateException(if (err.contains("記憶體"))
                "手機的運作記憶體（RAM，不是儲存空間）不夠：同時開了太多模型。請關掉其他 App，或到設定關閉雙模型、刪掉用不到的冒險／畫圖模型後再試" else err)
        }
    }
}

/** JNI 介面（對應 llamajni.cpp） */
object LlamaJni {
    init { System.loadLibrary("llamajni") }
    external fun nativeLoad(path: String, nCtx: Int, nThreads: Int): Long
    external fun nativeLastError(): String
    external fun nativeTemplate(h: Long, roles: Array<String>, contents: Array<ByteArray>): ByteArray?
    external fun nativeGenerate(h: Long, prompt: ByteArray, maxTokens: Int, temp: Float, penalty: Float, stops: Array<String>, cb: Llama.TextCallback): ByteArray?
    external fun nativeLogFile(path: String)
    external fun nativeLoadVision(h: Long, path: String): Boolean
    external fun nativeMarker(): String
    external fun nativeGenerateImage(h: Long, prompt: ByteArray, rgb: ByteArray, w: Int, hgt: Int, maxTokens: Int, temp: Float, stops: Array<String>, cb: Llama.TextCallback): ByteArray?
    external fun nativeCancel(h: Long)
    external fun nativeReset(h: Long)
    external fun nativeFree(h: Long)
}
