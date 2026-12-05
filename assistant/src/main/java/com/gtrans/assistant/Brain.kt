package com.gtrans.assistant

import android.content.Context
import android.util.Log
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import com.google.ai.edge.litertlm.SamplerConfig
import com.google.ai.edge.litertlm.SpeculativeDecodingConfig
import com.google.ai.edge.litertlm.SpeculativeDecodingMode
import com.google.ai.edge.litertlm.ThinkingConfig
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * 手機裡的 AI 大腦（LiteRT-LM 跑 Gemma 4）。只能在同一條背景執行緒使用。
 */
class Brain(private val ctx: Context, val model: AiModel) : AutoCloseable {

    private var engine: Engine? = null
    private var conv: Conversation? = null
    /** GGUF 模型用 llama.cpp */
    private var llama: Llama? = null
    /** llama.cpp 引擎的模型（給做遊戲等長篇寫作直接用） */
    fun llamaOrNull(): Llama? = llama
    /** llama.cpp 用：同一段對話固定同一份系統指令，前面算過的才能沿用（不然每句都要從頭重算） */
    private var sysCache: String? = null
    private fun sys(): String {
        val full = Prefs.full(ctx)
        // 全力模式：GPT-OSS 想深一點；Gemma 4 打開思考
        val head = when (model) {
            AiModel.GPTOSS -> if (full) "Reasoning: high\n" else "Reasoning: low\n"
            AiModel.GEMMA26 -> if (full) "<|think|>\n" else ""
            else -> ""
        }
        return head + (sysCache ?: systemPrompt(ctx).also { sysCache = it })
    }

    var backendName = ""
        private set
    /** 這次載入有沒有開啟看圖、聽聲音 */
    var canSee = false
        private set
    var canHear = false
        private set

    @Volatile private var cancelled = false
    /** 按過「停止」後，這段對話在引擎裡會卡在「已取消」，要換一段新的 */
    @Volatile private var needReset = false

    fun load() {
        val path = model.file(ctx).absolutePath
        if (model.gguf) {
            // 大模型載入前，先把冒險主持模型和 NPU 畫圖引擎關掉，騰出記憶體
            runCatching { Adventure.unloadWayfarer() }
            runCatching { NpuDream.stop() }
            val l = Llama.load(path, null)
            llama = l
            backendName = "CPU（llama.cpp）"
            // 先把系統指令算好，第一句話就不用等
            runCatching { l.once(sys(), "你好", 1) }
            // Inkling 的看圖模組有下載就一起載入
            canSee = false
            canHear = false
            return
        }
        val cache = ctx.cacheDir.path
        data class Try(val name: String, val see: Boolean, val hear: Boolean, val make: () -> EngineConfig)
        val fast = SpeculativeDecodingConfig(mode = SpeculativeDecodingMode.ADAPTIVE)
        val tries = listOf(
            // 多字預測（一次猜好幾個字）：模型支援的話快很多
            Try("GPU 加速", true, true) {
                EngineConfig(modelPath = path, backend = Backend.GPU(), visionBackend = Backend.GPU(),
                    audioBackend = Backend.CPU(), cacheDir = cache, speculativeDecodingConfig = fast)
            },
            Try("GPU", true, true) {
                EngineConfig(modelPath = path, backend = Backend.GPU(), visionBackend = Backend.GPU(),
                    audioBackend = Backend.CPU(), cacheDir = cache)
            },
            Try("GPU", false, true) {
                EngineConfig(modelPath = path, backend = Backend.GPU(), audioBackend = Backend.CPU(), cacheDir = cache)
            },
            Try("GPU", false, false) { EngineConfig(modelPath = path, backend = Backend.GPU(), cacheDir = cache) },
            Try("CPU", true, true) {
                EngineConfig(modelPath = path, backend = Backend.CPU(), visionBackend = Backend.CPU(),
                    audioBackend = Backend.CPU(), cacheDir = cache)
            },
            Try("CPU", false, false) { EngineConfig(modelPath = path, backend = Backend.CPU(), cacheDir = cache) },
        )
        var last: Throwable? = null
        for (t in tries) {
            var e: Engine? = null
            try {
                e = Engine(t.make())
                e.initialize()
                engine = e
                backendName = t.name
                canSee = t.see
                canHear = t.hear
                newConversation()
                return
            } catch (err: Throwable) {
                Log.w(TAG, "load failed on ${t.name} see=${t.see} hear=${t.hear}", err)
                last = err
                runCatching { e?.close() }
                engine = null
            }
        }
        throw last ?: IllegalStateException("模型無法載入")
    }

    /** 開新對話（記憶、個性改了也要重開，AI 才會用新的設定）。 */
    fun newConversation() {
        llama?.let { sysCache = null; it.newChat(); return }
        val e = engine ?: return
        runCatching { conv?.close() }
        conv = e.createConversation(
            ConversationConfig(
                systemInstruction = Contents.of(systemPrompt(ctx)),
                samplerConfig = SamplerConfig(topK = 40, topP = 0.95, temperature = 0.7),
                thinkingConfig = ThinkingConfig(enableThinking = false),
                // 載入時先把系統指令讀進去，第一句回答比較快
                prefillPrefaceOnInit = true,
            )
        )
    }

    fun cancel() {
        cancelled = true
        llama?.cancel()
        runCatching { conv?.cancelProcess() }
    }

    /** LFM 的英文比中文好：中文問題翻成英文 → 用英文回答 → 翻回繁體中文 */
    private fun lfmTranslated(l: Llama, text: String, onPartial: (String) -> Unit): String {
        onPartial("（翻譯問題中…）")
        val en = l.once("Translate the user's message into natural English. Output only the translation, nothing else.", text, 512).trim()
        if (cancelled) return ""
        val sysEn = "You are ${Prefs.name(ctx)}, a helpful, friendly personal assistant running offline on the user's phone. " +
            "Answer clearly and concisely. Current time: " + java.text.SimpleDateFormat("yyyy-MM-dd HH:mm EEEE", java.util.Locale.ENGLISH).format(java.util.Date()) + "."
        onPartial("（用英文思考中…）")
        val ansEn = stripThink(l.chat(sysEn, en, false) { p -> onPartial("（用英文思考中…）\n" + stripThink(p)) }).trim()
        if (cancelled) return ansEn
        onPartial("（翻成中文中…）")
        val zh = l.once("把使用者給的英文翻成自然流暢的台灣繁體中文，保留原本的格式（條列、編號）和意思，不要加任何說明。只輸出翻譯。", ansEn, 1536).trim()
        return tidy(zh).ifEmpty { ansEn }
    }

    /**
     * 送出一則訊息（可以附圖片、聲音），邊產生邊回呼 onPartial。
     * 回傳完整回答；被中止回傳目前為止的內容。
     */
    fun ask(text: String, image: ByteArray?, audio: ByteArray?, onPartial: (String) -> Unit): String {
        llama?.let { l ->
            if (image != null) {
                if (!l.canSee) throw IllegalStateException("要先在「模型管理」下載 Inkling 看圖模組")
                val (rgb, w, h) = toRgb(image)
                return tidy(l.chatImage(sys(), text, rgb, w, h) { onPartial(tidy(it)) }).trim()
            }
            if (audio != null) throw IllegalStateException("這個模型不能聽聲音")
            if (model == AiModel.LFM8B) return lfmTranslated(l, text, onPartial)
            val think = false
            l.maxChat = if (Prefs.full(ctx)) 4096 else 1536
            return tidy(l.chat(sys(), text, think) { onPartial(tidy(it)) }).trim()
        }
        if (needReset || conv == null) { needReset = false; newConversation() }
        val c = conv ?: throw IllegalStateException("模型還沒載入")
        val parts = ArrayList<Content>()
        if (image != null) {
            if (!canSee) throw IllegalStateException("這個模型在你的手機上目前不能看圖")
            parts.add(Content.ImageBytes(image))
        }
        if (audio != null) {
            if (!canHear) throw IllegalStateException("這個模型在你的手機上目前不能聽聲音")
            parts.add(Content.AudioBytes(audio))
        }
        parts.add(Content.Text(text))
        return try {
            run(c, parts, onPartial)
        } catch (t: Throwable) {
            if (cancelled) throw t
            // 對話卡住（已取消、對話太長、引擎內部錯誤 Status Code 13 等）：換一段新對話再試
            android.util.Log.w("Brain", "ask failed, retry with new conversation", t)
            newConversation()
            val c2 = conv ?: throw t
            try {
                run(c2, parts, onPartial)
            } catch (t2: Throwable) {
                if (cancelled) throw t2
                // 還是不行：可能記憶體不夠，先關掉 NPU 畫圖引擎和冒險模型再試最後一次
                runCatching { NpuDream.stop() }
                runCatching { Adventure.unloadWayfarer() }
                System.gc()
                newConversation()
                val c3 = conv ?: throw t2
                try { run(c3, parts, onPartial) } catch (t3: Throwable) {
                    throw IllegalStateException("模型出錯了（${t3.message?.take(80)}）。請按「新對話」再試；一直這樣的話，關掉其他 App 或重開離線助理", t3)
                }
            }
        }
    }

    /**
     * 獨立的一次問答（代為操控用），不影響聊天的上下文。
     */
    /** 一次性的長回答（不進聊天紀錄）：做遊戲時請模型設計內容用 */
    fun design(system: String, user: String): String {
        llama?.let { return stripThink(it.write(system, user, 1500, 0.5f) {}).trim() }
        return oneShot(system, user)
    }

    fun oneShot(system: String, user: String, image: ByteArray? = null): String {
        if (image != null && !canSee) throw IllegalStateException("這個模型在你的手機上目前不能看圖")
        llama?.let { return stripThink(it.once(system, user)).trim() }
        val e = engine ?: throw IllegalStateException("模型還沒載入")
        val cfg = ConversationConfig(
            systemInstruction = Contents.of(system),
            samplerConfig = SamplerConfig(topK = 1, topP = 1.0, temperature = 1.0),
            thinkingConfig = ThinkingConfig(enableThinking = false),
        )
        var reopenMain = false
        val c = runCatching { e.createConversation(cfg) }.getOrElse {
            // 有些版本同時只能有一段對話：先關掉聊天的，做完再開回來
            runCatching { conv?.close() }
            conv = null
            reopenMain = true
            e.createConversation(cfg)
        }
        try {
            val parts = if (image != null) listOf(Content.ImageBytes(image), Content.Text(user)) else listOf(Content.Text(user))
            return c.use { run(it, parts) {} }
        } finally {
            if (reopenMain) runCatching { newConversation() }
        }
    }

    private fun run(c: Conversation, parts: List<Content>, onPartial: (String) -> Unit): String {
        cancelled = false
        val acc = StringBuilder()
        var error: Throwable? = null
        val done = CountDownLatch(1)
        var lastPush = 0L
        c.sendMessageAsync(Contents.of(*parts.toTypedArray()), object : MessageCallback {
            override fun onMessage(message: Message) {
                val now = android.os.SystemClock.uptimeMillis()
                val snapshot = tidy(synchronized(acc) { acc.append(message.toString()); acc.toString() })
                if (now - lastPush > 80) {
                    lastPush = now
                    runCatching { onPartial(snapshot) }
                }
            }
            override fun onDone() = done.countDown()
            override fun onError(throwable: Throwable) {
                error = throwable
                done.countDown()
            }
        })
        val start = android.os.SystemClock.uptimeMillis()
        while (!done.await(50, TimeUnit.MILLISECONDS)) {
            if (cancelled || android.os.SystemClock.uptimeMillis() - start > 180_000) {
                runCatching { c.cancelProcess() }
                needReset = true
                done.await(3, TimeUnit.SECONDS)
                break
            }
        }
        val out = tidy(synchronized(acc) { acc.toString() })
        error?.let { if (out.isEmpty() && !cancelled) throw it }
        return out.trim()
    }

    override fun close() {
        runCatching { llama?.close() }
        llama = null
        runCatching { conv?.close() }
        conv = null
        runCatching { engine?.close() }
        engine = null
    }

    /** JPEG → RGB 像素（最大 1024） */
    private fun toRgb(jpg: ByteArray): Triple<ByteArray, Int, Int> {
        var bmp = android.graphics.BitmapFactory.decodeByteArray(jpg, 0, jpg.size) ?: throw IllegalStateException("看不懂這張圖")
        val scale = 1024f / maxOf(bmp.width, bmp.height)
        if (scale < 1f) bmp = android.graphics.Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt(), (bmp.height * scale).toInt(), true)
        val w = bmp.width; val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val out = ByteArray(w * h * 3)
        for (i in px.indices) {
            val c = px[i]
            out[i * 3] = (c shr 16 and 0xff).toByte(); out[i * 3 + 1] = (c shr 8 and 0xff).toByte(); out[i * 3 + 2] = (c and 0xff).toByte()
        }
        return Triple(out, w, h)
    }

    companion object {
        private const val TAG = "Brain"

        /** Qwen 這類模型會先寫 <think>…</think> 的思考過程，不要顯示 */
        fun stripThink(s: String): String {
            // GPT-OSS：特殊符號拿掉後會變成「analysis…assistantfinal…」，只留 final 後面的正式回答
            if (s.startsWith("analysis")) {
                val k = s.lastIndexOf("assistantfinal")
                return if (k >= 0) s.substring(k + "assistantfinal".length).trimStart() else ""
            }
            var t = s.replace(Regex("<think>[\\s\\S]*?</think>"), "")
            val open = t.indexOf("<think>")
            if (open >= 0) t = t.substring(0, open)
            // Gemma 4：思考區塊是 <|channel>thought … <channel|>，不顯示
            t = t.replace(Regex("<\\|channel>thought[\\s\\S]*?<channel\\|>"), "")
            val g = t.indexOf("<|channel>thought")
            if (g >= 0) t = t.substring(0, g)
            // 其他漏出來的特殊符號（<|xxx>、<xxx|>、<|xxx|>）
            t = t.replace(Regex("<\\|[A-Za-z_0-9]+\\|?>|<[A-Za-z_0-9]+\\|>"), "")
            return t.trimStart()
        }

        /** 聊天回答：再拿掉 Markdown 粗體／標題符號（畫面不支援，會顯示成 ** 和 #） */
        fun tidy(s: String): String = stripThink(s)
            .replace("**", "")
            .replace(Regex("(?m)^#{1,6}\\s+"), "")

        fun systemPrompt(ctx: Context): String {
            if (Adventure.active(ctx)) return Adventure.systemPrompt(ctx)
            val now = SimpleDateFormat("yyyy年M月d日 EEEE HH:mm", Locale.TAIWAN).format(Date())
            val sb = StringBuilder()
            sb.append("你是「${Prefs.name(ctx)}」，使用者手機裡的離線個人助理，完全在手機上執行、不連網。\n")
            sb.append("個性與說話方式：${Prefs.persona(ctx)}\n")
            sb.append("你會做遊戲：App 能用寫程式的模型做出手機上玩的 2D 小遊戲（打磚塊、貪吃蛇、射擊、平台跳躍、簡化版格鬥等）。" +
                "使用者想做遊戲時，不要說做不到，告訴他直接說「幫我做一個（遊戲名稱）」就會開始做，做好自動打開，之後可以說要改哪裡。\n")
            sb.append("一律用台灣繁體中文回答（使用者用其他語言時可以跟著用），簡潔、口語，手機螢幕小，除非使用者要求，否則不要長篇大論。\n")
            if (Prefs.web(ctx)) {
                sb.append("使用者允許你上網查詢。遇到需要最新消息或你不確定的事實（新聞、天氣、價格、近期事件）時，" +
                    "不要憑記憶回答，只寫一行 <動作>{\"做\":\"查詢\",\"關鍵字\":\"簡短關鍵字\"}</動作> 和一句「我幫你查一下」。" +
                    "收到查詢結果後，根據結果用自己的話回答，最後列出用到的來源網址；結果裡沒有的就說查不到，不要編。\n")
            } else {
                sb.append("你不能上網，遇到需要最新消息（新聞、天氣、股價）的問題要老實說你無法查詢，可以提醒使用者到設定打開「允許上網查詢」。\n")
            }
            sb.append("現在時間：$now\n")
            val mem = Memory.of(ctx).all()
            if (mem.isNotEmpty()) {
                sb.append("\n你記得關於使用者的事（自然地運用，不要每次都提起）：\n")
                mem.forEach { sb.append("- ").append(it).append('\n') }
            }
            // 太小的模型看不懂操作手機的規則，只會亂下指令，就只聊天
            if (Prefs.primary(ctx) !in listOf(AiModel.LFM25, AiModel.LFM8B)) sb.append('\n').append(Actions.GUIDE.trim()).append('\n')
            else sb.append("\n你只負責聊天回答問題，不要寫任何 <動作>。\n")
            val recent = ChatLog.load(ctx).takeLast(6)
            if (recent.isNotEmpty()) {
                sb.append("\n上次聊到的內容（參考用）：\n")
                for (m in recent) {
                    // App 顯示的動作結果（⏰📞🤖…開頭的行）不要給 AI，免得它學著自己寫
                    val t = m.text.lines().filterNot { Regex("^[^\\p{L}\\p{N}「（(\\s]").containsMatchIn(it.trim()) }.joinToString(" ")
                    if (t.isBlank()) continue
                    sb.append(if (m.fromUser) "使用者：" else "你：").append(t.take(150)).append('\n')
                }
            }
            return sb.toString()
        }
    }
}
