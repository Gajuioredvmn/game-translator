package com.gtrans.assistant

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * 上網查詢（只有使用者打開開關、而且每次按「查詢」才會執行）。
 * 只送出關鍵字，不送對話、照片、錄音。用免費的維基百科和 DuckDuckGo，不需要帳號。
 */
object WebSearch {

    data class Hit(val title: String, val snippet: String, val url: String)

    private fun get(url: String): String {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 8000
        c.readTimeout = 10000
        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 15) OfflineAssistant/1.0")
        c.setRequestProperty("Accept-Language", "zh-TW,zh;q=0.9,en;q=0.6")
        return c.inputStream.use { it.readBytes().toString(Charsets.UTF_8) }.also { c.disconnect() }
    }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    private fun stripHtml(s: String) = s.replace(Regex("<[^>]+>"), "")
        .replace("&amp;", "&").replace("&quot;", "\"").replace("&#x27;", "'").replace("&#39;", "'")
        .replace("&lt;", "<").replace("&gt;", ">").replace("&nbsp;", " ").replace(Regex("\\s+"), " ").trim()

    /** 維基百科（中文）：找到條目就取摘要 */
    private fun wiki(q: String): List<Hit> {
        val js = JSONObject(get("https://zh.wikipedia.org/w/api.php?action=query&format=json&generator=search" +
            "&gsrlimit=2&prop=extracts&exintro=1&explaintext=1&exchars=600&variant=zh-tw&gsrsearch=" + enc(q)))
        val pages = js.optJSONObject("query")?.optJSONObject("pages") ?: return emptyList()
        return pages.keys().asSequence().mapNotNull { k ->
            val p = pages.getJSONObject(k)
            val title = p.optString("title")
            val ex = p.optString("extract").trim()
            if (ex.isEmpty()) null
            else Hit(title, ex, "https://zh.wikipedia.org/wiki/" + enc(title.replace(' ', '_')))
        }.toList()
    }

    /** DuckDuckGo 網頁搜尋：取前幾筆標題與摘要 */
    private fun ddg(q: String): List<Hit> {
        val html = get("https://html.duckduckgo.com/html/?kl=tw-tzh&q=" + enc(q))
        val out = ArrayList<Hit>()
        val block = Regex("class=\"result__a\" href=\"([^\"]+)\"[^>]*>([\\s\\S]*?)</a>[\\s\\S]*?class=\"result__snippet\"[^>]*>([\\s\\S]*?)</a>")
        for (m in block.findAll(html)) {
            var link = m.groupValues[1]
            // DuckDuckGo 會把網址包一層轉址
            Regex("uddg=([^&]+)").find(link)?.let { link = java.net.URLDecoder.decode(it.groupValues[1], "UTF-8") }
            if (link.startsWith("//")) link = "https:$link"
            if (link.contains("duckduckgo.com/y.js")) continue // 廣告
            out.add(Hit(stripHtml(m.groupValues[2]), stripHtml(m.groupValues[3]), link))
            if (out.size >= 5) break
        }
        return out
    }

    /** 查詢並整理成給 AI 讀的文字；全部失敗就丟出例外。 */
    fun search(q: String): String {
        val hits = ArrayList<Hit>()
        var err: Throwable? = null
        runCatching { hits.addAll(ddg(q)) }.onFailure { err = it }
        runCatching { hits.addAll(wiki(q)) }.onFailure { if (err == null) err = it }
        if (hits.isEmpty()) throw err ?: IllegalStateException("沒有找到結果")
        return hits.take(7).mapIndexed { i, h -> "[${i + 1}] ${h.title}\n${h.snippet}\n來源：${h.url}" }.joinToString("\n\n")
    }
}
