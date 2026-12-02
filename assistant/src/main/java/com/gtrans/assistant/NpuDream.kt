package com.gtrans.assistant

import android.app.DownloadManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipInputStream

/**
 * 用驍龍 NPU 畫圖（Stable Diffusion 1.5）。
 * 引擎來自開源專案 Local Dream（xororz/local-dream，CC BY-NC 4.0，僅供個人非商業使用）：
 * 打包時從它的官方 APK 取出畫圖引擎和高通 QNN 函式庫，在手機上以背景程式執行，用 localhost 溝通。
 */
object NpuDream {
    private const val TAG = "NpuDream"
    private const val PORT = 8081
    private const val EXE = "libstable_diffusion_core.so"
    private const val IDLE_MS = 5 * 60_000L

    enum class Style(val id: String, val label: String, val file: String, val size: String, val prefix: String, val negative: String, val xl: Boolean = false) {
        XL_PEOPLE("cyber_realistic_v10_dmd2", "★ 高畫質真人（CyberRealistic XL，1024×1024，最推薦）", "cyber_realistic_v10_dmd2", "4.2 GB",
            "masterpiece, best quality, RAW photo, photorealistic, highly detailed",
            "lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry, cartoon, anime", xl = true),
        XL_ANIME("illustrious_v16_dmd2", "★ 高畫質動漫（Illustrious XL，1024×1024）", "illustrious_v16_dmd2", "4.2 GB",
            "masterpiece, best quality, very aesthetic, absurdres",
            "lowres, bad anatomy, bad hands, missing fingers, extra fingers, bad arms, missing legs, missing arms, poorly drawn face, bad face, fused face, cloned face, extra limbs, ugly fingers, realistic photo, huge eyes, worst face, 2girl, long fingers, disconnected limbs, worst quality, low quality, text, watermark", xl = true),
        PEOPLE("chilloutmix", "真人照片（ChilloutMix，亞洲人像最自然）", "ChilloutMix", "1.1 GB",
            "RAW photo, best quality, realistic, photo-realistic, masterpiece, highly detailed face, detailed eyes, natural skin texture, soft lighting",
            "paintings, cartoon, anime, sketch, lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, extra fingers, extra arms, extra legs, fused fingers, deformed, disfigured, mutated, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry, skin spots, acnes, skin blemishes, 2girls, duplicate"),
        REAL("absolutereality", "寫實風景與物品（Absolute Reality）", "AbsoluteReality", "1.1 GB",
            "masterpiece, best quality, ultra-detailed, realistic, 8k, sharp focus",
            "worst quality, low quality, normal quality, poorly drawn, lowres, low resolution, signature, watermarks, ugly, out of focus, error, blurry, unclear photo, bad photo, unrealistic, semi realistic, pixelated, cartoon, anime, cgi, drawing, 2d, 3d, bad anatomy, bad hands, extra fingers, deformed, duplicate"),
        CHIBI("qteamix", "Q 版可愛（QteaMix）", "QteaMix", "1.1 GB",
            "chibi, best quality, masterpiece, cute",
            "lowres, bad anatomy, bad hands, missing fingers, extra fingers, poorly drawn face, bad face, fused face, worst quality, low quality, realistic photo, text, watermark"),
        ANIME("anythingv5", "動漫（Anything V5）", "AnythingV5", "1.1 GB",
            "masterpiece, best quality, ultra-detailed, beautiful detailed eyes",
            "lowres, bad anatomy, bad hands, missing fingers, extra fingers, bad arms, missing legs, missing arms, poorly drawn face, bad face, fused face, cloned face, fused feet, extra limbs, ugly fingers, realistic photo, huge eyes, worst face, worst quality, low quality, 2girl, long fingers, disconnected limbs, text, watermark"),
    }

    /** 這支手機的 NPU 型號對應的模型版本；不是驍龍就不支援 */
    fun chipSuffix(): String? {
        val soc = Build.SOC_MODEL.uppercase()
        return when {
            soc in setOf("SM8450", "SM8475") -> "8gen1"
            soc.startsWith("SM8550") || soc.startsWith("SM8650") || soc.startsWith("SM8750") ||
                soc.startsWith("SM8850") || soc.startsWith("SM8735") || soc.startsWith("SM8845") ||
                soc.startsWith("QCS8550") || soc.startsWith("QCM8550") -> "8gen2"
            soc.startsWith("SM") -> "min"
            else -> null
        }
    }

    fun supported(ctx: Context) = chipSuffix() != null && engineFile(ctx).exists()

    /** SDXL（1024 高畫質）只有 8 Gen 3 / 8 Elite 等級的 NPU 跑得動 */
    fun xlCapable(): Boolean {
        val soc = Build.SOC_MODEL.uppercase()
        return listOf("SM8650", "SM8750", "SM8850", "SM8845").any { soc.startsWith(it) }
    }

    fun styles(): List<Style> = Style.entries.filter { !it.xl || xlCapable() }

    private fun engineFile(ctx: Context) = File(ctx.applicationInfo.nativeLibraryDir, EXE)
    private fun modelsRoot(ctx: Context) = File(ctx.filesDir, "npu_models")
    private fun modelDir(ctx: Context, s: Style) = File(modelsRoot(ctx), s.id)
    private fun sp(ctx: Context) = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)

    fun isReady(ctx: Context, s: Style) = File(modelDir(ctx, s), ".ready").exists()
    fun anyReady(ctx: Context) = styles().any { isReady(ctx, it) }

    /** 依提示詞選畫風：有說動漫就用動漫模型（有下載的話） */
    fun pickStyle(ctx: Context, prompt: String): Style? {
        val order = when {
            Regex("anime|manga|cartoon|chibi|illustration|動漫|卡通|二次元|漫畫", RegexOption.IGNORE_CASE).containsMatchIn(prompt) ->
                if (Regex("chibi|Q版|q版|可愛", RegexOption.IGNORE_CASE).containsMatchIn(prompt))
                    listOf(Style.CHIBI, Style.XL_ANIME, Style.ANIME, Style.XL_PEOPLE, Style.PEOPLE, Style.REAL)
                else listOf(Style.XL_ANIME, Style.ANIME, Style.CHIBI, Style.XL_PEOPLE, Style.PEOPLE, Style.REAL)
            Regex("\\b(girl|woman|women|man|men|boy|lady|person|people|portrait|face|child|kid|selfie)s?\\b|妹|女|男|人", RegexOption.IGNORE_CASE).containsMatchIn(prompt) ->
                listOf(Style.XL_PEOPLE, Style.PEOPLE, Style.REAL, Style.XL_ANIME, Style.ANIME, Style.CHIBI)
            else -> listOf(Style.XL_PEOPLE, Style.REAL, Style.PEOPLE, Style.XL_ANIME, Style.ANIME, Style.CHIBI)
        }
        return order.firstOrNull { isReady(ctx, it) && (!it.xl || xlCapable()) }
    }

    // ---------- 下載 ----------

    private val unpacking = java.util.concurrent.ConcurrentHashMap<Style, String>()

    fun startDownload(ctx: Context, s: Style) {
        val suffix = chipSuffix() ?: return
        val app = ctx.applicationContext
        val url = if (s.xl) "https://huggingface.co/xororz/sdxl-qnn/resolve/main/${s.file}_qnn2.28_8gen3.zip"
            else "https://huggingface.co/xororz/sd-qnn/resolve/main/${s.file}_qnn2.28_$suffix.zip"
        val dest = File(app.getExternalFilesDir(null), "npu_${s.id}.zip").also { it.delete() }
        val dm = app.getSystemService(DownloadManager::class.java)!!
        val id = dm.enqueue(DownloadManager.Request(Uri.parse(url))
            .setTitle("離線助理畫圖模型：${s.label}")
            .setDestinationUri(Uri.fromFile(dest))
            .setAllowedOverMetered(true))
        sp(app).edit().putLong("npu_dl_${s.id}", id).apply()
    }

    /** 下載／解開進度文字；null = 沒在進行 */
    fun poll(ctx: Context, s: Style): String? {
        val app = ctx.applicationContext
        unpacking[s]?.let { return it }
        val id = sp(app).getLong("npu_dl_${s.id}", -1L)
        if (id < 0) return null
        val dm = app.getSystemService(DownloadManager::class.java)!!
        var text: String? = null
        dm.query(DownloadManager.Query().setFilterById(id)).use { c ->
            if (!c.moveToFirst()) { sp(app).edit().remove("npu_dl_${s.id}").apply(); return null }
            val done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
            val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
            when (c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))) {
                DownloadManager.STATUS_FAILED -> {
                    sp(app).edit().remove("npu_dl_${s.id}").apply(); dm.remove(id)
                    text = "下載失敗，請檢查網路後重試"
                }
                DownloadManager.STATUS_SUCCESSFUL -> {
                    sp(app).edit().remove("npu_dl_${s.id}").apply()
                    unpacking[s] = "解開中…"
                    Thread { unpack(app, s) }.start()
                    text = "解開中…"
                }
                else -> text = if (total > 0) "下載中 %.2f / %.2f GB（%d%%）".format(done / 1e9, total / 1e9, done * 100 / total) else "準備下載…"
            }
        }
        return text
    }

    private fun unpack(ctx: Context, s: Style) {
        val zip = File(ctx.getExternalFilesDir(null), "npu_${s.id}.zip")
        val dir = modelDir(ctx, s)
        runCatching {
            dir.deleteRecursively(); dir.mkdirs()
            ZipInputStream(zip.inputStream().buffered(1 shl 20)).use { zis ->
                var e = zis.nextEntry
                while (e != null) {
                    val name = e.name.substringAfterLast('/')
                    if (!e.isDirectory && name.isNotEmpty() && !name.startsWith(".") && !e.name.contains("__MACOSX")) {
                        File(dir, name).outputStream().buffered(1 shl 20).use { zis.copyTo(it) }
                    }
                    zis.closeEntry(); e = zis.nextEntry
                }
            }
            File(dir, ".ready").writeText("ok")
        }.onFailure { Log.w(TAG, "unpack", it); dir.deleteRecursively() }
        zip.delete()
        unpacking.remove(s)
    }

    fun delete(ctx: Context, s: Style) {
        if (serving == s) stop()
        val id = sp(ctx).getLong("npu_dl_${s.id}", -1L)
        if (id >= 0) ctx.getSystemService(DownloadManager::class.java)?.remove(id)
        sp(ctx).edit().remove("npu_dl_${s.id}").apply()
        modelDir(ctx, s).deleteRecursively()
    }

    // ---------- 引擎 ----------

    private var process: Process? = null
    private var serving: Style? = null
    private val lock = Any()
    private val log = ArrayDeque<String>()
    private val main = android.os.Handler(android.os.Looper.getMainLooper())
    private val idleStop = Runnable { Thread { stop() }.start() }

    /** 高通 QNN 函式庫從 App 裡複製到可執行的資料夾 */
    private fun runtimeDir(ctx: Context): File {
        val dir = File(ctx.filesDir, "qnn_runtime").also { it.mkdirs() }
        val names = ctx.assets.list("qnnlibs") ?: emptyArray()
        if (names.isEmpty()) throw IllegalStateException("這個版本沒有包含 NPU 函式庫")
        for (n in names) {
            val f = File(dir, n)
            val size = ctx.assets.openFd("qnnlibs/$n").use { it.length }
            if (!f.exists() || f.length() != size) {
                ctx.assets.open("qnnlibs/$n").use { i -> f.outputStream().use { i.copyTo(it) } }
            }
            f.setReadable(true, true); f.setExecutable(true, true)
        }
        return dir
    }

    private fun healthy(): Boolean = runCatching {
        val c = URL("http://127.0.0.1:$PORT/health").openConnection() as HttpURLConnection
        c.connectTimeout = 1000; c.readTimeout = 2000
        c.responseCode in 200..499
    }.onFailure { lastHealthError = it.toString() }.getOrDefault(false)

    @Volatile private var lastHealthError = ""

    private fun ensureRunning(ctx: Context, s: Style) {
        if (process?.isAlive == true && serving == s && healthy()) return
        stop()
        val exe = engineFile(ctx)
        if (!exe.exists()) throw IllegalStateException("這個版本沒有包含 NPU 畫圖引擎")
        val rt = runtimeDir(ctx)
        val cmd = listOf(exe.absolutePath, "--type", if (s.xl) "sdxl" else "sd15npu", "--model_dir", modelDir(ctx, s).absolutePath,
            "--port", PORT.toString(), "--lib_dir", rt.absolutePath)
        val pb = ProcessBuilder(cmd).directory(File(ctx.applicationInfo.nativeLibraryDir)).redirectErrorStream(true)
        pb.environment()["LD_LIBRARY_PATH"] = listOf(rt.absolutePath, "/system/lib64", "/vendor/lib64", "/vendor/lib64/egl").joinToString(":")
        pb.environment()["DSP_LIBRARY_PATH"] = rt.absolutePath
        pb.environment()["ADSP_LIBRARY_PATH"] = listOf(rt.absolutePath, "/vendor/lib/rfsa/adsp", "/vendor/dsp/cdsp", "/dsp").joinToString(";")
        val p = pb.start()
        process = p; serving = s
        synchronized(log) { log.clear() }
        Thread {
            runCatching {
                p.inputStream.bufferedReader().forEachLine { line ->
                    Log.i(TAG, line)
                    synchronized(log) { log.addLast(line); while (log.size > 30) log.removeFirst() }
                }
            }
        }.apply { isDaemon = true }.start()
        // 等引擎載入模型（第一次比較久）
        val deadline = System.currentTimeMillis() + 240_000
        while (System.currentTimeMillis() < deadline) {
            if (!p.isAlive) throw IllegalStateException("NPU 引擎啟動失敗：" + lastLog())
            if (healthy()) return
            // 引擎說已經在聽了，再給連線一點時間
            if (synchronized(log) { log.any { it.contains("Server listening") } }) {
                Thread.sleep(800)
                if (healthy()) return
            }
            Thread.sleep(500)
        }
        stop()
        throw IllegalStateException("NPU 引擎連不上（$lastHealthError）：" + lastLog())
    }

    private fun lastLog() = synchronized(log) { log.takeLast(4).joinToString(" / ") }.take(300)

    fun stop() = synchronized(lock) {
        process?.let { p -> runCatching { p.destroy(); if (!p.waitFor(3, java.util.concurrent.TimeUnit.SECONDS)) p.destroyForcibly() } }
        process = null; serving = null
    }

    /** 模型自帶的建議設定（DMD2 這類快速模型只要幾步） */
    private fun modelConfig(ctx: Context, s: Style): JSONObject? = runCatching {
        JSONObject(File(modelDir(ctx, s), "config.json").readText())
    }.getOrNull()
    private fun cfgSteps(ctx: Context, s: Style) = modelConfig(ctx, s)?.optDouble("default_steps")?.takeIf { !it.isNaN() }?.toInt()
    private fun cfgValue(ctx: Context, s: Style) = modelConfig(ctx, s)?.optDouble("default_cfg")?.takeIf { !it.isNaN() }
    private fun cfgScheduler(ctx: Context, s: Style) = modelConfig(ctx, s)?.optString("default_scheduler")?.takeIf { it.isNotBlank() }

    /** 畫一張 512×512（背景執行緒呼叫） */
    /** light：做遊戲用，優先用 512 的小模型（省一半以上記憶體、比較快） */
    fun generate(ctx: Context, prompt: String, steps: Int = 25, light: Boolean = false): Bitmap = synchronized(lock) {
        val s = (if (light) listOf(Style.CHIBI, Style.ANIME, Style.PEOPLE, Style.REAL).firstOrNull { isReady(ctx, it) } else null)
            ?: pickStyle(ctx, prompt) ?: throw IllegalStateException("要先到「設定 → 模型管理」下載 NPU 畫圖模型")
        main.removeCallbacks(idleStop)
        try {
            ensureRunning(ctx, s)
            val body = JSONObject()
                .put("prompt", s.prefix + ", " + prompt)
                .put("negative_prompt", s.negative)
                .put("steps", cfgSteps(ctx, s) ?: steps).put("cfg", cfgValue(ctx, s) ?: if (s == Style.PEOPLE) 6.5 else 7.0)
                .put("scheduler", cfgScheduler(ctx, s) ?: "dpm")
                .put("width", if (s.xl) 1024 else 512).put("height", if (s.xl) 1024 else 512)
                .put("show_diffusion_process", false)
                .put("output_format", "png")
                .put("seed", (Math.random() * 1_000_000).toLong())
            val c = URL("http://127.0.0.1:$PORT/generate").openConnection() as HttpURLConnection
            c.requestMethod = "POST"; c.doOutput = true
            c.connectTimeout = 5000; c.readTimeout = 300_000
            c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(body.toString().toByteArray()) }
            if (c.responseCode != 200) {
                val err = c.errorStream?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
                throw IllegalStateException("NPU 畫圖失敗（${c.responseCode}）：${err.take(200)}")
            }
            var event = ""
            c.inputStream.bufferedReader().useLines { lines ->
                for (line in lines) {
                    if (line.startsWith("event:")) event = line.substringAfter(':').trim()
                    else if (line.startsWith("data:")) {
                        val js = JSONObject(line.substringAfter(':').trim())
                        when (event) {
                            "complete" -> {
                                val bytes = android.util.Base64.decode(js.getString("image"), android.util.Base64.DEFAULT)
                                return@synchronized BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                                    ?: throw IllegalStateException("圖片解碼失敗")
                            }
                            "error" -> throw IllegalStateException("NPU 畫圖失敗：" + js.optString("message"))
                        }
                    }
                }
            }
            throw IllegalStateException("NPU 畫圖沒有回傳圖片：" + lastLog())
        } finally {
            // 一段時間沒畫就關掉引擎，把記憶體還給聊天模型
            main.postDelayed(idleStop, IDLE_MS)
        }
    }
}
