package com.gtrans.app

import android.content.Context
import android.util.Log
import com.github.houbb.opencc4j.util.ZhTwConverterUtil
import com.google.ai.edge.litertlm.Backend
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
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** 手機離線 AI 翻譯（LiteRT-LM + Gemma 4）。只能在同一條背景執行緒呼叫 load/translate/close。 */
class Translator(private val ctx: Context) {

    private var engine: Engine? = null
    /** 已經讀完翻譯規則的對話；每句翻譯都從它複製一份，不用每句重讀規則 */
    private var base: Conversation? = null
    var backendName: String = ""
        private set

    // 翻譯記憶：存在手機裡，關掉服務、重開機都還在
    private val cacheLock = Any()
    private val cache = LinkedHashMap<String, String>(1024)
    private val looseCache = HashMap<String, String>(1024)
    private val recentKeys = ArrayDeque<String>()
    private val memoryFile = File(ctx.filesDir, "translation_memory.tsv")
    private var loadedEpoch = -1

    private val history = ArrayDeque<Pair<String, String>>()

    /** 讀入翻譯記憶（不需要模型，服務一開就能用）。 */
    fun loadMemory() = synchronized(cacheLock) {
        cache.clear(); looseCache.clear(); recentKeys.clear()
        loadedEpoch = Prefs.memoryEpoch(ctx)
        if (!memoryFile.exists()) return@synchronized
        try {
            val lines = memoryFile.readLines()
            for (line in lines) {
                val tab = line.indexOf('\t')
                if (tab <= 0) continue
                val k = unescape(line.substring(0, tab))
                val v = unescape(line.substring(tab + 1))
                cache[k] = v
                putLoose(k, v)
            }
            // 太大就只留最近的 20000 句
            if (cache.size > MAX_MEMORY) {
                val keep = cache.entries.toList().takeLast(MAX_MEMORY)
                cache.clear(); looseCache.clear()
                for ((k, v) in keep) { cache[k] = v; putLoose(k, v) }
                memoryFile.writeText(keep.joinToString("") { escape(it.key) + "\t" + escape(it.value) + "\n" })
            }
        } catch (t: Throwable) {
            Log.w(TAG, "loadMemory", t)
        }
    }

    private fun remember(src: String, zh: String) = synchronized(cacheLock) {
        cache[src] = zh
        putLoose(src, zh)
        recentKeys.addFirst(src)
        while (recentKeys.size > 80) recentKeys.removeLast()
        try {
            memoryFile.appendText(escape(src) + "\t" + escape(zh) + "\n")
        } catch (t: Throwable) {
            Log.w(TAG, "remember", t)
        }
    }

    private fun checkEpoch() {
        // App 裡按了「清除翻譯記憶」
        if (Prefs.memoryEpoch(ctx) != loadedEpoch) {
            cache.clear(); looseCache.clear(); recentKeys.clear()
            loadedEpoch = Prefs.memoryEpoch(ctx)
        }
    }

    private var opus: OpusEngine? = null
    private var geniex: GeniexEngine? = null

    fun load(model: ModelChoice) {
        if (model.isGeniex) {
            geniex = GeniexEngine(ctx, model)
            backendName = "高通 NPU"
            runCatching { geniexTranslate("Hello.", emptyMap()) { true } }
            return
        }
        if (model.isMt) {
            opus = OpusEngine(ModelChoice.modelDir(ctx))
            backendName = "CPU"
            runCatching { opus?.translate("Hello.") }
            return
        }
        val modelPath = model.file(ctx).absolutePath
        val cacheDir = ctx.cacheDir.path
        val attempts: List<Pair<String, () -> EngineConfig>> = listOf(
            "GPU 加速" to {
                EngineConfig(
                    modelPath = modelPath,
                    backend = Backend.GPU(),
                    cacheDir = cacheDir,
                    speculativeDecodingConfig = SpeculativeDecodingConfig(mode = SpeculativeDecodingMode.ADAPTIVE),
                )
            },
            "GPU" to { EngineConfig(modelPath = modelPath, backend = Backend.GPU(), cacheDir = cacheDir) },
            "CPU" to { EngineConfig(modelPath = modelPath, backend = Backend.CPU(), cacheDir = cacheDir) },
        )
        var lastError: Throwable? = null
        for ((name, make) in attempts) {
            var e: Engine? = null
            try {
                e = Engine(make())
                e.initialize()
                engine = e
                backendName = name
                base = runCatching { e.createConversation(baseConfig(prefill = true)) }
                    .onFailure { Log.w(TAG, "prefill base failed", it) }
                    .getOrNull()
                // 先暖機一次，第一句真正的翻譯才不會特別慢
                runCatching { translateRaw("Hello.", emptyMap()) }
                return
            } catch (t: Throwable) {
                Log.w(TAG, "engine init failed on $name", t)
                lastError = t
                runCatching { e?.close() }
                engine = null
            }
        }
        throw lastError ?: IllegalStateException("模型無法載入")
    }

    fun close() {
        runCatching { geniex?.close() }
        geniex = null
        runCatching { opus?.close() }
        opus = null
        runCatching { base?.close() }
        base = null
        runCatching { engine?.close() }
        engine = null
    }

    /** 查翻譯記憶（容許 OCR 小誤差）。任何執行緒都可以呼叫。 */
    fun cached(key: String): String? = synchronized(cacheLock) {
        checkEpoch()
        cache[key]?.let { return it }
        loose(key).takeIf { it.length >= 4 }?.let { lk -> looseCache[lk]?.let { return it } }
        for (k in recentKeys) {
            if (TextUtil.similar(k, key)) return cache[k]
        }
        null
    }

    /**
     * 翻譯並記住。onPartial 會在 AI 邊產生時收到目前為止的中文（像打字機一樣）。
     */
    /** isWanted 回傳 false（英文已經換掉）就中途停止，回傳 null，不記住。 */
    fun translate(
        src: String,
        glossary: Map<String, String>,
        isWanted: () -> Boolean = { true },
        onPartial: ((String) -> Unit)? = null,
    ): String? {
        cached(src)?.let { return it }
        val zh = translateRaw(src, glossary, onPartial, isWanted) ?: return null
        remember(src, zh)
        if (src.length >= 15) {
            history.addLast(src to zh)
            while (history.size > 4) history.removeFirst()
        }
        return zh
    }

    private fun translateRaw(
        src: String,
        glossary: Map<String, String>,
        onPartial: ((String) -> Unit)? = null,
        isWanted: () -> Boolean = { true },
    ): String? {
        if (geniex != null) {
            val out = geniexTranslate(src, glossary, isWanted) ?: return null
            return clean(out, src)
        }
        opus?.let { o ->
            // 傳統翻譯模型：整句一次翻好（很快），固定譯名在翻完後套用
            val out = o.translate(src, isWanted) ?: return null
            return applyGlossaryAfter(clean(out, src), src, glossary)
        }
        val e = engine ?: throw IllegalStateException("模型還沒載入")
        val userText = userMessage(src, glossary)
        val acc = StringBuilder()
        var error: Throwable? = null
        val done = CountDownLatch(1)
        var lastPush = 0L
        val conv = base?.let { b -> runCatching { b.clone() }.getOrNull() }
            ?: e.createConversation(baseConfig(prefill = false))
        conv.use { conv ->
            conv.sendMessageAsync(userText, object : MessageCallback {
                override fun onMessage(message: Message) {
                    synchronized(acc) { acc.append(message.toString()) }
                    val now = android.os.SystemClock.uptimeMillis()
                    if (onPartial != null && now - lastPush > 60) {
                        lastPush = now
                        val partial = synchronized(acc) { acc.toString() }
                        runCatching { onPartial(cleanPartial(partial)) }
                    }
                }

                override fun onDone() = done.countDown()

                override fun onError(throwable: Throwable) {
                    error = throwable
                    done.countDown()
                }
            }, maxOutputToken = 320, thinkingConfig = ThinkingConfig(enableThinking = false))
            val start = android.os.SystemClock.uptimeMillis()
            var cancelled = false
            while (!done.await(40, TimeUnit.MILLISECONDS)) {
                val timeout = android.os.SystemClock.uptimeMillis() - start > 40_000
                if (timeout || !isWanted()) {
                    cancelled = true
                    runCatching { conv.cancelProcess() }
                    done.await(3, TimeUnit.SECONDS)
                    break
                }
            }
            if (cancelled) return null
        }
        error?.let { if (acc.isEmpty()) throw it }
        return clean(synchronized(acc) { acc.toString() }, src)
    }

    private fun geniexTranslate(src: String, glossary: Map<String, String>, isWanted: () -> Boolean): String? {
        val g = geniex ?: return null
        if (!g.model.isHyMt) return g.generate(SYSTEM_PROMPT, userMessage(src, glossary), isWanted)
        // 騰訊 Hy-MT：沒有系統指令，用它官方的翻譯格式；固定譯名用它的「參考翻譯」格式
        val sb = StringBuilder()
        val lower = src.lowercase()
        val hits = glossary.filterKeys { lower.contains(it.lowercase()) }
        if (hits.isNotEmpty()) {
            sb.append("参考下面的翻译：\n")
            for ((en, zh) in hits) sb.append(en).append(" 翻译成 ").append(zh).append('\n')
            sb.append('\n')
        }
        sb.append("将以下文本翻译为繁体中文，注意只需要输出翻译后的结果，不要额外解释：\n\n").append(src)
        return g.generate(null, sb.toString(), isWanted)
    }

    /** OpusMT 不能接受指令，只能把譯文裡殘留的英文名字換成固定譯名。 */
    private fun applyGlossaryAfter(zh: String, src: String, glossary: Map<String, String>): String {
        var out = zh
        for ((en, z) in glossary) {
            if (src.contains(en, ignoreCase = true)) out = out.replace(en, z, ignoreCase = true)
        }
        return out
    }

    private fun cleanPartial(s: String): String {
        var t = s.trimStart()
        for (prefix in PREFIXES) if (t.startsWith(prefix)) t = t.removePrefix(prefix).trimStart()
        if (t.startsWith("「") || t.startsWith("\"") || t.startsWith("“")) t = t.substring(1)
        return toTaiwan(t)
    }

    private fun baseConfig(prefill: Boolean) = ConversationConfig(
        systemInstruction = Contents.of(SYSTEM_PROMPT),
        samplerConfig = SamplerConfig(topK = 1, topP = 1.0, temperature = 1.0),
        maxOutputToken = 320,
        thinkingConfig = ThinkingConfig(enableThinking = false),
        prefillPrefaceOnInit = prefill,
    )

    /** 每句會變的部分（固定譯名、前文）放在這裡，規則本身已經預先讀好。 */
    private fun userMessage(src: String, glossary: Map<String, String>): String {
        val sb = StringBuilder()
        val lower = src.lowercase()
        val hits = glossary.filterKeys { lower.contains(it.lowercase()) }
        if (hits.isNotEmpty()) {
            sb.append("Fixed translations:\n")
            for ((en, zh) in hits) sb.append(en).append(" = ").append(zh).append('\n')
        }
        if (history.isNotEmpty()) {
            sb.append("Previous lines (context only):\n")
            for ((en, zh) in history) sb.append(en).append(" → ").append(zh).append('\n')
        }
        sb.append("Translate:\n").append(src)
        return sb.toString()
    }

    private fun clean(raw: String, src: String): String {
        var s = raw.trim()
        for (prefix in PREFIXES) {
            if (s.startsWith(prefix)) s = s.removePrefix(prefix).trim()
        }
        s = s.lines().filterNot { val t = it.trim(); t.startsWith("註") || t.startsWith("注：") || t.startsWith("Note") }
            .joinToString("\n").trim()
        val srcQuoted = src.startsWith("\"") || src.startsWith("“")
        if (!srcQuoted && s.length >= 2 &&
            ((s.first() == '「' && s.last() == '」') || (s.first() == '"' && s.last() == '"') || (s.first() == '“' && s.last() == '”'))
        ) {
            s = s.substring(1, s.length - 1).trim()
        }
        s = toTaiwan(s)
        return if (s.isEmpty()) src else s
    }

    private fun toTaiwan(s: String): String = try {
        if (ZhTwConverterUtil.containsSimple(s)) ZhTwConverterUtil.toTraditional(s) else s
    } catch (t: Throwable) {
        s
    }

    private fun escape(s: String) = s.replace("\\", "\\\\").replace("\t", "\\t").replace("\n", "\\n")

    private fun unescape(s: String): String {
        val sb = StringBuilder(s.length)
        var i = 0
        while (i < s.length) {
            val c = s[i]
            if (c == '\\' && i + 1 < s.length) {
                when (s[i + 1]) {
                    't' -> sb.append('\t')
                    'n' -> sb.append('\n')
                    else -> sb.append(s[i + 1])
                }
                i += 2
            } else {
                sb.append(c); i++
            }
        }
        return sb.toString()
    }

    private fun putLoose(k: String, v: String) {
        val lk = loose(k)
        if (lk.length >= 4) looseCache[lk] = v
    }

    /** 寬鬆比對用：只留英文字母和數字（OCR 常把標點、空白認錯）。 */
    private fun loose(s: String) = s.lowercase().filter { it in 'a'..'z' || it in '0'..'9' }

    companion object {
        private const val TAG = "Translator"
        private val SYSTEM_PROMPT = """
            You are a professional video game localizer translating an English RPG into Traditional Chinese for players in Taiwan (繁體中文，台灣用語).
            The user message may list fixed translations and previous lines for context; translate ONLY the text after "Translate:".
            Rules:
            1. Output ONLY the Chinese translation. No explanations, no notes, no quotation marks that are not in the original, no English.
            2. The text was read from the game screen by OCR. It may contain small recognition mistakes or broken line breaks; silently infer what the game actually says.
            3. Write natural, fluent spoken Chinese that fits the speaker's personality and the mood of the scene, like an official Taiwanese localization. Do not translate word by word.
            4. Use Taiwanese vocabulary, never Simplified Chinese characters.
            5. Keep numbers, button names (A, B, X, Y, L, R), and symbols unchanged.
            6. Translate menu and UI words briefly, the way a Chinese game menu would label them.
            7. Always use the fixed translations when given. Transliterate other names in the common Taiwanese style.
        """.trimIndent()
        private const val MAX_MEMORY = 20000
        private val PREFIXES = listOf("翻譯：", "翻譯:", "譯文：", "譯文:", "中文：", "中文:")
    }
}
