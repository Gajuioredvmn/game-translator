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

    /** 選寫程式的模型：大腦本身就是大模型就直接用它（避免兩個大模型擠爆記憶體） */
    private fun pickLlama(ctx: Context, onStage: (String) -> Unit): Pair<Llama, AiModel> {
        val big = listOf(AiModel.GPTOSS, AiModel.GEMMA26)
        Assistant.brain?.let { b -> if (b.model in big) b.llamaOrNull()?.let { return it to b.model } }
        // 自動切換開著：直接叫「難題大腦」換成會寫程式的那個（不會同時載兩個大模型）
        if (Prefs.dualActive(ctx) && big.any { ModelStore.isReady(ctx, it) }) {
            if (Assistant.smart?.model !in big) onStage("🎮 換成會寫程式的模型（約半分鐘）…")
            Assistant.smartBrain(ctx, "寫程式")?.let { s -> if (s.model in big) s.llamaOrNull()?.let { return it to s.model } }
        }
        val m = listOf(AiModel.GPTOSS, AiModel.GEMMA26).firstOrNull { ModelStore.isReady(ctx, it) }
            ?: throw IllegalStateException("做遊戲要用會寫程式的模型：請先到「設定 → 模型管理」下載「GPT-OSS 20B」（最會寫程式）或「Gemma 4 26B」")
        coder?.let { if (coderModel == m) return it to m }
        unload()
        onStage("🎮 第一次要載入寫程式的模型（約半分鐘）…")
        // 騰出記憶體：畫圖引擎、照片工具、冒險模型、雙模型的 12B 都先關掉
        runCatching { NpuDream.stop() }
        runCatching { PhotoTools.release() }
        runCatching { Adventure.unloadWayfarer() }
        Assistant.smart?.let { s -> Assistant.smart = null; runCatching { s.close() } }
        System.gc()
        val l = Llama.load(m.file(ctx).absolutePath, null, 8192)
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
        "- Keep it compact (about 150-300 lines) and make sure there are no bugs: every variable defined, the game loop uses requestAnimationFrame.\n" +
        "- Output ONLY the code inside one ```html code block, no explanation."

    /** 在 AI 執行緒呼叫：做新遊戲或改目前的遊戲，回傳存好的檔案 */
    fun build(ctx: Context, request: String, modify: Boolean, onStage: (String) -> Unit): File {
        val (l, m) = pickLlama(ctx, onStage)
        val sys = (if (m == AiModel.GPTOSS) "Reasoning: low\n" else "") + SYSTEM
        val old = if (modify) last(ctx)?.readText() else null
        val user = if (old != null)
            "Here is the current game:\n```html\n$old\n```\n\nThe player asks for this change (in Chinese): $request\n" +
                "Apply the change, fix any bugs you notice, and return the COMPLETE updated HTML file."
        else "Make this game (request in Chinese): $request"
        onStage(if (modify) "🛠️ 改遊戲中…" else "🎮 寫遊戲中…")
        running = l
        val out = try {
            l.write(sys, user, 6000, 0.4f) { p ->
                val code = Brain.stripThink(p)
                onStage(if (code.isBlank()) "🤔 先想想怎麼做…" else
                    (if (modify) "🛠️ 改遊戲中… 已寫 " else "🎮 寫遊戲中… 已寫 ") + code.count { it == '\n' } + " 行（大約要 2～5 分鐘）")
            }
        } finally { running = null }
        val html = extract(Brain.stripThink(out))
            ?: throw IllegalStateException(if (old != null) "遊戲程式太長，改不動了。可以說「做一個新的…」重新做一個簡單一點的" else "沒寫出完整的遊戲程式，再說一次試試（可以把遊戲說得簡單一點）")
        val title = Regex("<title>(.*?)</title>", RegexOption.IGNORE_CASE).find(html)?.groupValues?.get(1)?.trim()
            ?.replace(Regex("[\\\\/:*?\"<>|]"), "")?.take(20)?.ifEmpty { null } ?: "小遊戲"
        val f = File(dir(ctx), "${title}_${System.currentTimeMillis()}.html")
        f.writeText(html)
        sp(ctx).edit().putString("last", f.absolutePath).apply()
        editing = true
        return f
    }

    /** 從模型的回答抓出 HTML */
    private fun extract(s: String): String? {
        Regex("```(?:html)?\\s*\\n([\\s\\S]*?)```", RegexOption.IGNORE_CASE).find(s)?.groupValues?.get(1)?.let { c ->
            if (c.contains("<script", true)) return c.trim()
        }
        val a = Regex("<!DOCTYPE html|<html", RegexOption.IGNORE_CASE).find(s)?.range?.first ?: return null
        val e = s.lastIndexOf("</html>", ignoreCase = true)
        val c = if (e > a) s.substring(a, e + 7) else s.substring(a)
        return c.trim().takeIf { it.contains("<script", true) && (e > a || it.contains("</script>", true)) }
    }

    fun titleOf(f: File) = f.name.substringBeforeLast('_')
}
