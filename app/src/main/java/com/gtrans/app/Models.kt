package com.gtrans.app

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import java.io.File

/** 一個要下載的檔案。 */
class ModelFile(val name: String, val url: String)

/** 可以用的離線翻譯模型。 */
enum class ModelChoice(
    val id: String,
    val label: String,
    val shortName: String,
    val files: List<ModelFile>,
    /** true = 傳統翻譯模型（OpusMT），false = AI 大語言模型 */
    val isMt: Boolean = false,
    /** 主檔至少要這麼大才算下載完整 */
    val minBytes: Long = 100_000_000L,
    /** 用高通 GenieX 下載與執行的模型（Hugging Face 名稱） */
    val geniexName: String? = null,
    /** 依序嘗試的量化版本（找不到就換下一個） */
    val geniexQuants: List<String?> = listOf(null),
    /** true = 騰訊混元翻譯模型（Hy-MT），用它專用的翻譯指令格式 */
    val isHyMt: Boolean = false,
    /** AI Hub 的 NPU 專用模型要指定晶片（Snapdragon 8 Elite = SM8750） */
    val geniexChipset: String? = null,
) {
    E4B(
        id = "e4b",
        label = "Gemma 4 E4B（翻譯品質較好，約 3.7 GB）",
        shortName = "Gemma 4 E4B",
        files = listOf(ModelFile("gemma-4-E4B-it.litertlm",
            "https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm/resolve/main/gemma-4-E4B-it.litertlm")),
    ),
    E2B(
        id = "e2b",
        label = "Gemma 4 E2B（速度較快，約 2.6 GB）",
        shortName = "Gemma 4 E2B",
        files = listOf(ModelFile("gemma-4-E2B-it.litertlm",
            "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm")),
    ),
    LFM(
        id = "lfm",
        label = "LFM2.5 1.2B（實驗：最小，中文能力未驗證，約 1.3 GB）",
        shortName = "LFM2.5 1.2B",
        files = listOf(ModelFile("LFM2.5-1.2B-Instruct_int8.litertlm",
            "https://huggingface.co/litert-community/LFM2.5-1.2B-Instruct/resolve/main/LFM2.5-1.2B-Instruct_int8.litertlm")),
    ),
    OPUS(
        id = "opus",
        label = "OpusMT 英翻中（最快、翻得較生硬，約 0.1 GB）",
        shortName = "OpusMT",
        files = listOf(
            ModelFile("opus_decoder.onnx", "$OPUS_BASE/onnx/decoder_model_quantized.onnx"),
            ModelFile("opus_encoder.onnx", "$OPUS_BASE/onnx/encoder_model_quantized.onnx"),
            ModelFile("opus_source.spm", "$OPUS_BASE/source.spm"),
            ModelFile("opus_vocab.json", "$OPUS_BASE/vocab.json"),
        ),
        isMt = true,
        minBytes = 10_000_000L,
    ),
    QWEN06(
        id = "qwen06",
        label = "Qwen3 0.6B（高通 GenieX，NPU 加速，約 0.4 GB）",
        shortName = "Qwen3 0.6B",
        files = emptyList(),
        geniexName = "unsloth/Qwen3-0.6B-GGUF",
        geniexQuants = listOf("Q4_0"),
    ),
    QWEN4B(
        id = "qwen4b",
        label = "Qwen3 4B（高通 NPU 專用版，中文好，約 2.5 GB）",
        shortName = "Qwen3 4B",
        files = emptyList(),
        geniexName = "ai-hub-models/Qwen3-4B-Instruct-2507",
        geniexChipset = "SM8750",
    ),
    HYMT15(
        id = "hymt15",
        label = "騰訊 Hy-MT1.5 1.8B（翻譯專用，約 1.1 GB）",
        shortName = "Hy-MT1.5 1.8B",
        files = emptyList(),
        geniexName = "tencent/HY-MT1.5-1.8B-GGUF",
        geniexQuants = listOf("Q4_K_M", "Q8_0"),
        isHyMt = true,
    ),
    HYMT2(
        id = "hymt2",
        label = "騰訊 Hy-MT2 1.8B（實驗：最新翻譯專用，可能無法載入，約 1.1 GB）",
        shortName = "Hy-MT2 1.8B",
        files = emptyList(),
        geniexName = "tencent/Hy-MT2-1.8B-GGUF",
        geniexQuants = listOf("Q4_K_M", "Q8_0"),
        isHyMt = true,
    ),
    HYMT15_7B(
        id = "hymt15_7b",
        label = "騰訊 Hy-MT1.5 7B（翻譯專用，品質最好但慢，約 4.5 GB）",
        shortName = "Hy-MT1.5 7B",
        files = emptyList(),
        geniexName = "tencent/HY-MT1.5-7B-GGUF",
        geniexQuants = listOf("Q4_K_M", "Q4_0", "Q8_0"),
        isHyMt = true,
    );
    val isGeniex: Boolean get() = geniexName != null

    fun file(ctx: Context): File = File(modelDir(ctx), files.firstOrNull()?.name ?: "$id.none")
    fun fileOf(ctx: Context, name: String): File = File(modelDir(ctx), name)
    fun partFile(ctx: Context, f: ModelFile): File = File(modelDir(ctx), "${f.name}.part")

    companion object {
        fun byId(id: String?): ModelChoice = entries.firstOrNull { it.id == id } ?: E4B
        fun modelDir(ctx: Context): File {
            val dir = File(ctx.getExternalFilesDir(null) ?: ctx.filesDir, "models")
            dir.mkdirs()
            return dir
        }
    }
}

private const val OPUS_BASE = "https://huggingface.co/Xenova/opus-mt-en-zh/resolve/main"

object Prefs {
    private fun sp(ctx: Context) = ctx.getSharedPreferences("gt", Context.MODE_PRIVATE)

    fun activeModel(ctx: Context): ModelChoice = ModelChoice.byId(sp(ctx).getString("model", null))
    fun setActiveModel(ctx: Context, m: ModelChoice) = sp(ctx).edit().putString("model", m.id).apply()

    /** true（預設）= 只翻對話和說明句子；false = 選單、按鈕上的字也翻 */
    fun dialogueOnly(ctx: Context): Boolean = sp(ctx).getBoolean("dialogue_only", true)
    fun setDialogueOnly(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("dialogue_only", v).apply()

    /** true = 所有 App 都翻譯；false（預設）= 只翻系統標記為遊戲的 App */
    fun allApps(ctx: Context): Boolean = sp(ctx).getBoolean("all_apps", false)
    fun setAllApps(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("all_apps", v).apply()

    fun glossaryText(ctx: Context): String = sp(ctx).getString("glossary", "") ?: ""
    fun setGlossaryText(ctx: Context, s: String) = sp(ctx).edit().putString("glossary", s).apply()

    /** 詞彙表：每行「英文=中文」。 */
    fun glossary(ctx: Context): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        for (raw in glossaryText(ctx).lines()) {
            val line = raw.trim()
            if (line.isEmpty()) continue
            val idx = line.indexOf('=').takeIf { it > 0 } ?: line.indexOf('＝').takeIf { it > 0 } ?: continue
            val en = line.substring(0, idx).trim()
            val zh = line.substring(idx + 1).trim()
            if (en.isNotEmpty() && zh.isNotEmpty()) out[en] = zh
        }
        return out
    }

    /** 每按一次「清除翻譯記憶」就加一，服務看到數字變了就清掉記憶。 */
    fun memoryEpoch(ctx: Context): Int = sp(ctx).getInt("memory_epoch", 0)
    fun clearMemory(ctx: Context) {
        java.io.File(ctx.filesDir, "translation_memory.tsv").delete()
        sp(ctx).edit().putInt("memory_epoch", memoryEpoch(ctx) + 1).apply()
    }

    fun geniexReady(ctx: Context, m: ModelChoice): Boolean = sp(ctx).getBoolean("gx_${m.id}", false)
    fun setGeniexReady(ctx: Context, m: ModelChoice, v: Boolean) = sp(ctx).edit().putBoolean("gx_${m.id}", v).apply()

    fun downloadId(ctx: Context, m: ModelChoice, i: Int): Long = sp(ctx).getLong("dl_${m.id}_$i", -1L)
    fun setDownloadId(ctx: Context, m: ModelChoice, i: Int, id: Long) = sp(ctx).edit().putLong("dl_${m.id}_$i", id).apply()
}

/** 用系統的下載管理員下載模型（可在背景下載、斷線會自動續傳）。 */
object ModelStore {

    data class Progress(val running: Boolean, val failed: Boolean, val done: Long, val total: Long)

    /** 刪除已下載的模型（釋放空間）。 */
    fun delete(ctx: Context, m: ModelChoice) {
        if (m.isGeniex) {
            GeniexStore.remove(ctx, m)
        } else {
            for (f in m.files) {
                m.fileOf(ctx, f.name).delete()
                m.partFile(ctx, f).delete()
            }
        }
    }

    fun isReady(ctx: Context, m: ModelChoice): Boolean =
        if (m.isGeniex) Prefs.geniexReady(ctx, m) else m.file(ctx).let { it.exists() && it.length() >= m.minBytes } &&
            m.files.all { m.fileOf(ctx, it.name).let { f -> f.exists() && f.length() > 0 } }

    fun start(ctx: Context, m: ModelChoice) {
        if (m.isGeniex) { GeniexStore.start(ctx, m); return }
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        for ((i, f) in m.files.withIndex()) {
            val old = Prefs.downloadId(ctx, m, i)
            if (old != -1L) dm.remove(old)
            Prefs.setDownloadId(ctx, m, i, -1L)
            val dst = m.fileOf(ctx, f.name)
            if (dst.exists() && dst.length() > 0 && i > 0) continue
            m.partFile(ctx, f).delete()
            val req = DownloadManager.Request(Uri.parse(f.url))
                .setTitle("遊戲翻譯模型：${m.shortName}")
                .setNotificationVisibility(
                    if (i == 0) DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                    else DownloadManager.Request.VISIBILITY_HIDDEN
                )
                .setDestinationUri(Uri.fromFile(m.partFile(ctx, f)))
                .setAllowedOverMetered(true)
                .setAllowedOverRoaming(true)
            val id = try {
                dm.enqueue(req)
            } catch (e: SecurityException) {
                // 萬一系統不允許隱藏通知，就改成顯示通知再下載
                dm.enqueue(req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE))
            }
            Prefs.setDownloadId(ctx, m, i, id)
        }
    }

    /** 查進度；每個檔案下載完成時把 .part 改名成正式檔。沒有下載中回傳 null。 */
    fun poll(ctx: Context, m: ModelChoice): Progress? {
        if (m.isGeniex) {
            return when {
                GeniexStore.currentId != m.id -> null
                GeniexStore.running -> Progress(running = true, failed = false, done = GeniexStore.percent.toLong(), total = 100L)
                GeniexStore.failed != null && !Prefs.geniexReady(ctx, m) -> Progress(running = false, failed = true, done = 0, total = 0)
                else -> null
            }
        }
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        var any = false
        var running = false
        var failed = false
        var done = 0L
        var total = 0L
        for ((i, f) in m.files.withIndex()) {
            val id = Prefs.downloadId(ctx, m, i)
            if (id == -1L) continue
            any = true
            dm.query(DownloadManager.Query().setFilterById(id)).use { c ->
                if (!c.moveToFirst()) {
                    Prefs.setDownloadId(ctx, m, i, -1L)
                    return@use
                }
                val status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
                val d = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
                val t = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
                done += d
                if (t > 0) total += t
                when (status) {
                    DownloadManager.STATUS_SUCCESSFUL -> {
                        val part = m.partFile(ctx, f)
                        val dst = m.fileOf(ctx, f.name)
                        dst.delete()
                        if (!part.renameTo(dst)) part.copyTo(dst, overwrite = true).also { part.delete() }
                        Prefs.setDownloadId(ctx, m, i, -1L)
                    }
                    DownloadManager.STATUS_FAILED -> {
                        Prefs.setDownloadId(ctx, m, i, -1L)
                        dm.remove(id)
                        failed = true
                    }
                    else -> running = true
                }
            }
        }
        if (!any) return null
        if (!running && !failed) return null
        return Progress(running = running, failed = failed && !running, done = done, total = total)
    }
}
