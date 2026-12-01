package com.gtrans.assistant

import android.content.Context

/**
 * 文字冒險：AI 當遊戲主持人，玩家打字或用說的決定下一步；換場景時自動畫插圖（有 NPU 畫圖模型時）。
 * 說「開始冒險」「玩文字冒險 武俠」開始，「結束冒險」結束。
 */
object Adventure {
    private fun sp(ctx: Context) = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)

    /** 進行中的題材；null = 沒在玩 */
    fun theme(ctx: Context): String? = sp(ctx).getString("adv_theme", null)
    fun active(ctx: Context) = theme(ctx) != null

    private val START = Regex("(開始|玩|來|想|要|帶我|陪我|一起).{0,6}(文字冒險|冒險遊戲|冒險|文字遊戲|角色扮演|跑團)|(wayfarer|hermes).{0,6}(玩|冒險|主持)", RegexOption.IGNORE_CASE)
    private val END = Regex("(結束|停止|退出|不玩|離開|關掉|中止|別玩)(了)?.{0,3}(冒險|遊戲)|^(不玩了|結束|停|離開)$")

    /** 開始或結束冒險的指令。回傳 null = 不是；否則 first = 要交給 AI 的話（null 表示不用問 AI），second = 要顯示的話 */
    fun command(ctx: Context, raw: String): Pair<String?, String>? {
        val text = raw.trim()
        if (active(ctx) && END.containsMatchIn(text)) {
            cancel()
            sp(ctx).edit().remove("adv_theme").apply()
            Assistant.newConversation()
            Assistant.worker.execute { unloadWayfarer() }
            return null to "🎲 冒險結束，回到一般助理模式"
        }
        val m = START.find(text) ?: return null
        var rest = text.substring(m.range.last + 1).replace(Regex("^[，,：:\\s吧啦]+"), "").trim()
        // 「…玩的嗎？」「…吧」這種語助詞不算題材
        if (rest.replace(Regex("[的嗎吧呢啊啦耶喔哦嘛好了？?！!。，,\\s]"), "").length < 2) rest = ""
        val theme = rest.ifEmpty { "由你決定一個有趣的題材" }
        sp(ctx).edit().putString("adv_theme", theme).apply()
        Assistant.newConversation()
        return "（遊戲開始。題材：$theme。請先用兩三句介紹世界觀與我的身分，再描述開場場景，最後給選項）" to
            "🎲 文字冒險開始（題材：$theme）。說「結束冒險」可以停"
    }

    // ---------- Wayfarer（英文冒險模型）＋自動翻譯 ----------

    /** 可以當冒險主持人的專用模型 */
    val GMS = listOf(AiModel.WAYFARER, AiModel.MUSE, AiModel.HERMES4)

    /** 選的主持人：null = 用平常的大腦（Gemma） */
    fun gm(ctx: Context): AiModel? {
        val id = sp(ctx).getString("adv_gm", null)
        if (id == "brain") return null
        GMS.firstOrNull { it.id == id && ModelStore.isReady(ctx, it) }?.let { return it }
        return GMS.firstOrNull { ModelStore.isReady(ctx, it) }
    }
    fun setGm(ctx: Context, m: AiModel?) = sp(ctx).edit().putString("adv_gm", m?.id ?: "brain").apply()

    /** 冒險中而且有專用主持人模型 */
    fun useWayfarer(ctx: Context) = active(ctx) && gm(ctx) != null

    private var wf: Llama? = null
    private var wfModel: AiModel? = null
    private var turns = 0
    private val main = android.os.Handler(android.os.Looper.getMainLooper())

    private const val WF_SYSTEM = "You are the narrator of an interactive text adventure. The player's actions are given after \">\". " +
        "Describe what happens next in vivid second person (\"you\"), 3-6 sentences, with real danger and consequences; the player can fail or die. " +
        "Never act or speak for the player. Keep it free of sexual content."

    /** 中止正在寫的劇情 */
    fun cancel() { runCatching { wf?.cancel() } }

    fun unloadWayfarer() { runCatching { wf?.close() }; wf = null; wfModel = null }

    private fun gmLlama(ctx: Context, m: AiModel, onStage: (String) -> Unit): Llama {
        if (wfModel != m) unloadWayfarer()
        return wf ?: run {
            onStage("🎲 第一次要載入冒險模型（約半分鐘）…")
            // 騰出記憶體：關掉 NPU 畫圖引擎、照片工具，和雙模型的 12B（冒險用不到）
            runCatching { NpuDream.stop() }
            runCatching { PhotoTools.release() }
            Assistant.smart?.let { s -> Assistant.smart = null; runCatching { s.close() } }
            System.gc()
            Llama.load(m.file(ctx).absolutePath, null, 4096).also { wf = it; wfModel = m }
        }
    }

    /** 中文主持人（Qwen 角色扮演、Hermes 4）：直接用中文玩，插圖照一般方式 */
    private fun chineseTurn(ctx: Context, m: AiModel, zh: String, starting: Boolean, onStage: (String) -> Unit): String {
        val w = gmLlama(ctx, m, onStage)
        if (starting) w.newChat()
        onStage("🎲 主持人寫劇情中…")
        val full = w.chat(systemPrompt(ctx), zh) { p -> onStage(Actions.split(p).first.ifEmpty { "…" }) }
        val (shown, acts) = Actions.split(full)
        val pics = acts.filter { it.optString("做") == "畫圖" }.take(1)
        val res = pics.map { a -> var r = ""; val l = java.util.concurrent.CountDownLatch(1); main.post { r = Actions.run(ctx, a); l.countDown() }; l.await(); r }
        return (shown.trim() + res.joinToString("") { "\n$it" }).trim()
    }

    /** 在 AI 執行緒呼叫：一回合冒險（中文進、中文出） */
    private fun wayfarerTurn(ctx: Context, zh: String, starting: Boolean, onStage: (String) -> Unit): String {
        val m = gm(ctx) ?: throw IllegalStateException("沒有冒險模型")
        if (m != AiModel.WAYFARER && m != AiModel.MUSE) return chineseTurn(ctx, m, zh, starting, onStage)
        val brain = Assistant.brain ?: throw IllegalStateException("模型還沒準備好")
        val w = gmLlama(ctx, m, onStage)
        if (starting) { w.newChat(); turns = 0 }
        onStage("🎲 翻譯你的行動…")
        val en = if (starting) {
            val t = brain.oneShot("Translate into English. Output only the translation.", theme(ctx) ?: "")
            "> Start a new adventure. Setting: $t. Introduce the world and who I am, then the opening scene."
        } else "> " + brain.oneShot("把玩家在文字冒險遊戲裡說的話翻成英文，用第二人稱「You ...」描述他的行動（例如「往左走」→「You go left.」）。只輸出翻譯。", zh)
        onStage("🎲 冒險模型寫劇情中…")
        val story = w.chat(WF_SYSTEM, en) { }.trim()
        turns++
        onStage("🎲 翻成中文…")
        val out = brain.oneShot("把這段英文冒險故事翻成自然、生動的台灣繁體中文，保留語氣和細節，不要刪減或加油添醋。" +
            "翻完後空一行，根據劇情列出 3 個玩家接下來可以做的簡短選項（1. 2. 3.），再加一句「也可以直接說你想做什麼」。只輸出這些。", story)
        // 開場和之後每 3 回合畫一張插圖
        if ((starting || turns % 3 == 0) && (NpuDream.anyReady(ctx) || ImageGen.isReady(ctx))) {
            val scene = story.split(Regex("(?<=[.!?])\\s+")).take(2).joinToString(" ").take(300)
            main.post { Painter.start(ctx, "$scene, fantasy art, cinematic lighting, highly detailed") }
        }
        return out
    }

    /** 給 App／語音用：在 AI 執行緒跑一回合，結果回到主執行緒 */
    fun turn(ctx: Context, zh: String, onStage: (String) -> Unit, onDone: (Result<String>) -> Unit) {
        val app = ctx.applicationContext
        val starting = zh.startsWith("（遊戲開始")
        Assistant.busy = true
        Assistant.worker.execute {
            val r = runCatching { wayfarerTurn(app, zh, starting) { s -> main.post { onStage(s) } } }
            main.post { Assistant.busy = false; onDone(r) }
        }
    }

    /** 冒險中的系統指令（取代一般助理的指令） */
    fun systemPrompt(ctx: Context): String {
        val canDraw = NpuDream.anyReady(ctx) || ImageGen.isReady(ctx)
        val sb = StringBuilder()
        sb.append("你現在是文字冒險遊戲的主持人（遊戲大師），玩家是使用者。題材：${theme(ctx)}\n")
        sb.append("規則：\n")
        sb.append("- 一律用台灣繁體中文。每回合先用 3～6 句生動描述玩家看到、聽到、遇到的事（第二人稱「你」），有畫面感、有懸念。\n")
        sb.append("- 結尾列出 3 個編號選項（1. 2. 3.），並提醒玩家也可以自由說想做什麼。\n")
        sb.append("- 玩家的選擇要真的有後果：可能成功、受傷、失敗甚至死亡；不要每次都讓玩家順利過關。死亡時描述結局並問要不要重來。\n")
        sb.append("- 記住玩家的狀態（生命、道具、同伴、任務），偶爾用一行【狀態】簡短列出。\n")
        sb.append("- 不要替玩家做決定，也不要一次推進太多劇情。\n")
        sb.append("- 不要寫色情內容。\n")
        if (canDraw) {
            sb.append("- 開場和每次換到新地點、遇到重要角色或怪物時，在回答最後加一行插圖動作：" +
                "<動作>{\"做\":\"畫圖\",\"提示詞\":\"英文、逗號分隔的畫面描述：場景、角色外觀、動作、光線、風格（例如 fantasy art, cinematic lighting）\"}</動作>。" +
                "同一個場景不要重複畫。除了畫圖，不要寫任何其他動作。\n")
        } else {
            sb.append("- 不要寫任何 <動作>。\n")
        }
        sb.append("- 玩家說「結束冒險」時遊戲會自動結束，你不用處理。\n")
        return sb.toString()
    }
}
