package com.gtrans.assistant

import android.content.Context
import android.content.Intent
import java.io.File

/**
 * 做小遊戲（全部離線）：
 * - 「幫我做一個打磚塊」→ 用 GPT-OSS（沒有就用 Gemma 26B）寫成一個 HTML 檔
 * - 做完直接打開玩；接著說「球太快」「加音效」就改同一個遊戲
 * - 「玩遊戲」再打開最近做的遊戲；「不改了」結束修改
 */
object GameMaker {
    enum class Kind { MAKE, MODIFY, PLAY, END }

    private val MAKE = Regex("(做|寫|製作|設計|弄|開發|生成?|來)(一個|一款|個|款)?.{0,12}(小遊戲|遊戲)|(小遊戲|遊戲).{0,3}(做|寫)(一個|個|一款)")
    private val NOT_MAKE = Regex("文字冒險|冒險|角色扮演|跑團")
    private val MOD = Regex("改|調|加|減|太快|太慢|太難|太簡單|太小|太大|換|變|修|壞|bug|不能|沒反應|錯誤|顏色|音效|聲音|難度|分數|關卡|速度|按鈕|操作|背景|角色|敵人|生命|血", RegexOption.IGNORE_CASE)
    private val NOT_MOD = Regex("提醒|行事曆|鬧鐘|簡訊|LINE|line|電話|打給|音量|螢幕|黑屏|筆記|記住")
    private val PLAY = Regex("^(玩|開|打開|開始玩|再玩|繼續玩|玩一下)(剛剛的|剛才的|那個)?(小遊戲|遊戲|它)?[。！!]?$")
    private val END = Regex("^(不改了|不用改了|這樣就好|做好了|完成了|結束做遊戲|不做了)[。！!]?$")

    /** 剛做完遊戲：接下來說「改…」都算改這個遊戲 */
    @Volatile var editing = false

    @Volatile private var coder: Llama? = null
    @Volatile private var coderModel: AiModel? = null
    @Volatile private var running: Llama? = null

    private fun sp(ctx: Context) = ctx.getSharedPreferences("game_maker", Context.MODE_PRIVATE)
    fun dir(ctx: Context) = File(ctx.filesDir, "games").also { it.mkdirs() }
    fun last(ctx: Context): File? = sp(ctx).getString("last", null)?.let { File(it) }?.takeIf { it.exists() }

    fun detect(ctx: Context, text: String): Kind? {
        val t = text.trim()
        if (END.matches(t) && editing) return Kind.END
        if (PLAY.matches(t) && last(ctx) != null) return Kind.PLAY
        if (MAKE.containsMatchIn(t) && !NOT_MAKE.containsMatchIn(t)) return Kind.MAKE
        if (editing && last(ctx) != null && t.length <= 80 && MOD.containsMatchIn(t) && !NOT_MOD.containsMatchIn(t)) return Kind.MODIFY
        return null
    }

    fun play(ctx: Context, f: File? = last(ctx)) {
        if (f == null) return
        ctx.startActivity(Intent(ctx, GameActivity::class.java).putExtra("path", f.absolutePath)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun cancel() { runCatching { running?.cancel() } }

    fun unload() { runCatching { coder?.close() }; coder = null; coderModel = null }

    /** 寫程式的模型，越前面越會寫 */
    private val CODERS = listOf(AiModel.NORTHCODE, AiModel.GPTOSS, AiModel.GEMMA26)

    /** 選寫程式的模型（一次只留一個大模型在記憶體） */
    private fun pickLlama(ctx: Context, onStage: (String) -> Unit): Pair<Llama, AiModel> {
        val m = CODERS.firstOrNull { ModelStore.isReady(ctx, it) }
            ?: throw IllegalStateException("做遊戲要用會寫程式的模型：請先到「設定 → 模型管理」下載「North Mini Code」（最會寫程式）或「GPT-OSS 20B」")
        coder?.let { if (coderModel == m) return it to m }
        // 大腦本身就是這個模型：直接用（避免兩份大模型擠爆記憶體）
        Assistant.brain?.let { b -> if (b.model == m) b.llamaOrNull()?.let { return it to m } }
        Assistant.brain?.let { b -> if (b.model in CODERS) b.llamaOrNull()?.let { return it to b.model } }
        unload()
        onStage("🎮 載入寫程式的模型（約半分鐘）…")
        // 騰出記憶體：畫圖引擎、照片工具、冒險模型、難題大腦都先關掉
        runCatching { NpuDream.stop() }
        runCatching { PhotoTools.release() }
        runCatching { Adventure.unloadWayfarer() }
        Assistant.smart?.let { s -> Assistant.smart = null; runCatching { s.close() } }
        System.gc()
        // 遊戲程式長，給它比較大的記憶（16K）
        val l = Llama.load(m.file(ctx).absolutePath, null, 16384)
        coder = l; coderModel = m
        return l to m
    }

    private const val SYSTEM = "You are an expert HTML5 mobile game developer. Write ONE complete, self-contained HTML file " +
        "(inline CSS and JavaScript in the same file). Rules:\n" +
        "- No external files, libraries, fonts, images or network requests. Draw with <canvas> shapes or emoji.\n" +
        "- Made for a phone held in portrait: fill the whole screen, no scrolling, touch controls (tap / swipe / on-screen buttons). " +
        "Use touchstart/touchmove/touchend with preventDefault, and also support mouse.\n" +
        "- Show the score, a clear game-over screen and a restart button. Simple sound effects with the Web Audio API are welcome.\n" +
        "- All on-screen text in Traditional Chinese (Taiwan). Put a short Chinese game name in <title>.\n" +
        "- Make it a complete, polished game with real depth when asked (levels, enemies, upgrades, menus, saving high scores in localStorage). " +
        "Organize the code cleanly (classes / sections). Make sure there are no bugs: every variable defined, the game loop uses requestAnimationFrame.\n" +
        "- Output ONLY the code inside one ```html code block, no explanation."

    private const val PATCH_RULES = "Return ONLY edit blocks in this exact format (one block per change, as many as needed):\n" +
        "<<<<<<< SEARCH\n(exact lines copied from the current file, enough to be unique)\n=======\n(the new lines)\n>>>>>>> REPLACE\n" +
        "Do not output the whole file. Do not explain."

    /** 去掉思考過程和特殊符號，只留正式回答 */
    private fun clean(s0: String): String {
        var s = Brain.stripThink(s0)
        listOf("<|END_THINKING|>", "<|END_OF_THINKING|>", "</think>").forEach { t ->
            val k = s.lastIndexOf(t); if (k >= 0) s = s.substring(k + t.length)
        }
        if (s.contains("<|START_THINKING|>")) return ""   // 還在想
        return s.replace(Regex("<\\|[A-Za-z_0-9]+\\|>"), "")
    }

    /** 在 AI 執行緒呼叫：做新遊戲或改目前的遊戲，回傳存好的檔案 */
    fun build(ctx: Context, request: String, modify: Boolean, onStage: (String) -> Unit): File {
        val (l, m) = pickLlama(ctx, onStage)
        val sys = (if (m == AiModel.GPTOSS) "Reasoning: low\n" else "") + SYSTEM
        val oldFile = if (modify) last(ctx) else null
        val old = oldFile?.readText()
        val tag = if (modify) "🛠️ 改遊戲中…" else "🎮 寫遊戲中…"
        fun gen(user: String, maxTok: Int): String {
            onStage(tag)
            running = l
            try {
                return clean(l.write(sys, user, maxTok, 0.4f) { p ->
                    val code = clean(p)
                    onStage(if (code.isBlank()) "🤔 先想想怎麼做…" else "$tag 已寫 ${code.count { it == '\n' }} 行（${m.label.substringBefore('（')}，大遊戲要十幾分鐘）")
                })
            } finally { running = null }
        }
        var html: String? = null
        if (old != null) {
            // 改遊戲：只寫要改的地方（快很多，遊戲再大也改得動）
            val out = runCatching { gen("Here is the current game file:\n```html\n$old\n```\n\nThe player asks for this change (in Chinese): $request\n" +
                "Apply the change and fix any bugs you notice.\n$PATCH_RULES", 6000) }.getOrNull()
            html = out?.let { applyPatches(old, it) }
            // 改不上去：遊戲不大的話整個重寫
            if (html == null && old.length < 14000) html = extract(gen("Here is the current game:\n```html\n$old\n```\n\nThe player asks for this change (in Chinese): $request\n" +
                "Apply the change, fix any bugs you notice, and return the COMPLETE updated HTML file.", 9000))
            if (html == null) throw IllegalStateException("這次沒改成功，換個說法再試一次（一次改一件事比較容易成功）")
        } else {
            html = extract(gen("Make this game (request in Chinese): $request", 12000))
                ?: throw IllegalStateException("沒寫出完整的遊戲程式，再說一次試試（可以先做簡單版，再一步一步說要加什麼）")
        }
        val title = Regex("<title>(.*?)</title>", RegexOption.IGNORE_CASE).find(html)?.groupValues?.get(1)?.trim()
            ?.replace(Regex("[\\\\/:*?\"<>|]"), "")?.take(20)?.ifEmpty { null } ?: "小遊戲"
        val f = File(dir(ctx), "${title}_${System.currentTimeMillis()}.html")
        f.writeText(html)
        sp(ctx).edit().putString("last", f.absolutePath).apply()
        editing = true
        return f
    }

    /** 套用「SEARCH／REPLACE」修改；一個都沒套上就回傳 null */
    private fun applyPatches(old: String, out: String): String? {
        val re = Regex("<{5,}\\s*SEARCH\\s*\\n([\\s\\S]*?)\\n={5,}\\s*\\n([\\s\\S]*?)\\n?>{5,}\\s*REPLACE")
        var cur = old; var ok = 0
        for (mt in re.findAll(out)) {
            val find = mt.groupValues[1]; val repl = mt.groupValues[2]
            if (find.isBlank()) continue
            val i = cur.indexOf(find)
            if (i >= 0) { cur = cur.substring(0, i) + repl + cur.substring(i + find.length); ok++; continue }
            // 空白不一樣也試著對上（每行去頭尾空白比對）
            val lines = cur.split('\n'); val fl = find.trim().split('\n').map { it.trim() }
            var hit = -1
            for (s in 0..lines.size - fl.size) if (fl.indices.all { lines[s + it].trim() == fl[it] }) { hit = s; break }
            if (hit >= 0) { cur = (lines.take(hit) + repl.split('\n') + lines.drop(hit + fl.size)).joinToString("\n"); ok++ }
        }
        return if (ok > 0 && cur.contains("<script", true)) cur else null
    }

    /** 從模型的回答抓出 HTML */
    private fun extract(s: String): String? {
        Regex("```(?:html)?\\s*\\n([\\s\\S]*?)```", RegexOption.IGNORE_CASE).findAll(s).map { it.groupValues[1] }
            .lastOrNull { it.contains("<script", true) }?.let { return it.trim() }
        val a = Regex("<!DOCTYPE html|<html", RegexOption.IGNORE_CASE).find(s)?.range?.first ?: return null
        val e = s.lastIndexOf("</html>", ignoreCase = true)
        val c = if (e > a) s.substring(a, e + 7) else s.substring(a)
        return c.trim().takeIf { it.contains("<script", true) && (e > a || it.contains("</script>", true)) }
    }

    fun titleOf(f: File) = f.name.substringBeforeLast('_')
}
