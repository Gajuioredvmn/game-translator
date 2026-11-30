package com.gtrans.assistant

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** 一行一筆、存在手機裡的清單（記憶、筆記）。 */
class LineStore(ctx: Context, name: String) {
    private val file = File(ctx.filesDir, name)

    fun all(): List<String> = runCatching {
        val arr = JSONArray(file.readText())
        (0 until arr.length()).map { arr.getString(it) }
    }.getOrDefault(emptyList())

    fun save(items: List<String>) {
        val arr = JSONArray()
        items.forEach { arr.put(it) }
        file.writeText(arr.toString())
    }

    fun add(s: String) {
        val t = Safety.maskCards(s).trim()
        if (t.isEmpty()) return
        val list = all().toMutableList()
        if (list.none { it == t }) list.add(t)
        save(list)
    }

    fun removeAt(i: Int) {
        val list = all().toMutableList()
        if (i in list.indices) list.removeAt(i)
        save(list)
    }

    /** 刪掉內容提到這些字的項目，回傳刪了幾筆。 */
    fun removeMatching(q: String): Int {
        val key = q.trim()
        if (key.isEmpty()) return 0
        val list = all()
        val keep = list.filterNot { it.contains(key) || key.contains(it) }
        save(keep)
        return list.size - keep.size
    }
}

object Memory {
    fun of(ctx: Context) = LineStore(ctx, "memory.json")
}

object Notes {
    fun of(ctx: Context) = LineStore(ctx, "notes.json")
}

/**
 * 資料庫：使用者匯入的筆記、攻略、文件。不用額外模型，
 * 用「字詞重疊」找出跟問題最相關的段落交給 AI 參考。
 */
object Knowledge {
    private fun dir(ctx: Context) = File(ctx.filesDir, "kb").also { it.mkdirs() }

    fun files(ctx: Context): List<File> = dir(ctx).listFiles()?.sortedBy { it.name } ?: emptyList()

    fun add(ctx: Context, name: String, raw: String) {
        val text = Safety.maskCards(raw)
        val safe = name.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "資料" }
        File(dir(ctx), if (safe.endsWith(".txt")) safe else "$safe.txt").writeText(text)
    }

    fun delete(f: File) { f.delete() }

    private data class Chunk(val source: String, val text: String)

    private fun chunks(ctx: Context): List<Chunk> {
        val out = ArrayList<Chunk>()
        for (f in files(ctx)) {
            val text = runCatching { f.readText() }.getOrDefault("")
            // 以段落切，太長的再切成約 500 字
            val paras = text.split(Regex("\\n\\s*\\n"))
            val sb = StringBuilder()
            for (p in paras) {
                if (sb.length + p.length > 500 && sb.isNotEmpty()) {
                    out.add(Chunk(f.nameWithoutExtension, sb.toString().trim()))
                    sb.clear()
                }
                if (p.length > 700) {
                    p.chunked(500).forEach { out.add(Chunk(f.nameWithoutExtension, it.trim())) }
                } else {
                    sb.append(p).append("\n\n")
                }
            }
            if (sb.isNotBlank()) out.add(Chunk(f.nameWithoutExtension, sb.toString().trim()))
        }
        return out
    }

    /** 中文用兩個字一組、英文用單字，算重疊程度。 */
    private fun terms(s: String): Set<String> {
        val out = HashSet<String>()
        val lower = s.lowercase()
        Regex("[a-z0-9]{2,}").findAll(lower).forEach { out.add(it.value) }
        val cjk = lower.filter { Character.UnicodeScript.of(it.code) == Character.UnicodeScript.HAN }
        for (i in 0 until cjk.length - 1) out.add(cjk.substring(i, i + 2))
        return out
    }

    /** 找出最相關的幾段（沒有相關的就回傳空的）。 */
    fun search(ctx: Context, query: String, max: Int = 3): List<String> {
        val q = terms(query)
        if (q.isEmpty()) return emptyList()
        val scored = chunks(ctx).map { c ->
            val t = terms(c.text)
            val hit = q.count { it in t }
            c to hit.toDouble() / q.size
        }.filter { it.second >= 0.2 && it.first.text.isNotBlank() }
        return scored.sortedByDescending { it.second }.take(max).map { "【${it.first.source}】${it.first.text}" }
    }
}

/** 一則對話訊息。 */
data class ChatMsg(val fromUser: Boolean, var text: String, val image: String? = null, val voice: Boolean = false)

/** 對話紀錄存在手機裡，重開 App 還看得到。 */
object ChatLog {
    private fun file(ctx: Context) = File(ctx.filesDir, "chat.json")

    fun load(ctx: Context): MutableList<ChatMsg> = runCatching {
        val arr = JSONArray(file(ctx).readText())
        (0 until arr.length()).map {
            val o = arr.getJSONObject(it)
            ChatMsg(o.getBoolean("u"), o.getString("t"), o.optString("i").ifEmpty { null }, o.optBoolean("v"))
        }.toMutableList()
    }.getOrDefault(mutableListOf())

    /** 對話紀錄有變（背景語音對話寫入時），App 畫面開著就更新 */
    @Volatile var onChange: (() -> Unit)? = null

    fun save(ctx: Context, list: List<ChatMsg>) {
        onChange?.let { cb -> android.os.Handler(android.os.Looper.getMainLooper()).post(cb) }
        val arr = JSONArray()
        for (m in list.takeLast(300)) {
            arr.put(JSONObject().put("u", m.fromUser).put("t", Safety.maskCards(m.text)).put("i", m.image ?: "").put("v", m.voice))
        }
        file(ctx).writeText(arr.toString())
    }

    fun clear(ctx: Context) {
        file(ctx).delete()
        File(ctx.filesDir, "images").deleteRecursively()
    }

    fun imageDir(ctx: Context) = File(ctx.filesDir, "images").also { it.mkdirs() }
}

/** 信用卡號一律遮掉，不存、不送進 AI。 */
object Safety {
    private val CARD = Regex("(?<!\\d)(?:\\d[ -]?){12,18}\\d(?!\\d)")

    private fun luhn(d: String): Boolean {
        var sum = 0
        var dbl = false
        for (i in d.length - 1 downTo 0) {
            var v = d[i] - '0'
            if (dbl) { v *= 2; if (v > 9) v -= 9 }
            sum += v
            dbl = !dbl
        }
        return sum % 10 == 0
    }

    fun maskCards(s: String): String = CARD.replace(s) { m ->
        val digits = m.value.filter { it.isDigit() }
        if (digits.length in 13..19 && luhn(digits)) "****-****-****-****"
        else m.value
    }

    /** 付款、銀行、購物類 App（自動練功遇到就暫停） */
    private val MONEY = listOf(
        "com.android.vending", "pay", "wallet", "bank", "card", "money", "finance", "shop", "store",
        "momo", "pchome", "shopee", "amazon", "taobao", "line.pay", "jkos", "esun", "cathay", "ctbc", "fubon",
        "taishin", "post", "paypal", "stripe", "billing",
    )

    fun isMoneyApp(pkg: String): Boolean {
        val p = pkg.lowercase()
        return MONEY.any { p.contains(it) }
    }
}
