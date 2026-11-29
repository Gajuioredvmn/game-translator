package com.gtrans.app

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import java.io.File

/** 可以用的離線翻譯模型。 */
enum class ModelChoice(
    val id: String,
    val label: String,
    val shortName: String,
    val fileName: String,
    val url: String,
) {
    E4B(
        id = "e4b",
        label = "Gemma 4 E4B（翻譯品質較好，約 3.7 GB）",
        shortName = "Gemma 4 E4B",
        fileName = "gemma-4-E4B-it.litertlm",
        url = "https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm/resolve/main/gemma-4-E4B-it.litertlm",
    ),
    E2B(
        id = "e2b",
        label = "Gemma 4 E2B（速度較快，約 2.6 GB）",
        shortName = "Gemma 4 E2B",
        fileName = "gemma-4-E2B-it.litertlm",
        url = "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm",
    ),
    LFM(
        id = "lfm",
        label = "LFM2.5 1.2B（實驗：最小，中文能力未驗證，約 1.3 GB）",
        shortName = "LFM2.5 1.2B",
        fileName = "LFM2.5-1.2B-Instruct_int8.litertlm",
        url = "https://huggingface.co/litert-community/LFM2.5-1.2B-Instruct/resolve/main/LFM2.5-1.2B-Instruct_int8.litertlm",
    );

    fun file(ctx: Context): File = File(modelDir(ctx), fileName)
    fun partFile(ctx: Context): File = File(modelDir(ctx), "$fileName.part")

    companion object {
        fun byId(id: String?): ModelChoice = entries.firstOrNull { it.id == id } ?: E4B
        fun modelDir(ctx: Context): File {
            val dir = File(ctx.getExternalFilesDir(null) ?: ctx.filesDir, "models")
            dir.mkdirs()
            return dir
        }
    }
}

object Prefs {
    private fun sp(ctx: Context) = ctx.getSharedPreferences("gt", Context.MODE_PRIVATE)

    fun activeModel(ctx: Context): ModelChoice = ModelChoice.byId(sp(ctx).getString("model", null))
    fun setActiveModel(ctx: Context, m: ModelChoice) = sp(ctx).edit().putString("model", m.id).apply()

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

    fun downloadId(ctx: Context, m: ModelChoice): Long = sp(ctx).getLong("dl_${m.id}", -1L)
    fun setDownloadId(ctx: Context, m: ModelChoice, id: Long) = sp(ctx).edit().putLong("dl_${m.id}", id).apply()
}

/** 用系統的下載管理員下載模型（可在背景下載、斷線會自動續傳）。 */
object ModelStore {

    data class Progress(val running: Boolean, val failed: Boolean, val done: Long, val total: Long)

    fun isReady(ctx: Context, m: ModelChoice): Boolean = m.file(ctx).let { it.exists() && it.length() > 100_000_000L }

    fun start(ctx: Context, m: ModelChoice) {
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        val old = Prefs.downloadId(ctx, m)
        if (old != -1L) dm.remove(old)
        m.partFile(ctx).delete()
        val req = DownloadManager.Request(Uri.parse(m.url))
            .setTitle("遊戲翻譯模型：${m.shortName}")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationUri(Uri.fromFile(m.partFile(ctx)))
            .setAllowedOverMetered(true)
            .setAllowedOverRoaming(true)
        Prefs.setDownloadId(ctx, m, dm.enqueue(req))
    }

    /** 查進度；下載完成時把 .part 改名成正式檔。沒有下載中回傳 null。 */
    fun poll(ctx: Context, m: ModelChoice): Progress? {
        val id = Prefs.downloadId(ctx, m)
        if (id == -1L) return null
        val dm = ctx.getSystemService(DownloadManager::class.java)!!
        dm.query(DownloadManager.Query().setFilterById(id)).use { c ->
            if (!c.moveToFirst()) {
                Prefs.setDownloadId(ctx, m, -1L)
                return null
            }
            val status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
            val done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
            val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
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
                    Progress(running = false, failed = true, done = done, total = total)
                }
                else -> Progress(running = true, failed = false, done = done, total = total)
            }
        }
    }
}
