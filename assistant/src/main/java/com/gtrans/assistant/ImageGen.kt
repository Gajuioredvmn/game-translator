package com.gtrans.assistant

import android.app.DownloadManager
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.provider.MediaStore
import com.google.mediapipe.framework.image.BitmapExtractor
import com.google.mediapipe.tasks.vision.imagegenerator.ImageGenerator
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.io.SequenceInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Collections

/**
 * 生圖：Stable Diffusion 1.5（英國 Stability AI），用 Google MediaPipe 在手機 GPU 上跑，完全離線。
 * 模型檔（約 2 GB）放在 GitHub 上，分成幾段下載後解開。
 */
object ImageGen {
    private const val RELEASE_API = "https://api.github.com/repos/Gajuioredvmn/game-translator/releases/tags/sd15-model"

    private fun dir(ctx: Context) = File(AiModel.dir(ctx), "sd15")
    private fun binsDir(ctx: Context) = File(dir(ctx), "bins")
    private fun sp(ctx: Context) = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)

    fun isReady(ctx: Context) = File(dir(ctx), "ready").exists()

    @Volatile var status: String? = null
        private set
    @Volatile var busy = false
        private set

    private var generator: ImageGenerator? = null
    private val lock = Any()

    // ---------- 下載 ----------

    fun startDownload(ctx: Context) {
        if (busy) return
        val app = ctx.applicationContext
        busy = true
        status = "查詢檔案中…"
        Thread {
            runCatching {
                val c = URL(RELEASE_API).openConnection() as HttpURLConnection
                c.setRequestProperty("Accept", "application/vnd.github+json")
                val js = JSONObject(c.inputStream.use { it.readBytes().toString(Charsets.UTF_8) })
                val assets = js.getJSONArray("assets")
                val parts = (0 until assets.length()).map { assets.getJSONObject(it) }
                    .filter { it.getString("name").startsWith("sd15.tar.part") }
                    .sortedBy { it.getString("name") }
                if (parts.isEmpty()) throw IllegalStateException("生圖模型還沒準備好，晚點再試")
                val d = dir(app).also { it.deleteRecursively(); it.mkdirs() }
                val dm = app.getSystemService(DownloadManager::class.java)!!
                val ids = parts.map { p ->
                    dm.enqueue(DownloadManager.Request(Uri.parse(p.getString("browser_download_url")))
                        .setTitle("離線助理生圖模型 ${p.getString("name").takeLast(2)}")
                        .setDestinationUri(Uri.fromFile(File(d, p.getString("name"))))
                        .setAllowedOverMetered(true))
                }
                sp(app).edit().putString("sd_ids", ids.joinToString(",")).apply()
                status = "下載中…"
            }.onFailure { status = "下載失敗：${it.message}"; busy = false }
        }.start()
    }

    /** 查進度；全部下載完就解開。回傳要顯示的文字（null = 沒在下載） */
    fun poll(ctx: Context): String? {
        val app = ctx.applicationContext
        val ids = sp(app).getString("sd_ids", null)?.split(',')?.mapNotNull { it.toLongOrNull() }
        if (ids.isNullOrEmpty()) return status?.takeIf { busy || it.startsWith("下載失敗") || it.startsWith("解開失敗") }
        val dm = app.getSystemService(DownloadManager::class.java)!!
        var done = 0L; var total = 0L; var finished = 0; var failed = false
        dm.query(DownloadManager.Query().setFilterById(*ids.toLongArray())).use { c ->
            while (c.moveToNext()) {
                done += c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
                total += c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)).coerceAtLeast(0)
                when (c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))) {
                    DownloadManager.STATUS_SUCCESSFUL -> finished++
                    DownloadManager.STATUS_FAILED -> failed = true
                }
            }
        }
        if (failed) {
            sp(app).edit().remove("sd_ids").apply()
            ids.forEach { dm.remove(it) }
            busy = false
            status = "下載失敗，請檢查網路後重試"
            return status
        }
        if (finished == ids.size) {
            sp(app).edit().remove("sd_ids").apply()
            status = "解開中…（約 1 分鐘）"
            Thread { unpack(app) }.start()
            return status
        }
        status = if (total > 0) "下載中 %.2f / %.2f GB".format(done / 1e9, total / 1e9) else "下載中…"
        return status
    }

    private fun unpack(ctx: Context) {
        runCatching {
            val d = dir(ctx)
            val parts = d.listFiles { f -> f.name.startsWith("sd15.tar.part") }!!.sortedBy { it.name }
            val streams: List<InputStream> = parts.map { it.inputStream().buffered(1 shl 20) }
            SequenceInputStream(Collections.enumeration(streams)).use { untar(it, d) }
            parts.forEach { it.delete() }
            if (!binsDir(ctx).exists()) throw IllegalStateException("檔案內容不對")
            File(d, "ready").writeText("ok")
            status = null
        }.onFailure { status = "解開失敗：${it.message}" }
        busy = false
    }

    /** 解開 tar 檔（只處理一般檔案和資料夾） */
    private fun untar(input: InputStream, outDir: File) {
        val header = ByteArray(512)
        fun readFully(b: ByteArray, len: Int): Boolean {
            var off = 0
            while (off < len) { val n = input.read(b, off, len - off); if (n < 0) return false; off += n }
            return true
        }
        val buf = ByteArray(1 shl 16)
        while (readFully(header, 512)) {
            if (header.all { it.toInt() == 0 }) break
            fun str(o: Int, l: Int) = String(header, o, l, Charsets.UTF_8).trimEnd('\u0000', ' ')
            val name = (str(345, 155).let { if (it.isNotEmpty()) "$it/" else "" }) + str(0, 100)
            val size = str(124, 12).trim().ifEmpty { "0" }.toLong(8)
            val type = header[156].toInt().toChar()
            val safe = name.replace("..", "_")
            if (type == '5') File(outDir, safe).mkdirs()
            else if (type == '0' || type == '\u0000') {
                val f = File(outDir, safe).also { it.parentFile?.mkdirs() }
                f.outputStream().buffered(1 shl 20).use { out ->
                    var left = size
                    while (left > 0) {
                        val n = input.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
                        if (n < 0) throw IllegalStateException("檔案不完整")
                        out.write(buf, 0, n); left -= n
                    }
                }
            } else {
                var left = size
                while (left > 0) { val n = input.skip(left); if (n <= 0) break; left -= n }
            }
            val pad = ((512 - size % 512) % 512).toInt()
            if (pad > 0) readFully(ByteArray(pad), pad)
        }
    }

    fun delete(ctx: Context) {
        close()
        sp(ctx).getString("sd_ids", null)?.split(',')?.mapNotNull { it.toLongOrNull() }?.let { ids ->
            val dm = ctx.getSystemService(DownloadManager::class.java)!!
            ids.forEach { dm.remove(it) }
        }
        sp(ctx).edit().remove("sd_ids").apply()
        dir(ctx).deleteRecursively()
        status = null
        busy = false
    }

    fun close() = synchronized(lock) {
        runCatching { generator?.close() }
        generator = null
    }

    // ---------- 生圖 ----------

    /** 產生一張 512×512 的圖（背景執行緒呼叫，約十幾秒） */
    fun generate(ctx: Context, prompt: String, steps: Int = 20): Bitmap = synchronized(lock) {
        if (!isReady(ctx)) throw IllegalStateException("要先在「設定 → 模型管理」下載生圖模型")
        val g = generator ?: ImageGenerator.createFromOptions(ctx,
            ImageGenerator.ImageGeneratorOptions.builder()
                .setImageGeneratorModelDirectory(binsDir(ctx).absolutePath + "/")
                .build()).also { generator = it }
        val result = g.generate(prompt, steps, (Math.random() * 100000).toInt())
        BitmapExtractor.extract(result.generatedImage())
    }

    /** 存到相簿（圖片/離線助理） */
    fun saveToGallery(ctx: Context, bmp: Bitmap): Uri? = runCatching {
        val uri = ctx.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, "assistant_${System.currentTimeMillis()}.png")
            put(MediaStore.Images.Media.MIME_TYPE, "image/png")
            put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/離線助理")
        })!!
        ctx.contentResolver.openOutputStream(uri)!!.use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        uri
    }.getOrNull()
}
