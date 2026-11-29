package com.gtrans.app

import android.content.Context
import android.util.Log
import com.github.houbb.opencc4j.util.ZhTwConverterUtil
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.SamplerConfig
import com.google.ai.edge.litertlm.SpeculativeDecodingConfig
import com.google.ai.edge.litertlm.SpeculativeDecodingMode
import com.google.ai.edge.litertlm.ThinkingConfig

/** 手機離線 AI 翻譯（LiteRT-LM + Gemma 4）。只能在同一條背景執行緒呼叫 load/translate/close。 */
class Translator(private val ctx: Context) {

    private var engine: Engine? = null
    var backendName: String = ""
        private set

    private val cacheLock = Any()
    private val cache = object : LinkedHashMap<String, String>(256, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean = size > 1000
    }
    private val recentKeys = ArrayDeque<String>()
    private val history = ArrayDeque<Pair<String, String>>()

    fun load(modelPath: String) {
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
        runCatching { engine?.close() }
        engine = null
    }

    /** 查快取（容許 OCR 小誤差）。任何執行緒都可以呼叫。 */
    fun cached(key: String): String? = synchronized(cacheLock) {
        cache[key]?.let { return it }
        for (k in recentKeys) {
            if (TextUtil.similar(k, key)) return cache[k]
        }
        null
    }

    fun translate(src: String, glossary: Map<String, String>): String {
        cached(src)?.let { return it }
        val zh = translateRaw(src, glossary)
        synchronized(cacheLock) {
            cache[src] = zh
            recentKeys.addFirst(src)
            while (recentKeys.size > 60) recentKeys.removeLast()
        }
        if (src.length >= 15) {
            history.addLast(src to zh)
            while (history.size > 4) history.removeFirst()
        }
        return zh
    }

    private fun translateRaw(src: String, glossary: Map<String, String>): String {
        val e = engine ?: throw IllegalStateException("模型還沒載入")
        val config = ConversationConfig(
            systemInstruction = Contents.of(systemPrompt(src, glossary)),
            samplerConfig = SamplerConfig(topK = 1, topP = 1.0, temperature = 1.0),
            maxOutputToken = 320,
            thinkingConfig = ThinkingConfig(enableThinking = false),
        )
        val raw = e.createConversation(config).use { conv ->
            conv.sendMessage(src).toString()
        }
        return clean(raw, src)
    }

    private fun systemPrompt(src: String, glossary: Map<String, String>): String {
        val sb = StringBuilder()
        sb.append(
            """
            You are a professional video game localizer translating an English RPG into Traditional Chinese for players in Taiwan (繁體中文，台灣用語).
            Translate the English text the user sends.
            Rules:
            1. Output ONLY the Chinese translation. No explanations, no notes, no quotation marks that are not in the original, no English.
            2. The text was read from the game screen by OCR. It may contain small recognition mistakes or broken line breaks; silently infer what the game actually says.
            3. Write natural, fluent spoken Chinese that fits the speaker's personality and the mood of the scene, like an official Taiwanese localization. Do not translate word by word.
            4. Use Taiwanese vocabulary (例如：資訊、影片、軟體、品質、網路), never Simplified Chinese characters.
            5. Keep numbers, button names (A, B, X, Y, L, R), and symbols unchanged.
            6. Translate menu and UI words briefly, the way a Chinese game menu would label them.
            7. Transliterate character and place names in the common Taiwanese style and keep them consistent.
            """.trimIndent()
        )
        val lower = src.lowercase()
        val hits = glossary.filterKeys { lower.contains(it.lowercase()) }
        if (hits.isNotEmpty()) {
            sb.append("\nAlways use these fixed translations:\n")
            for ((en, zh) in hits) sb.append("- ").append(en).append(" = ").append(zh).append('\n')
        }
        if (history.isNotEmpty()) {
            sb.append("\nRecent dialogue already translated (for context only, do not repeat it):\n")
            for ((en, zh) in history) sb.append(en).append(" → ").append(zh).append('\n')
        }
        return sb.toString()
    }

    private fun clean(raw: String, src: String): String {
        var s = raw.trim()
        for (prefix in listOf("翻譯：", "翻譯:", "譯文：", "譯文:", "中文：", "中文:")) {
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

    companion object {
        private const val TAG = "Translator"
    }
}
