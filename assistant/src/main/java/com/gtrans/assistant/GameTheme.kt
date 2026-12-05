package com.gtrans.assistant

import org.json.JSONArray
import org.json.JSONObject

/**
 * 範本遊戲的「主題包」。
 *
 * 遊戲的程式、數值、關卡結構全部用事先測過的預設；模型只負責照玩家要的主題
 * 改名稱、圖示、故事、難度和圖片描述。模型的輸出是一行一筆的簡單格式，
 * 哪一行寫壞就只丟那一行 —— 不會再因為模型把設定寫錯，讓整個遊戲打開一片黑。
 */
object GameTheme {
    /** 清單上的一行：一個可以改的名稱（或一句文字） */
    class Slot(val no: Int, val path: List<Any>, val emojiPath: List<Any>?, val role: String, val text: Boolean)
    /** 一張要畫的圖：key 是遊戲裡用的代號，slot 是對應清單的第幾行（0 = 背景） */
    class Art(val key: String, val slot: Int)
    class Plan(val slots: List<Slot>, val arts: List<Art>)
    class Result(val cfg: JSONObject, val changed: Int, val arts: Int)

    /** 一個遊戲最多畫幾張圖（同一組角色要嘛全畫、要嘛全不畫，畫面才一致） */
    private const val MAX_ART = 9

    private val ROLE = mapOf(
        "player" to "主角", "hero" to "主角", "base" to "我方基地", "boss" to "魔王", "bosses" to "魔王",
        "enemies" to "敵人", "towers" to "防禦塔", "weapons" to "武器", "units" to "我方角色", "players" to "玩家棋子",
        "tiles" to "要消除的方塊", "bomb" to "炸彈方塊", "rainbow" to "萬能方塊", "obstacles" to "障礙物",
        "powerups" to "強化道具", "powerup" to "強化道具", "coin" to "收集的金幣", "goal" to "終點", "food" to "補血的食物",
        "items" to "道具", "skills" to "招式", "shop" to "商店賣的東西", "perks" to "升級選項", "passives" to "升級選項",
        "stages" to "關卡名稱", "chapters" to "章節名稱", "places" to "地名", "events" to "奇遇事件",
        "spells" to "玩家的主動技能", "soldier" to "我方士兵", "stations" to "車站名稱", "corners" to "棋盤角落的地名",
    )
    private val SKIP = setOf("colors", "path", "title", "subtitle", "story", "art", "difficulty", "gid")
    private val SKIP_TPL = mapOf("monopoly" to setOf("chances"))
    private val TEXT_KEYS = setOf("text", "say", "special")

    fun copy(o: JSONObject) = JSONObject(o.toString())

    fun get(root: JSONObject, path: List<Any>): Any? {
        var cur: Any? = root
        for (p in path) cur = when (cur) {
            is JSONObject -> (p as? String)?.let { (cur as JSONObject).opt(it) }
            is JSONArray -> (p as? Int)?.let { (cur as JSONArray).opt(it) }
            else -> null
        }
        return cur
    }

    private fun set(root: JSONObject, path: List<Any>, v: Any) {
        val parent = get(root, path.dropLast(1))
        val k = path.last()
        if (parent is JSONObject && k is String) parent.put(k, v)
        else if (parent is JSONArray && k is Int && k < parent.length()) parent.put(k, v)
    }

    private fun hintOf(n: JSONObject): String {
        val h = ArrayList<String>()
        if (n.optBoolean("flying")) h.add("會飛")
        if (n.has("armor")) h.add("有護甲")
        if (n.has("stompable") && !n.optBoolean("stompable", true)) h.add("不能踩")
        if (n.optBoolean("all")) h.add("打全體")
        if (n.optBoolean("guard")) h.add("防禦")
        val id = n.optString("id")
        if (h.isEmpty() && id.isNotEmpty()) h.add(id)
        return h.joinToString("、")
    }

    /** 從範本的預設設定找出：哪些名稱可以改、哪些圖要畫 */
    fun plan(tplId: String, def: JSONObject): Plan {
        val slots = ArrayList<Slot>()
        val skip = SKIP + (SKIP_TPL[tplId] ?: emptySet())
        fun role(top: String, node: JSONObject?, key: String?, path: List<Any>): String {
            if (key == "say") return if (top == "bosses" || top == "boss") "魔王登場時說的一句話" else "選了以後發生的事"
            if (key == "text" && top == "ending") return "破關後的結局一句話"
            if (key == "text" && top == "chapters") return "這一章開頭的劇情一句話"
            if (key == "text") return if (path.contains("choices")) "奇遇裡可以選的做法" else "奇遇事件的描述"
            if (key == "special") return "主角的必殺技名稱"
            val base = ROLE[top] ?: top
            var hint = node?.let { n -> n.optString("desc").ifBlank { hintOf(n) } } ?: ""
            // 像 items.health 這種：用欄位名稱當提示
            if (hint.isBlank() && path.size >= 2) (path.last() as? String)?.let { hint = it }
            return if (hint.isBlank()) base else "$base：$hint"
        }
        fun walk(node: Any?, path: List<Any>, top: String) {
            when (node) {
                is JSONObject -> {
                    if (node.opt("name") is String)
                        slots.add(Slot(slots.size + 1, path + "name", if (node.opt("emoji") is String) path + "emoji" else null, role(top, node, null, path), false))
                    val ks = node.keys()
                    while (ks.hasNext()) {
                        val k = ks.next()
                        val v = node.opt(k)
                        if (v is String) {
                            if (k in TEXT_KEYS) slots.add(Slot(slots.size + 1, path + k, null, role(top, null, k, path), true))
                        } else if (v is JSONObject || v is JSONArray) walk(v, path + k, top)
                    }
                }
                is JSONArray -> for (i in 0 until node.length()) {
                    val v = node.opt(i)
                    if (v is String) slots.add(Slot(slots.size + 1, path + i, null, ROLE[top] ?: top, false))
                    else walk(v, path + i, top)
                }
            }
        }
        val keys = def.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            if (k in skip) continue
            val v = def.opt(k)
            if (v is JSONObject || v is JSONArray) walk(v, listOf<Any>(k), k)
        }

        // 要畫的圖：背景一定畫；角色一組一組加，整組放得下才加
        val arts = ArrayList<Art>()
        arts.add(Art("bg", 0))
        fun slotAt(p: List<Any>) = slots.firstOrNull { it.path == p + "name" }?.no ?: 0
        fun one(key: String, vararg p: Any): List<Art> {
            val pp = p.toList()
            return if (get(def, pp) is JSONObject) listOf(Art(key, slotAt(pp))) else emptyList()
        }
        fun arr(prefix: String, top: String, byIndex: Boolean = false): List<Art> {
            val a = def.optJSONArray(top) ?: return emptyList()
            val out = ArrayList<Art>()
            for (i in 0 until a.length()) {
                val o = a.optJSONObject(i) ?: continue
                val id = if (byIndex) i.toString() else o.optString("id")
                if (id.isNotEmpty()) out.add(Art(prefix + id, slotAt(listOf<Any>(top, i))))
            }
            return out
        }
        val groups: List<List<Art>> = when (tplId) {
            // 塔防的戰場用內建的美術（跟地形、動畫配好的）；AI 只畫標題背景和魔王登場的畫面
            "td" -> listOf(arr("boss_", "bosses"))
            "shmup" -> listOf(one("player", "player"), one("boss", "boss"), arr("enemy_", "enemies"), arr("item_", "powerups"))
            "survivor" -> listOf(one("player", "player"), one("boss", "boss"), arr("enemy_", "enemies"))
            // 橫版動作的人物有招式動畫，用內建的畫法；AI 只畫標題背景
            "brawler" -> emptyList()
            "platformer" -> listOf(one("player", "player"), arr("enemy_", "enemies"), one("goal", "goal"), one("coin", "coin"), one("powerup", "powerup"))
            "match3" -> listOf(arr("tile_", "tiles"), one("bomb", "bomb"), one("rainbow", "rainbow"))
            "runner" -> listOf(one("player", "player"), arr("obstacle_", "obstacles"), one("coin", "coin"), arr("item_", "powerups"))
            // 第一人稱射擊的 3D 畫面用內建的像素美術；AI 只畫標題背景
            "fps" -> emptyList()
            // 武俠 RPG 的地圖和戰鬥用內建的 Q 版美術；AI 只畫標題背景
            "rpg" -> emptyList()
            // 戰棋的人物有職業外型和戰鬥動畫，用內建畫法；AI 只畫標題背景
            "tactics" -> emptyList()
            // 大富翁的棋子是內建的頭像；AI 只畫標題背景
            "monopoly" -> emptyList()
            else -> emptyList()
        }
        for (g in groups) if (g.isNotEmpty() && arts.size + g.size <= MAX_ART) arts.addAll(g)
        return Plan(slots, arts)
    }

    /** 舊版做的遊戲（模型自己寫的設定）：只留下名稱類的文字，數值和結構換回測過的預設 */
    fun normalize(def: JSONObject, old: JSONObject, plan: Plan): JSONObject {
        val cfg = copy(def)
        for (k in listOf("title", "subtitle", "story")) (old.opt(k) as? String)?.takeIf { it.isNotBlank() }?.let { cfg.put(k, it) }
        for (s in plan.slots) {
            (get(old, s.path) as? String)?.takeIf { it.isNotBlank() }?.let { set(cfg, s.path, it) }
            s.emojiPath?.let { ep -> (get(old, ep) as? String)?.takeIf { isEmoji(it) }?.let { set(cfg, ep, it) } }
        }
        old.optJSONObject("art")?.let { a ->
            // 之前畫過的圖的描述都留著（代號是範本本來就支援的），改遊戲時才不會白白重畫或丟掉
            val keep = JSONObject()
            val ks = a.keys()
            while (ks.hasNext()) { val k = ks.next(); (a.opt(k) as? String)?.let { if (it.isNotBlank() && Regex("^[a-z_0-9]{1,40}$").matches(k)) keep.put(k, it) } }
            if (keep.length() > 0) cfg.put("art", keep)
        }
        val d = old.optDouble("difficulty", 1.0)
        if (!d.isNaN()) cfg.put("difficulty", d.coerceIn(0.5, 2.0))
        // 遊戲的存檔代號要留著（改遊戲之後進度才不會不見）
        (old.opt("gid") as? String)?.takeIf { it.isNotBlank() }?.let { cfg.put("gid", it) }
        return cfg
    }

    private fun flat(s: String) = s.replace('\n', ' ').replace('|', ' ').replace('｜', ' ').trim()

    private fun levelName(f: Double) = if (f < 0.9) "簡單" else if (f > 1.15) "困難" else "普通"

    /** 給模型的題目：回傳 (系統指令, 使用者訊息) */
    fun prompt(tplName: String, request: String, cur: JSONObject, plan: Plan, modify: Boolean): Pair<String, String> {
        val sys = "你是手機遊戲的企劃。遊戲程式已經寫好了（類型：$tplName），你只負責照玩家要的主題，幫遊戲裡的東西重新取名字、換圖示、寫故事。\n" +
            "輸出規則（一定要照做）：\n" +
            "1. 一行一筆，格式跟清單一樣，用「|」隔開；括號裡的用途說明不要輸出。\n" +
            "2. T 是遊戲名稱，S 是一句副標題，Y 是兩句話的背景故事，D 是難度（只能寫：簡單、普通、困難）。\n" +
            "3. 數字編號的行寫成「編號|新名稱|一個emoji」。清單上沒有 emoji 的行只寫「編號|新內容」。編號不能改、不能少、不能多。\n" +
            "4. 名稱用台灣繁體中文，2 到 6 個字，要符合主題，也要符合那一行括號裡的用途。\n" +
            "5. A 開頭的是要畫的圖片，寫成「A|代號|英文描述」：英文描述用 6 到 14 個英文單字，只寫外觀長相，每一張都用同一種畫風。\n" +
            "6. 只輸出這些行。不要解釋、不要標題、不要程式碼框。"
        val sb = StringBuilder()
        val req = flat(request).take(500)
        if (modify) sb.append("這是目前的遊戲內容。玩家想修改：").append(req).append("\n只改玩家提到的地方，其他行照原樣輸出。\n\n")
        else sb.append("玩家想要的遊戲：").append(req).append("\n\n")
        sb.append("清單：\n")
        sb.append("T|").append(flat(cur.optString("title"))).append("|（遊戲名稱）\n")
        sb.append("S|").append(flat(cur.optString("subtitle"))).append("|（副標題）\n")
        sb.append("Y|").append(flat(cur.optString("story"))).append("|（背景故事，兩句話）\n")
        sb.append("D|").append(levelName(cur.optDouble("difficulty", 1.0))).append("|（難度）\n")
        for (s in plan.slots) {
            sb.append(s.no).append('|').append(flat(get(cur, s.path) as? String ?: ""))
            if (s.emojiPath != null) sb.append('|').append(flat(get(cur, s.emojiPath) as? String ?: ""))
            sb.append("|（").append(s.role).append("）\n")
        }
        val art = cur.optJSONObject("art")
        for (a in plan.arts) {
            sb.append("A|").append(a.key).append('|').append(flat(art?.optString(a.key) ?: ""))
            sb.append(if (a.slot > 0) "|（第 ${a.slot} 行的樣子）\n" else "|（整個遊戲的背景場景，不要有人物）\n")
        }
        return sys to sb.toString()
    }

    private val TAIL_EMOJI = Regex("^(.*?)[\\s\u3000]*([^\\u0000-\\u1FFF\\u3000-\\u9FFF\\uFF00-\\uFFEF]{1,10})$")
    private val LINE = Regex("^([TSYDAtsyda]|\\d{1,3})\\s*[|｜:：.、)]\\s*(.+)$")

    private fun clean(s0: String, text: Boolean): String {
        var s = s0.trim().trim('「', '」', '『', '』', '"', '“', '”', '\'', '`', '*').trim()
        // 模型把用途說明也抄回來：拿掉
        if (!text && s.endsWith("）") && s.contains("（")) s = s.substringBeforeLast("（").trim()
        if (s.startsWith("（") || s == "新名稱" || s == "新內容") return ""
        return s
    }

    /** 像不像 emoji：不能有英數字、注音、漢字 */
    fun isEmoji(e: String): Boolean {
        if (e.isEmpty() || e.length > 14) return false
        for (c in e) {
            val x = c.code
            if (x < 0x2000 && x != 0x200D && x != 0xA9 && x != 0xAE) return false
            if (x in 0x3000..0x9FFF || x in 0xFF00..0xFFEF || x in 0xAC00..0xD7A3) return false
        }
        return true
    }

    /** 難度文字 → 倍率 */
    fun level(s: String): Double? = when {
        Regex("簡單|容易|輕鬆|休閒|easy", RegexOption.IGNORE_CASE).containsMatchIn(s) -> 0.75
        Regex("困難|硬派|地獄|高難|很難|hard", RegexOption.IGNORE_CASE).containsMatchIn(s) -> 1.35
        Regex("普通|一般|適中|normal", RegexOption.IGNORE_CASE).containsMatchIn(s) -> 1.0
        else -> null
    }

    /** 玩家直接說「太難了／難一點」：回傳新的倍率；不是在講難度就回傳 null */
    fun levelFromRequest(request: String, old: Double): Double? {
        val easier = Regex("太難|簡單一?點|容易一?點|輕鬆一?點|打不過|過不了|好難|太硬|降低難度|難度.{0,3}(低|降)").containsMatchIn(request)
        val harder = Regex("太簡單|太容易|難一?點|更難|硬一?點|沒挑戰|提高難度|難度.{0,3}(高|升)").containsMatchIn(request)
        return when {
            easier && !harder -> (old - 0.3).coerceAtLeast(0.5)
            harder && !easier -> (old + 0.3).coerceAtMost(2.0)
            else -> null
        }
    }

    private fun ascii(s: String) = s.filter { it.code in 32..126 }.trim().trim('"', '\'', '(', ')', '.').trim()

    /** 把模型的回答套到設定上；寫壞的行直接略過 */
    fun apply(cur: JSONObject, plan: Plan, reply: String): Result {
        val cfg = copy(cur)
        var changed = 0
        var artN = 0
        val art = cfg.optJSONObject("art") ?: JSONObject()
        val byNo = plan.slots.associateBy { it.no }
        val artKeys = plan.arts.map { it.key }.toSet()
        for (raw in reply.lines()) {
            val line = raw.trim().trimStart('-', '*', '•', '`', '>', ' ').trim()
            val m = LINE.find(line) ?: continue
            val tag = m.groupValues[1].uppercase()
            val parts = m.groupValues[2].split('|', '｜').map { it.trim() }
            val first = parts.getOrElse(0) { "" }
            when (tag) {
                "T" -> clean(first, false).takeIf { it.isNotEmpty() }?.let { if (it != cfg.optString("title")) changed++; cfg.put("title", it.take(16)) }
                "S" -> clean(first, true).takeIf { it.isNotEmpty() }?.let { cfg.put("subtitle", it.take(30)) }
                "Y" -> clean(first, true).takeIf { it.isNotEmpty() }?.let { cfg.put("story", it.take(140)) }
                "D" -> level(first)?.let { cfg.put("difficulty", it) }
                "A" -> {
                    val desc = ascii(parts.getOrElse(1) { "" })
                    if (first in artKeys && desc.count { it.isLetter() } >= 8) {
                        if (art.optString(first) != desc.take(160)) artN++
                        art.put(first, desc.take(160))
                    }
                }
                else -> {
                    val s = byNo[tag.toIntOrNull() ?: -1] ?: continue
                    var a = clean(first, s.text)
                    var e = parts.getOrElse(1) { "" }
                    // 模型沒用「|」隔開，把 emoji 直接接在名稱後面：拆開
                    if (s.emojiPath != null && !isEmoji(e)) TAIL_EMOJI.find(a)?.let { m2 ->
                        if (isEmoji(m2.groupValues[2]) && m2.groupValues[1].isNotBlank()) { a = m2.groupValues[1].trim(); e = m2.groupValues[2] }
                    }
                    if (a.isEmpty() || a.length > (if (s.text) 80 else 24)) continue
                    if (get(cfg, s.path) != a) changed++
                    set(cfg, s.path, if (s.text) a else a.take(16))
                    if (s.emojiPath != null && isEmoji(e)) set(cfg, s.emojiPath, e)
                }
            }
        }
        if (art.length() > 0) cfg.put("art", art)
        return Result(cfg, changed, artN)
    }

    /** 照難度倍率調整敵人（每次都從預設值算，改幾次都不會越改越歪） */
    fun applyDifficulty(def: JSONObject, cfg: JSONObject) {
        val f = cfg.optDouble("difficulty", 1.0).let { if (it.isNaN()) 1.0 else it.coerceIn(0.5, 2.0) }
        fun num(d: JSONObject, k: String, mul: Double): Any? {
            val o = d.opt(k) as? Number ?: return null
            val v = o.toDouble() * mul
            return if (o is Int || o is Long) Math.max(1L, Math.round(v)) else Math.round(v * 100.0) / 100.0
        }
        fun scale(d: JSONObject?, c: JSONObject?) {
            if (d == null || c == null) return
            for (k in listOf("hp", "atk", "attack", "damage")) num(d, k, f)?.let { c.put(k, it) }
            num(d, "speed", 1.0 + (f - 1.0) * 0.35)?.let { c.put("speed", it) }
        }
        for (k in listOf("enemies", "boss", "bosses")) {
            val d = def.opt(k)
            val c = cfg.opt(k)
            if (d is JSONObject && c is JSONObject) scale(d, c)
            if (d is JSONArray && c is JSONArray) for (i in 0 until minOf(d.length(), c.length())) scale(d.optJSONObject(i), c.optJSONObject(i))
        }
    }

    /** 做好之後給玩家看的一行摘要 */
    fun summary(cfg: JSONObject, plan: Plan): String {
        val names = plan.slots.filter { !it.text }.take(8).mapNotNull { s ->
            val n = get(cfg, s.path) as? String ?: return@mapNotNull null
            val e = s.emojiPath?.let { get(cfg, it) as? String } ?: ""
            (e + n).takeIf { it.isNotBlank() }
        }
        val story = cfg.optString("story")
        return buildString {
            if (story.isNotBlank()) append("📖 ").append(story).append('\n')
            if (names.isNotEmpty()) append("登場：").append(names.joinToString("、")).append('\n')
        }
    }
}
