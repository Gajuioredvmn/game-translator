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
    INKLING(
        id = "inkling2mini",
        label = "Inkling 2 Mini（美國 Thinking Machines，聰明、速度中等，llama.cpp 引擎）",
        fileName = "Inkling-2-Mini-GSQ-RCO-Q2_K_XL.gguf",
        url = "https://huggingface.co/ISTA-DASLab/Inkling-2-Mini-GSQ-RCO-GGUF/resolve/main/Inkling-2-Mini-GSQ-RCO-Q2_K_XL.gguf",
        minBytes = 9_000_000_000L,
        sizeText = "約 10.4 GB",
        gguf = true,
    ),
    E2B(
        id = "e2b",
        label = "Gemma 4 E2B（Google，更快，會看圖、聽聲音）",
        fileName = "gemma-4-E2B-it.litertlm",
        url = "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm",
        minBytes = 1_500_000_000L,
        sizeText = "約 2.6 GB",
    ),
    QWEN35_4B(
        id = "qwen35_4b",
        label = "Qwen3.5 4B（阿里巴巴，中文最強）",
        fileName = "Qwen3.5-4B_int8.litertlm",
        url = "https://huggingface.co/litert-community/Qwen3.5-4B/resolve/main/Qwen3.5-4B_int8.litertlm",
        minBytes = 2_500_000_000L,
        sizeText = "約 4.1 GB",
    ),
    QWEN35_2B(
        id = "qwen35_2b",
        label = "Qwen3.5 2B（阿里巴巴，快、中文好）",
        fileName = "Qwen3.5-2B_int8.litertlm",
        url = "https://huggingface.co/litert-community/Qwen3.5-2B/resolve/main/Qwen3.5-2B_int8.litertlm",
        minBytes = 1_000_000_000L,
        sizeText = "約 2 GB",
    ),
    QWEN35_08B(
        id = "qwen35_08b",
        label = "Qwen3.5 0.8B（阿里巴巴，最小最快，比較笨）",
        fileName = "Qwen3.5-0.8B_int8.litertlm",
        url = "https://huggingface.co/litert-community/Qwen3.5-0.8B/resolve/main/Qwen3.5-0.8B_int8.litertlm",
        minBytes = 500_000_000L,
        sizeText = "約 1 GB",
    ),
    LFM25(
        id = "lfm25",
        label = "LFM2.5 1.2B（美國 Liquid AI，極快，中文較弱）",
        fileName = "LFM2.5-1.2B-Instruct_int8.litertlm",
        url = "https://huggingface.co/litert-community/LFM2.5-1.2B-Instruct/resolve/main/LFM2.5-1.2B-Instruct_int8.litertlm",
        minBytes = 600_000_000L,
        sizeText = "約 1.3 GB",
    ),
    INKLING_VISION(
        id = "inkling_vision",
        label = "Inkling 2 Mini 看圖模組（裝了 Inkling 才需要）",
        fileName = "mmproj-Inkling-2-Mini-BF16.gguf",
        url = "https://huggingface.co/ISTA-DASLab/Inkling-2-Mini-GSQ-RCO-GGUF/resolve/main/mmproj-Inkling-2-Mini-BF16.gguf",
        minBytes = 500_000_000L,
        sizeText = "約 640 MB",
        isLlm = false,
    ),
    WAYFARER(
        id = "wayfarer2",
        label = "Wayfarer 2 12B（文字冒險專用，AI Dungeon 開源，英文模型，自動翻成中文）",
        fileName = "Wayfarer-2-12B-Q4_K_M.gguf",
        url = "https://huggingface.co/LatitudeGames/Wayfarer-2-12B-GGUF/resolve/main/Wayfarer-2-12B-Q4_K_M.gguf",
        minBytes = 7_000_000_000L,
        sizeText = "約 7.5 GB",
        isLlm = false,
        gguf = true,
    ),
    QWEN_RP(
        id = "qwen25rp14b",
        label = "Qwen2.5 14B 中文角色扮演（文字冒險用，大陸阿里 Qwen 改版，中文直接玩）",
        fileName = "qwen2.5-14b-roleplay-zh-q4_k_m.gguf",
        url = "https://huggingface.co/TouchNight/qwen2.5-14B-roleplay-zh-Q4_K_M-GGUF/resolve/main/qwen2.5-14b-roleplay-zh-q4_k_m.gguf",
        minBytes = 8_500_000_000L,
        sizeText = "約 9.0 GB",
        isLlm = false,
        gguf = true,
    ),
    HERMES4(
        id = "hermes4_14b",
        label = "Hermes 4 14B（文字冒險用，美國 Nous Research，中英都行、劇情聰明）",
        fileName = "NousResearch_Hermes-4-14B-Q4_K_M.gguf",
        url = "https://huggingface.co/bartowski/NousResearch_Hermes-4-14B-GGUF/resolve/main/NousResearch_Hermes-4-14B-Q4_K_M.gguf",
        minBytes = 8_500_000_000L,
        sizeText = "約 9.0 GB",
        isLlm = false,
        gguf = true,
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

    fun file(ctx: Context): File = File(dir(ctx), fileName)
    fun partFile(ctx: Context): File = File(dir(ctx), "$fileName.part")

    companion object {
        fun byId(id: String?): AiModel = entries.firstOrNull { it.id == id && it.isLlm } ?: G12B
        val llms get() = entries.filter { it.isLlm }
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
    fun dual(ctx: Context): Boolean = sp(ctx).getBoolean("dual", true)
    fun setDual(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("dual", v).apply()
    /** 雙模型時，難題交給誰（12B 或 Inkling） */
    fun smartModel(ctx: Context): AiModel =
        if (sp(ctx).getString("smart", "g12b") == AiModel.INKLING.id) AiModel.INKLING else AiModel.G12B
    fun setSmartModel(ctx: Context, m: AiModel) = sp(ctx).edit().putString("smart", m.id).apply()
    fun dualActive(ctx: Context): Boolean = dual(ctx) && ModelStore.isReady(ctx, AiModel.E4B) && ModelStore.isReady(ctx, smartModel(ctx))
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

    fun isReady(ctx: Context, m: AiModel): Boolean = m.file(ctx).let { it.exists() && it.length() >= m.minBytes }

    fun start(ctx: Context, m: AiModel) {
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        val old = Prefs.downloadId(ctx, m)
        if (old != -1L) dm.remove(old)
        m.partFile(ctx).delete()
        val req = DownloadManager.Request(Uri.parse(m.url))
            .setTitle("離線助理模型：${m.label.substringBefore('（')}")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationUri(Uri.fromFile(m.partFile(ctx)))
            .setAllowedOverMetered(true)
            .setAllowedOverRoaming(true)
        Prefs.setDownloadId(ctx, m, dm.enqueue(req))
        Prefs.setLoadError(ctx, m, null)
    }

    fun delete(ctx: Context, m: AiModel) {
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        val id = Prefs.downloadId(ctx, m)
        if (id != -1L) dm.remove(id)
        Prefs.setDownloadId(ctx, m, -1L)
        m.file(ctx).delete()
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
                    val part = m.partFile(ctx)
                    val dst = m.file(ctx)
                    dst.delete()
                    if (!part.renameTo(dst)) part.copyTo(dst, overwrite = true).also { part.delete() }
                    Prefs.setDownloadId(ctx, m, -1L)
                    null
                }
                DownloadManager.STATUS_FAILED -> {
                    Prefs.setDownloadId(ctx, m, -1L)
                    dm.remove(id)
                    Progress(running = false, failed = true, done = 0, total = 0)
                }
                else -> Progress(running = true, failed = false, done = d, total = t)
            }
        }
    }
}
