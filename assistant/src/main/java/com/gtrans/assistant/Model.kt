package com.gtrans.assistant

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import java.io.File

/** 助理用的 AI 模型（只放一個，Gemma 4 12B；手機載不動才改用 E4B）。 */
enum class AiModel(
    val id: String,
    val label: String,
    val fileName: String,
    val url: String,
    val minBytes: Long,
    val sizeText: String,
    /** true = AI 大腦（聊天用）；false = 輔助模型（聲紋） */
    val isLlm: Boolean = true,
    /** true = GGUF 格式，用 llama.cpp 引擎跑 */
    val gguf: Boolean = false,
    /** 手機加速版（Q4_0）候選：(檔名, 網址)，依序試，找不到就用原本的檔 */
    val fast: List<Pair<String, String>> = emptyList(),
    val fastMinBytes: Long = 0L,
) {
    G12B(
        id = "g12b",
        label = "Gemma 4 12B（最聰明，會看圖、聽聲音）",
        fileName = "gemma-4-12B-it.litertlm",
        url = "https://huggingface.co/litert-community/gemma-4-12B-it-litert-lm/resolve/main/gemma-4-12B-it.litertlm",
        minBytes = 5_000_000_000L,
        sizeText = "約 6.9 GB",
    ),
    E4B(
        id = "e4b",
        label = "Gemma 4 E4B（備用：較快較穩，會看圖、聽聲音）",
        fileName = "gemma-4-E4B-it.litertlm",
        url = "https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm/resolve/main/gemma-4-E4B-it.litertlm",
        minBytes = 2_000_000_000L,
        sizeText = "約 3.7 GB",
    ),
    E2B(
        id = "e2b",
        label = "Gemma 4 E2B（Google，更快，會看圖、聽聲音）",
        fileName = "gemma-4-E2B-it.litertlm",
        url = "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm",
        minBytes = 1_500_000_000L,
        sizeText = "約 2.6 GB",
    ),
    GEMMA26(
        id = "gemma4_26b_a4b",
        label = "Gemma 4 26B-A4B（Google，26B 的知識、每次只動 4B 所以快；中文好，最聰明）",
        fileName = "gemma-4-26B-A4B-it-UD-Q3_K_M.gguf",
        url = "https://huggingface.co/unsloth/gemma-4-26B-A4B-it-GGUF/resolve/main/gemma-4-26B-A4B-it-UD-Q3_K_M.gguf",
        minBytes = 12_000_000_000L,
        sizeText = "約 12.7 GB",
        gguf = true,
    ),
    GPTOSS(
        id = "gpt_oss_20b",
        label = "GPT-OSS 20B（美國 OpenAI，21B 知識、每次只動 3.6B；會先想再答，中文可以）",
        fileName = "gpt-oss-20b-MXFP4.gguf",
        url = "https://huggingface.co/ggml-org/gpt-oss-20b-GGUF/resolve/main/gpt-oss-20b-MXFP4.gguf",
        minBytes = 11_500_000_000L,
        sizeText = "約 12.1 GB",
        gguf = true,
    ),
    NORTHCODE(
        id = "north_mini_code",
        label = "North Mini Code 30B（加拿大 Cohere，寫程式專用、最會做遊戲；每次只動 3B）",
        fileName = "North-Mini-Code-1.0.Q3_K_M.gguf",
        url = "https://huggingface.co/mradermacher/North-Mini-Code-1.0-GGUF/resolve/main/North-Mini-Code-1.0.Q3_K_M.gguf",
        minBytes = 13_500_000_000L,
        sizeText = "約 14.9 GB",
        isLlm = false,
        gguf = true,
        // 重要度校正版（品質較好），找不到就用一般版
        fast = listOf("North-Mini-Code-1.0.i1-Q3_K_M.gguf" to "https://huggingface.co/mradermacher/North-Mini-Code-1.0-i1-GGUF/resolve/main/North-Mini-Code-1.0.i1-Q3_K_M.gguf"),
        fastMinBytes = 13_500_000_000L,
    ),
    LFM8B(
        id = "lfm25_8b_a1b",
        label = "LFM2.5 8B-A1B（美國 Liquid AI，8B 知識、跑起來像 1B 一樣快；自動中英翻譯）",
        fileName = "LFM2.5-8B-A1B-Q4_K_M.gguf",
        url = "https://huggingface.co/LiquidAI/LFM2.5-8B-A1B-GGUF/resolve/main/LFM2.5-8B-A1B-Q4_K_M.gguf",
        minBytes = 5_000_000_000L,
        sizeText = "約 5.2 GB",
        gguf = true,
        fast = listOf(
            "LFM2.5-8B-A1B-Q4_0.gguf" to "https://huggingface.co/LiquidAI/LFM2.5-8B-A1B-GGUF/resolve/main/LFM2.5-8B-A1B-Q4_0.gguf",
            "LiquidAI_LFM2.5-8B-A1B-Q4_0.gguf" to "https://huggingface.co/bartowski/LiquidAI_LFM2.5-8B-A1B-GGUF/resolve/main/LiquidAI_LFM2.5-8B-A1B-Q4_0.gguf",
        ),
        fastMinBytes = 4_000_000_000L,
    ),
    LFM25(
        id = "lfm25",
        label = "LFM2.5 1.2B（美國 Liquid AI，極快，中文較弱）",
        fileName = "LFM2.5-1.2B-Instruct_int8.litertlm",
        url = "https://huggingface.co/litert-community/LFM2.5-1.2B-Instruct/resolve/main/LFM2.5-1.2B-Instruct_int8.litertlm",
        minBytes = 600_000_000L,
        sizeText = "約 1.3 GB",
    ),
    MUSE(
        id = "muse12b",
        label = "Muse 12B（文字冒險用，AI Dungeon 開源，文筆好、情感細膩；英文模型，自動翻成中文）",
        fileName = "Muse-12B-Q4_K_M.gguf",
        url = "https://huggingface.co/LatitudeGames/Muse-12B-GGUF/resolve/main/Muse-12B-Q4_K_M.gguf",
        minBytes = 7_000_000_000L,
        sizeText = "約 7.5 GB",
        isLlm = false,
        gguf = true,
        fast = listOf(
            "Muse-12B-Q4_0.gguf" to "https://huggingface.co/LatitudeGames/Muse-12B-GGUF/resolve/main/Muse-12B-Q4_0.gguf",
            "LatitudeGames_Muse-12B-Q4_0.gguf" to "https://huggingface.co/bartowski/LatitudeGames_Muse-12B-GGUF/resolve/main/LatitudeGames_Muse-12B-Q4_0.gguf",
        ),
        fastMinBytes = 6_500_000_000L,
    ),
    RMBG(
        id = "rmbg14",
        label = "照片去背（BRIA RMBG-1.4，非商業授權，附照片說「去背」）",
        fileName = "rmbg-1.4-quantized.onnx",
        url = "https://huggingface.co/briaai/RMBG-1.4/resolve/main/onnx/model_quantized.onnx",
        minBytes = 40_000_000L,
        sizeText = "約 44 MB",
        isLlm = false,
    ),
    VOICE(
        id = "voice",
        label = "聲紋辨識（pyannote，法國開源，只認你的聲音）",
        fileName = "pyannote-embedding.onnx",
        url = "https://huggingface.co/deepghs/pyannote-embedding-onnx/resolve/main/model.onnx",
        minBytes = 5_000_000L,
        sizeText = "約 18 MB",
        isLlm = false,
    );

    /** 有下載好的快速版就用快速版，不然用原本的檔 */
    fun file(ctx: Context): File {
        for ((n, _) in fast) File(dir(ctx), n).let { if (it.exists() && it.length() >= fastMinBytes) return it }
        return File(dir(ctx), fileName)
    }
    fun baseFile(ctx: Context): File = File(dir(ctx), fileName)
    fun partFile(ctx: Context): File = File(dir(ctx), "$fileName.part")
    fun isFast(ctx: Context): Boolean = file(ctx).name != fileName

    companion object {
        fun byId(id: String?): AiModel = entries.firstOrNull { it.id == id && it.isLlm } ?: G12B
        val llms get() = entries.filter { it.isLlm }
        /** 已經移除的模型（Inkling、阿里巴巴 Qwen 系列、大陸相關模型）留下的檔案，刪掉騰出空間 */
        private val REMOVED_FILES = listOf(
            "Inkling-2-Mini-GSQ-RCO-Q2_K_XL.gguf", "mmproj-Inkling-2-Mini-BF16.gguf",
            "Qwen3.5-4B_int8.litertlm", "Qwen3.5-2B_int8.litertlm", "Qwen3.5-0.8B_int8.litertlm",
            "qwen2.5-14b-roleplay-zh-q4_k_m.gguf",
            // 大陸相關：Hermes 4（底子是阿里 Qwen）、Real-ESRGAN（騰訊）、Depth Anything（字節）
            "NousResearch_Hermes-4-14B-Q4_K_M.gguf",
            // Wayfarer（會閃退，移除）
            "Wayfarer-2-12B-Q4_K_M.gguf", "Wayfarer-2-12B-Q4_0.gguf", "LatitudeGames_Wayfarer-2-12B-Q4_0.gguf", "realesr-general-x4v3.onnx", "depth-anything-v2-small-int8.onnx",
        )
        fun cleanupRemoved(ctx: Context) {
            val d = dir(ctx)
            for (n in REMOVED_FILES) { File(d, n).delete(); File(d, "$n.part").delete() }
            File(d, "sherpa_breezyvoice").deleteRecursively() // BreezyVoice（底子是阿里 CosyVoice）
            // 已移除模型還在下載的：取消
            val sp = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)
            val dm = ctx.getSystemService(DownloadManager::class.java)
            for (id in listOf("wayfarer2", "hermes4_14b", "upscale", "depth_v2s")) {
                val dl = sp.getLong("dl_$id", -1L)
                if (dl != -1L) { runCatching { dm?.remove(dl) }; sp.edit().remove("dl_$id").apply() }
            }
        }

        fun dir(ctx: Context): File =
            File(ctx.getExternalFilesDir(null) ?: ctx.filesDir, "models").also { it.mkdirs() }
    }
}

object Prefs {
    private fun sp(ctx: Context) = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)

    fun model(ctx: Context): AiModel = AiModel.byId(sp(ctx).getString("model", null))
    fun setModel(ctx: Context, m: AiModel) = sp(ctx).edit().putString("model", m.id).apply()

    /** 助理的名字 */
    fun name(ctx: Context): String = sp(ctx).getString("name", "小助")?.ifBlank { "小助" } ?: "小助"
    fun setName(ctx: Context, s: String) = sp(ctx).edit().putString("name", s.trim()).apply()

    /** 個性、說話方式（使用者自己寫） */
    fun persona(ctx: Context): String = sp(ctx).getString("persona", DEFAULT_PERSONA) ?: DEFAULT_PERSONA
    fun setPersona(ctx: Context, s: String) = sp(ctx).edit().putString("persona", s.trim()).apply()

    /** 回答完自動唸出來 */
    fun speak(ctx: Context): Boolean = sp(ctx).getBoolean("speak", false)
    fun setSpeak(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("speak", v).apply()

    /** 雙模型：平常用 E4B（快），難題自動換 12B */
    /** 全力模式：每題都交給最聰明的大腦、讓它先深入思考（比較慢） */
    fun full(ctx: Context): Boolean = sp(ctx).getBoolean("full", false)
    fun setFull(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("full", v).apply()
    fun dual(ctx: Context): Boolean = sp(ctx).getBoolean("dual", true)
    fun setDual(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("dual", v).apply()
    private val CODE = Regex("程式|程式碼|code|python|javascript|kotlin|java|html|css|sql|bug|演算法|數學|計算|算式|方程|微積分|機率|證明|邏輯|推理|謎題", RegexOption.IGNORE_CASE)
    private val SMART = listOf(AiModel.GEMMA26, AiModel.G12B, AiModel.GPTOSS, AiModel.NORTHCODE)
    /** 自動切換：程式、數學、邏輯 → GPT-OSS；其他難題 → Gemma 26B（沒有就 12B） */
    /** 手動指定：模型 id、"fast"（都用 E4B）、null（自動） */
    fun forced(ctx: Context): String? = sp(ctx).getString("forced_model", null)
    fun setForced(ctx: Context, v: String?) = sp(ctx).edit().putString("forced_model", v).apply()

    fun smartModel(ctx: Context, text: String = ""): AiModel {
        forced(ctx)?.let { id -> SMART.firstOrNull { it.id == id && ModelStore.isReady(ctx, it) }?.let { return it } }
        if (CODE.containsMatchIn(text)) listOf(AiModel.NORTHCODE, AiModel.GPTOSS).filter { ModelStore.isReady(ctx, it) }
            .sortedBy { GameMaker.crashes(ctx, it) }.firstOrNull()?.let { return it }
        return SMART.firstOrNull { ModelStore.isReady(ctx, it) } ?: AiModel.G12B
    }
    /** 設定頁顯示用：有哪些大腦可以自動切換 */
    fun smartNames(ctx: Context): String = SMART.filter { ModelStore.isReady(ctx, it) }
        .joinToString("、") { when (it) { AiModel.GEMMA26 -> "Gemma 26B"; AiModel.G12B -> "12B"; AiModel.NORTHCODE -> "North Mini Code"; else -> "GPT-OSS" } }
    fun setSmartModel(ctx: Context, m: AiModel) = sp(ctx).edit().putString("smart", m.id).apply()
    /** 雙模型只在選 E4B 或 12B 時啟用；選了別的模型就照你選的用 */
    fun dualActive(ctx: Context): Boolean = dual(ctx) && model(ctx) in listOf(AiModel.E4B, AiModel.G12B) &&
        ModelStore.isReady(ctx, AiModel.E4B) && SMART.any { ModelStore.isReady(ctx, it) }
    /** 現在平常用的模型 */
    fun primary(ctx: Context): AiModel = if (dualActive(ctx)) AiModel.E4B else model(ctx)

    /** 顯示練功面板 */
    fun panel(ctx: Context): Boolean = sp(ctx).getBoolean("panel", true)
    fun setPanel(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("panel", v).apply()

    /** 背景喚醒 */
    fun wake(ctx: Context): Boolean = sp(ctx).getBoolean("wake", false)
    fun setWake(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("wake", v).apply()

    /** 聲紋：只聽主人的聲音 */
    fun voiceLock(ctx: Context): Boolean = sp(ctx).getBoolean("voice_lock", false)
    fun setVoiceLock(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("voice_lock", v).apply()
    /** 聲紋門檻（越高越嚴格） */
    fun voiceThreshold(ctx: Context): Float = sp(ctx).getFloat("voice_th", 0.5f)
    fun setVoiceThreshold(ctx: Context, v: Float) = sp(ctx).edit().putFloat("voice_th", v).apply()

    /** 允許上網查詢（預設關閉） */
    fun web(ctx: Context): Boolean = sp(ctx).getBoolean("web", false)
    fun setWeb(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("web", v).apply()

    fun downloadId(ctx: Context, m: AiModel): Long = sp(ctx).getLong("dl_${m.id}", -1L)
    fun setDownloadId(ctx: Context, m: AiModel, id: Long) = sp(ctx).edit().putLong("dl_${m.id}", id).apply()

    /** 上次載入失敗的原因（用來提示改用備用模型） */
    fun loadError(ctx: Context, m: AiModel): String? = sp(ctx).getString("err_${m.id}", null)
    fun setLoadError(ctx: Context, m: AiModel, s: String?) = sp(ctx).edit().putString("err_${m.id}", s).apply()

    // 自動練功
    fun tapGapMs(ctx: Context): Int = sp(ctx).getInt("tap_gap", 600)
    fun setTapGapMs(ctx: Context, v: Int) = sp(ctx).edit().putInt("tap_gap", v).apply()
    fun holdMs(ctx: Context): Int = sp(ctx).getInt("hold_ms", 1500)
    fun setHoldMs(ctx: Context, v: Int) = sp(ctx).edit().putInt("hold_ms", v).apply()
    /** AI 練功的目標（使用者自己寫） */
    fun gameGoal(ctx: Context): String = sp(ctx).getString("game_goal", DEFAULT_GOAL) ?: DEFAULT_GOAL
    fun setGameGoal(ctx: Context, s: String) = sp(ctx).edit().putString("game_goal", s.trim().ifEmpty { DEFAULT_GOAL }).apply()
    const val DEFAULT_GOAL = "練功：在野外來回走動遇敵；戰鬥時用「攻擊」打最近的敵人；有人血量低於三分之一就補血；劇情對話就按確認繼續；不要進商店、不要買東西、不要存檔。"

    fun points(ctx: Context): String = sp(ctx).getString("points", "") ?: ""
    fun setPoints(ctx: Context, s: String) = sp(ctx).edit().putString("points", s).apply()

    const val DEFAULT_PERSONA = "親切、有耐心，說話簡單直接，像朋友一樣。"
}

/** 用系統下載管理員下載模型（背景下載、斷線續傳）。 */
object ModelStore {
    data class Progress(val running: Boolean, val failed: Boolean, val done: Long, val total: Long)

    fun isReady(ctx: Context, m: AiModel): Boolean =
        m.isFast(ctx) || m.file(ctx).let { it.exists() && it.length() >= m.minBytes }

    private fun sp(ctx: Context) = ctx.getSharedPreferences("model_fast", Context.MODE_PRIVATE)
    /** 目前在試第幾個候選（0..fast.size-1 是快速版，fast.size 是原本的檔） */
    private fun cand(ctx: Context, m: AiModel) = sp(ctx).getInt("cand_${m.id}", m.fast.size)
    private fun setCand(ctx: Context, m: AiModel, i: Int) = sp(ctx).edit().putInt("cand_${m.id}", i).apply()
    private fun target(m: AiModel, i: Int): Pair<String, String> = if (i < m.fast.size) m.fast[i] else m.fileName to m.url

    /** 已經有舊版的：在背景自動換成快速版（每個模型只試一次；找不到就留著舊的） */
    fun upgradeToFast(ctx: Context) {
        for (m in AiModel.entries) {
            if (m.fast.isEmpty() || m.isFast(ctx)) continue
            if (sp(ctx).getBoolean("tried_${m.id}", false)) continue
            if (Prefs.downloadId(ctx, m) != -1L) continue
            val base = m.baseFile(ctx)
            if (!(base.exists() && base.length() >= m.minBytes)) continue
            sp(ctx).edit().putBoolean("tried_${m.id}", true).apply()
            enqueue(ctx, m, 0)
        }
    }

    private fun enqueue(ctx: Context, m: AiModel, i: Int) {
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        setCand(ctx, m, i)
        m.partFile(ctx).delete()
        val (_, url) = target(m, i)
        val req = DownloadManager.Request(Uri.parse(url))
            .setTitle("離線助理模型：${m.label.substringBefore('（')}" + if (i < m.fast.size) "（快速版）" else "")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationUri(Uri.fromFile(m.partFile(ctx)))
            .setAllowedOverMetered(true)
            .setAllowedOverRoaming(true)
        Prefs.setDownloadId(ctx, m, dm.enqueue(req))
    }

    fun start(ctx: Context, m: AiModel) {
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        val old = Prefs.downloadId(ctx, m)
        if (old != -1L) dm.remove(old)
        enqueue(ctx, m, 0) // 有快速版先試快速版
        Prefs.setLoadError(ctx, m, null)
    }

    fun delete(ctx: Context, m: AiModel) {
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        val id = Prefs.downloadId(ctx, m)
        if (id != -1L) dm.remove(id)
        Prefs.setDownloadId(ctx, m, -1L)
        m.baseFile(ctx).delete()
        for ((n, _) in m.fast) File(AiModel.dir(ctx), n).delete()
        m.partFile(ctx).delete()
        Prefs.setLoadError(ctx, m, null)
    }

    /** 查進度；下載完成時把 .part 改名。沒有在下載回傳 null。 */
    fun poll(ctx: Context, m: AiModel): Progress? {
        val id = Prefs.downloadId(ctx, m)
        if (id == -1L) return null
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        dm.query(DownloadManager.Query().setFilterById(id)).use { c ->
            if (!c.moveToFirst()) {
                Prefs.setDownloadId(ctx, m, -1L)
                return null
            }
            val status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
            val d = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
            val t = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
            return when (status) {
                DownloadManager.STATUS_SUCCESSFUL -> {
                    val i = cand(ctx, m)
                    val part = m.partFile(ctx)
                    val dst = File(AiModel.dir(ctx), target(m, i).first)
                    dst.delete()
                    if (!part.renameTo(dst)) part.copyTo(dst, overwrite = true).also { part.delete() }
                    Prefs.setDownloadId(ctx, m, -1L)
                    setCand(ctx, m, m.fast.size)
                    // 快速版好了：舊檔刪掉騰空間
                    if (i < m.fast.size && dst.length() >= m.fastMinBytes) m.baseFile(ctx).delete()
                    null
                }
                DownloadManager.STATUS_FAILED -> {
                    Prefs.setDownloadId(ctx, m, -1L)
                    dm.remove(id)
                    val i = cand(ctx, m)
                    val baseOk = m.baseFile(ctx).let { it.exists() && it.length() >= m.minBytes }
                    when {
                        // 這個快速版網址沒有：換下一個候選
                        i + 1 < m.fast.size -> { enqueue(ctx, m, i + 1); Progress(running = true, failed = false, done = 0, total = 0) }
                        // 快速版都沒有，舊檔還在：就繼續用舊檔
                        i < m.fast.size && baseOk -> { setCand(ctx, m, m.fast.size); null }
                        // 快速版都沒有，也沒有舊檔：下載原本的版本
                        i < m.fast.size -> { enqueue(ctx, m, m.fast.size); Progress(running = true, failed = false, done = 0, total = 0) }
                        else -> { setCand(ctx, m, m.fast.size); Progress(running = false, failed = true, done = 0, total = 0) }
                    }
                }
                else -> Progress(running = true, failed = false, done = d, total = t)
            }
        }
    }
}
