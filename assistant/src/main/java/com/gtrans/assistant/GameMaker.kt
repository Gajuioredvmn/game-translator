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
    enum class Kind { MAKE, MODIFY, PLAY, END, INFO, HOWTO, GODOT, ANSWER, CANCEL, RESUME, ART }

    private val MAKE = Regex("(做|寫|製作|設計|弄|開發|生成?|來)(一個|一款|個|款)?.{0,12}(小遊戲|遊戲)|(小遊戲|遊戲).{0,3}(做|寫)(一個|個|一款)")
    private val NOT_MAKE = Regex("文字冒險|冒險|角色扮演|跑團")
    private val MOD = Regex("進不去|卡住|打不開|沒有反應|按了|黑屏|當掉|不動|沒動|改|調|加|減|太快|太慢|太難|太簡單|太小|太大|換|變|修|壞|bug|不能|沒反應|錯誤|顏色|音效|聲音|難度|分數|關卡|速度|按鈕|操作|背景|角色|敵人|生命|血", RegexOption.IGNORE_CASE)
    private val NOT_MOD = Regex("提醒|行事曆|鬧鐘|簡訊|LINE|line|電話|打給|音量|螢幕|黑屏|筆記|記住")
    private val PLAY = Regex("^(玩|開|打開|開始玩|再玩|繼續玩|玩一下)(剛剛的|剛才的|那個)?(小遊戲|遊戲|它)?[。！!]?$")
    private val HOWTO = Regex("怎麼玩|如何玩|怎樣玩|要怎麼玩|玩法|怎麼操作|如何操作|操作方式|遊戲規則")
    private val END = Regex("^(不改了|不用改了|這樣就好|做好了|完成了|結束做遊戲|不做了)[。！!]?$")

    private val INFO = Regex("(可以|能|會|能不能|可不可以)(幫我)?(做|寫|製作|設計)(什麼|甚麼|哪些|哪種|那些)?(樣的|種)?(小)?遊戲")
    private val NAMES = Regex("雙截龍|打磚塊|貪吃蛇|俄羅斯方塊|小精靈|吃豆|太空侵略者|小蜜蜂|飛機大戰|射擊|跳躍|瑪利|馬力歐|flappy|2048|踩地雷|五子棋|井字|象棋|西洋棋|賽車|塔防|跑酷|消消樂|三消|接龍|撲克|21點|打地鼠|乒乓|桌球|彈珠|格鬥|快打|拳皇|RPG|迷宮|釣魚|節奏|音遊", RegexOption.IGNORE_CASE)
    private val FOLLOW = Regex("^(那|那麼|改|換)?(做|來)?(個|一個)?(.{1,14}?)(遊戲)?(呢|吧|好了|可以嗎|行嗎|也可以嗎|也行嗎)[？?。！!]?$")
    /** 剛聊到做遊戲：短短一句「打磚塊呢」也算要做 */
    @Volatile private var talkUntil = 0L
    /** 用在 INFO：說明可以做什麼 */
    const val INFO_TEXT = "🎮 我可以幫你做手機上玩的遊戲（完全離線）。\n" +
        "這 11 種有做好、測過的完整遊戲，說出類型和想要的主題，一兩分鐘就做好（我負責照你的主題取名字、寫故事、配圖）：" +
        "塔防、彈幕射擊、割草生存、橫版動作（像雙截龍）、橫向跳躍（像瑪利歐）、消除益智、跑酷、第一人稱射擊（像毀滅戰士）、武俠 RPG、戰棋、大富翁。" +
        "例如「幫我做一個忍者主題的塔防」。做好之後可以說「改成太空主題」「主角換成貓」「難一點」「重新畫圖」。\n" +
        "其他類型（打磚塊、貪吃蛇…）會請寫程式的大模型從零寫，要幾分鐘，成功率比較低。\n" +
        "想要 Godot 版就說「用 Godot 做一個打磚塊」，會做成 Godot 4 專案存到「下載」資料夾。"
    /** 做好的遊戲要怎麼稱呼（給 FOLLOW 用） */
    var followName = ""

    /** 剛做完遊戲：接下來說「改…」都算改這個遊戲 */
    @Volatile var editing = false

    @Volatile private var coder: Llama? = null
    @Volatile private var coderModel: AiModel? = null
    @Volatile private var running: Llama? = null

    private fun sp(ctx: Context) = ctx.getSharedPreferences("game_maker", Context.MODE_PRIVATE)
    fun dir(ctx: Context) = File(ctx.filesDir, "games").also { it.mkdirs() }
    fun last(ctx: Context): File? = sp(ctx).getString("last", null)?.let { File(it) }?.takeIf { it.exists() }

    // ---------- 做之前先問 ----------
    class Pending(val req: String, val godot: Boolean, val t: Long)
    @Volatile var pending: Pending? = null
    private val SKIP = Regex("直接做|隨便|你決定|都可以|不用問|快點做")

    /** 說得太簡單就先問設計問題；有問就回傳要顯示的問題 */
    fun askFirst(text: String, godot: Boolean): String? {
        if (text.length >= 30 || SKIP.containsMatchIn(text)) return null
        pending = Pending(text, godot, System.currentTimeMillis())
        return "🎮 開始做之前，先問你幾個問題（可以一次回答，或說「直接做」讓我決定）：\n" +
            "1️⃣ 畫風？可愛卡通／像素復古／動漫／寫實\n" +
            "2️⃣ 主角是誰？例如太空戰機、忍者、貓咪\n" +
            "3️⃣ 操作方式？拖曳／點擊／虛擬搖桿加按鈕／滑動\n" +
            "4️⃣ 難度？輕鬆／普通／硬派\n" +
            "5️⃣ 想要哪些特色？例如升級商店、道具、魔王戰、多關卡、連擊、劇情\n" +
            "（說「不做了」取消）"
    }
    const val ASK_VOICE = "開始做之前想問你：畫風、主角、操作方式、難度、還有想要的特色。可以一次說完，或說直接做。"

    /** 收到回答：組成完整的需求 */
    fun takeAnswer(text: String): Pair<String, Boolean>? {
        val p = pending ?: return null
        pending = null
        val extra = if (SKIP.containsMatchIn(text)) "（玩家請你自己決定：選最好玩、最有特色的設計）" else "\n玩家的設計選擇：$text"
        return (p.req + extra) to p.godot
    }

    fun detect(ctx: Context, text: String): Kind? {
        val t = text.trim()
        val now = System.currentTimeMillis()
        if (last(ctx) != null && Regex("^(重新畫圖|補畫圖|重畫圖片|重新畫|補圖|重新配圖)[。！!]?$").matches(t)) return Kind.ART
        if (unfinished(ctx) != null) {
            if (Regex("^(繼續做|接著做|繼續寫|繼續|接著寫|繼續做遊戲)[。！!]?$").matches(t)) return Kind.RESUME
            if (Regex("^(不做了|放棄|取消|算了)[。！!]?$").matches(t)) { clearProgress(ctx); return Kind.CANCEL }
        }
        pending?.let { p ->
            if (now - p.t > 15 * 60_000L) pending = null
            else return if (Regex("^(不做了|取消|算了|不要了)").containsMatchIn(t)) Kind.CANCEL else Kind.ANSWER
        }
        if (END.matches(t) && editing) return Kind.END
        if (PLAY.matches(t) && last(ctx) != null) return Kind.PLAY
        if (HOWTO.containsMatchIn(t) && t.length <= 20 && last(ctx) != null && !Regex("文字冒險|冒險").containsMatchIn(t)) return Kind.HOWTO
        if (NOT_MAKE.containsMatchIn(t)) return null
        val gd = Regex("godot|戈多", RegexOption.IGNORE_CASE).containsMatchIn(t)
        if (gd && Regex("做|寫|製作|來|要|想|用").containsMatchIn(t) && !INFO.containsMatchIn(t)) { talkUntil = now + 300_000; return Kind.GODOT }
        if (INFO.containsMatchIn(t)) { talkUntil = now + 300_000; return Kind.INFO }
        if (MAKE.containsMatchIn(t)) { talkUntil = now + 300_000; return Kind.MAKE }
        // 「幫我做打磚塊」「我要雙截龍」：有做的意思＋遊戲名稱
        if (NAMES.containsMatchIn(t) && Regex("做|寫|製作|來|要|想").containsMatchIn(t)) { talkUntil = now + 300_000; return Kind.MAKE }
        // 剛聊到做遊戲：「打磚塊呢」「那貪吃蛇好了」
        if (now < talkUntil && !editing && t.length <= 18) FOLLOW.matchEntire(t)?.let { m ->
            followName = m.groupValues[4].trim(); talkUntil = now + 300_000; return Kind.MAKE
        }
        val recent = (last(ctx)?.lastModified() ?: 0L) > now - 3_600_000L
        if ((editing || recent) && last(ctx) != null && t.length <= 80 && MOD.containsMatchIn(t) && !NOT_MOD.containsMatchIn(t)) return Kind.MODIFY
        return null
    }

    fun play(ctx: Context, f: File? = last(ctx)) {
        if (f == null) return
        if (isGodot(f)) {
            // Godot 遊戲：打開 Godot 編輯器（專案 zip 已在「下載」資料夾）
            val i = ctx.packageManager.getLaunchIntentForPackage("org.godotengine.editor.v4")
            if (i != null) ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            else android.widget.Toast.makeText(ctx, "請先安裝 Godot 編輯器（Google Play 搜尋 Godot Editor 4）", android.widget.Toast.LENGTH_LONG).show()
            return
        }
        ctx.startActivity(Intent(ctx, GameActivity::class.java).putExtra("path", f.absolutePath)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** 使用者按了停止 */
    @Volatile private var cancelled = false
    fun cancel() { cancelled = true; runCatching { running?.cancel() } }

    fun unload() { runCatching { coder?.close() }; coder = null; coderModel = null }

    fun markCrash(ctx: Context, m: AiModel) = sp(ctx).edit().putInt("crash_${m.id}", crashes(ctx, m) + 1).apply()
    fun crashes(ctx: Context, m: AiModel) = sp(ctx).getInt("crash_${m.id}", 0)

    // ---------- 中斷後接著做 ----------
    private fun progFile(ctx: Context) = File(dir(ctx), "_progress.json")
    @Volatile private var lastSave = 0L
    private fun saveProgress(ctx: Context, req: String, godot: Boolean, partial: String) {
        val now = System.currentTimeMillis()
        if (now - lastSave < 3000) return
        lastSave = now
        runCatching { progFile(ctx).writeText(org.json.JSONObject().put("req", req).put("godot", godot).put("code", partial).put("t", now).toString()) }
    }
    fun clearProgress(ctx: Context) { runCatching { progFile(ctx).delete() } }
    /** 上次沒寫完的遊戲：(需求, 是否 Godot, 已寫的程式) */
    fun unfinished(ctx: Context): Triple<String, Boolean, String>? = runCatching {
        val f = progFile(ctx); if (!f.exists()) return null
        val o = org.json.JSONObject(f.readText())
        if (System.currentTimeMillis() - o.optLong("t") > 12 * 3600_000L) { f.delete(); return null }
        Triple(o.getString("req"), o.optBoolean("godot"), o.getString("code"))
    }.getOrNull()
    /** 開 App 時提醒用（同一次中斷只提醒一次） */
    fun unfinishedNote(ctx: Context): String? = unfinished(ctx)?.let { (req, _, code) ->
        val t = runCatching { org.json.JSONObject(progFile(ctx).readText()).optLong("t") }.getOrDefault(0L)
        if (sp(ctx).getLong("noted_t", 0L) == t) return null
        sp(ctx).edit().putLong("noted_t", t).apply()
        "🎮 上次做的遊戲（${req.lineSequence().first().take(20)}）寫到第 ${code.count { it == '\n' }} 行就中斷了。說「繼續做」會從斷掉的地方接著寫；說「不做了」放棄。"
    }

    /** 自動修正時引擎當掉：提醒，並且之後先不自動修（改成你說「修好它」才修） */
    fun fixNote(ctx: Context): String? {
        val p = sp(ctx).getString("fixing", null) ?: return null
        sp(ctx).edit().remove("fixing").remove("art_pending").putBoolean("skip_autofix", true).apply()
        val f = File(p).takeIf { it.exists() } ?: return null
        return "🎮「${titleOf(f)}」程式寫好了，但自動試玩修錯時 AI 引擎當掉。遊戲可能有錯：說「修好它」再修一次（之後改成你說了才修）。點這裡開始玩"
    }

    /** 畫圖時被關掉的遊戲：提醒（只提醒一次） */
    fun artNote(ctx: Context): String? {
        val p = sp(ctx).getString("art_pending", null) ?: return null
        sp(ctx).edit().remove("art_pending").putInt("art_crash", sp(ctx).getInt("art_crash", 0) + 1).apply()
        val f = File(p).takeIf { it.exists() } ?: return null
        return "🎮「${titleOf(f)}」程式已經做好了，是在畫圖片時被系統關掉（遊戲照樣能玩，圖先用 emoji 代替）。點這裡開始玩；說「重新畫圖」會再畫一次。"
    }

    /** 重新幫最近的遊戲畫圖 */
    fun redrawArt(ctx: Context, onStage: (String) -> Unit): File {
        val f = last(ctx) ?: throw IllegalStateException("還沒有做好的遊戲")
        if (isGodot(f)) throw IllegalStateException("Godot 遊戲目前不能配圖")
        if (!NpuDream.anyReady(ctx)) throw IllegalStateException("要先到「設定 → 模型管理」下載 NPU 畫圖模型")
        val app = ctx.applicationContext
        GameBuildService.start(app)
        working = true
        cancelled = false
        var ok = false
        try {
            runCatching { unload() }
            sp(ctx).edit().putString("art_pending", f.absolutePath).putInt("art_crash", 0).commit()
            makeArt(ctx, f, f.readText(), null, force = true) { st -> onStage(st); GameBuildService.update(app, st) }
            sp(ctx).edit().remove("art_pending").apply()
            ok = true
            return f
        } finally { working = false; GameBuildService.finish(app, if (ok) f else null, if (ok) null else "畫圖失敗") }
    }

    /** 做遊戲時暫時關掉了平常的大腦 */
    @Volatile private var closedBrain = false

    /** 做完遊戲：放掉寫程式的模型，把平常的大腦載回來 */
    private fun restoreBrain(ctx: Context) {
        if (!closedBrain && !Assistant.parked) return
        closedBrain = false
        unload()
        System.gc()
        Assistant.parked = false
        Assistant.load(ctx) { }
    }

    /** 寫程式的模型，越前面越會寫 */
    private val CODERS = listOf(AiModel.NORTHCODE, AiModel.GPTOSS, AiModel.GEMMA26)

    /** 選寫程式的模型（一次只留一個大模型在記憶體） */
    private fun pickLlama(ctx: Context, onStage: (String) -> Unit): Pair<Llama, AiModel> {
        // 之前的「這個模型會當掉」是用不準的線索記的（當掉的其實不一定是它）：全部清掉一次，之後只在確定是 llama 引擎當掉時才記
        if (!sp(ctx).getBoolean("reset_v3", false)) sp(ctx).edit().apply { CODERS.forEach { remove("crash_${it.id}") } }.putBoolean("reset_v3", true).apply()
        val ready = CODERS.filter { ModelStore.isReady(ctx, it) }
        // 在這支手機當過的模型排到最後
        val m = (ready.filter { crashes(ctx, it) == 0 } + ready.filter { crashes(ctx, it) > 0 }).firstOrNull()
            ?: throw IllegalStateException("做遊戲要用會寫程式的模型：請先到「設定 → 模型管理」下載「North Mini Code」（最會寫程式）或「GPT-OSS 20B」")
        coder?.let { if (coderModel == m) return it to m }
        // 大腦本身就是這個模型：直接用（避免兩份大模型擠爆記憶體）
        Assistant.brain?.let { b -> if (b.model == m) b.llamaOrNull()?.let { return it to m } }
        Assistant.brain?.let { b -> if (b.model in CODERS) b.llamaOrNull()?.let { return it to b.model } }
        unload()
        // 手機剩的記憶體不夠：提醒先關掉其他 App（不然寫到一半會被系統關掉）
        val mi = android.app.ActivityManager.MemoryInfo().also { ctx.getSystemService(android.app.ActivityManager::class.java).getMemoryInfo(it) }
        // 模型檔是對映讀取、用到才載入，實際只需要大約一半
        val needGb = m.file(ctx).length() / 1e9 * 0.5 + 2.0
        val freeGb = mi.availMem / 1e9
        if (freeGb < needGb) onStage("⚠️ 手機可用記憶體只剩 %.1f GB（這個模型要約 %.0f GB），建議先關掉其他 App 或遊戲，不然可能寫到一半被系統關掉…".format(freeGb, needGb))
        else onStage("🎮 載入寫程式的模型（約半分鐘）…")
        // 騰出記憶體：畫圖引擎、照片工具、冒險模型、難題大腦都先關掉
        runCatching { NpuDream.stop() }
        runCatching { PhotoTools.release() }
        runCatching { Adventure.unloadWayfarer() }
        // 語音朗讀、（沒在聽的話）語音辨識也先放掉
        runCatching { Kokoro.release() }
        runCatching { if (!Ear.isRunning()) Ear.release() }
        Assistant.smart?.let { s -> Assistant.smart = null; runCatching { s.close() } }
        // 平常的大腦（E4B 等）也先關掉，把記憶體全部讓給寫程式的模型；寫完再載回來
        // 這段時間不准別的地方（切回 App、語音服務）又把平常的大腦載回來，兩個模型疊在一起會擠爆記憶體
        Assistant.parked = true
        Assistant.brain?.let { b -> if (b.model !in CODERS) { Llama.crumb("做遊戲：先關掉平常的模型 ${b.model.id}"); Assistant.brain = null; runCatching { b.close() }; closedBrain = true } }
        System.gc()
        // 記憶 16K（遊戲程式長）
        val l = Llama.load(m.file(ctx).absolutePath, null, 16384)
        coder = l; coderModel = m
        return l to m
    }

    /** 網頁遊戲：一律用 App 內建的 GameKit（GK），模型只寫遊戲邏輯，畫面和手感由 GK 撐起來 */
    private val SYSTEM = """
You are a top mobile game developer. Write ONE complete HTML file for a polished portrait phone game.
A game engine called GK is ALREADY loaded on the page (do not write your own canvas setup, menus, sound or input code). Use it:

SCENES & LOOP
- GK.scene('name', { enter(arg){}, update(dt){}, draw(c){}, exit(){}, pausable:true }) ; GK.go('name', arg) switches scene (clears menus, HUD, particles, virtual buttons). Call GK.go('title') at the end of your script.
- GK.W, GK.H = screen size in CSS px (portrait). GK.t = seconds since start. c = 2D canvas context.
INPUT
- GK.pointer: {x, y, down, pressed (this frame), released}. GK.swipe() -> 'up'|'down'|'left'|'right'|null.
- const stick = GK.joystick('left') -> stick.x, stick.y in -1..1 (appears where the thumb touches).
- const btn = GK.vbutton('跳', 0.82, 0.85, 40, '#ff5a5a') -> btn.down / btn.pressed (fx, fy are 0..1 of the screen).
DRAWING
- GK.background('bg', ['#top','#bottom'], scrollY) full-screen background (uses generated art if present, else gradient + stars).
- GK.sprite('key', x, y, size, '🙂', {rot, flip, alpha, hurt}) draws a character centered at x,y (generated art if present, else the emoji).
- GK.text('文字', x, y, {size, color, align}) outlined game text. GK.bar(x, y, w, h, ratio, '#4ade80') health/progress bar. GK.roundRect(x,y,w,h,r,fill,stroke).
JUICE (use a lot!)
- GK.burst(x, y, {count, color, colors:[...], speed, life, size, gravity}) particles. GK.floatText(x, y, '+10', '#ffd34d'). GK.shake(power, time). GK.flash('#fff', 0.15). GK.tween(obj, {x:..}, 0.3, 'out'|'back'|'bounce', done).
- GK.sfx('click'|'hit'|'coin'|'jump'|'shoot'|'explode'|'powerup'|'hurt'|'lose'|'win'|'levelup'). GK.music(true/false).
UI
- GK.menu({title, subtitle, lines:['...'], buttons:[{text:'開始遊戲', onClick(){GK.go('play')}}, {text:'...', style:'blue'|'gold'|'red'|'gray', onClick(){}}], bg:'bg'}) styled popup; GK.hideMenu().
- GK.hud.set('分數', 120) top HUD chips (update every frame is fine). GK.toast('第 2 關！').
MATH & SAVE
- GK.rand(a,b), GK.randi(a,b), GK.pick(arr), GK.clamp, GK.lerp, GK.dist(a,b), GK.angle(a,b), GK.hit(a,b) (objects with x,y and r, or w,h centered).
- GK.save(k,v), GK.load(k,def), GK.best(score) -> {best, isNew}.
- Object lists: keep your own arrays (declare them with let at the top), or GK.add(obj,'enemy') / GK.group('enemy') / GK.remove(obj,'enemy').
- NEVER define your own GK object or stub (GK already exists and is complete). NEVER add <script src=...> (no libraries exist offline). ART descriptions must be in English. Do not draw outside scenes: all drawing happens in draw(c).

ART
- Declare at the top: const ART = {"bg": "<English description of the background scene>", "player": "<English description>", "enemy": "...", ...}; 2 to 6 keys (keys starting with bg are backgrounds, others single characters/objects). Use the same keys in GK.sprite / GK.background, always with an emoji fallback.

GAME DESIGN (it must NOT feel basic):
- Title scene: GK.menu with the Chinese game name, a subtitle, 3-4 how-to-play lines with emoji, and a 開始遊戲 button; animated background behind it.
- Play scene: pausable:true, HUD (score, lives/HP, level), at least 2 enemy/obstacle types, rising difficulty in waves or levels with GK.toast announcements, power-ups or upgrades or combos, satisfying feedback on every hit (burst + floatText + sfx + small shake).
- Game over scene: GK.menu showing score and best (GK.best), buttons 再玩一次 and 回標題.
- All text in Traditional Chinese (Taiwan). <title> = short Chinese game name. Also <meta name="description" content="玩法：<one Chinese sentence>">.
- Plain modern JavaScript in one <script> in <body>. Every variable declared. No external files or network.
- Output ONLY the code inside one ```html code block, no explanation.
""".trimIndent()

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

    private const val GODOT_SYSTEM = "You are an expert Godot 4 (GDScript 2.0) game developer. Write ONE complete script file main.gd " +
        "that is attached to the root Node2D of the only scene. Rules:\n" +
        "- Godot 4 syntax only (e.g. @onready, func _process(delta), Callable, signal.connect(...), TileMap-free). Never use Godot 3 syntax.\n" +
        "- No external assets: no images, sounds or other scenes. Build everything in code: draw with _draw() and queue_redraw(), " +
        "create Label/Button nodes with .new() and add_child(). Use randf()/randi() for randomness.\n" +
        "- Portrait phone screen 720x1280 (use get_viewport_rect().size). Touch controls: handle InputEventScreenTouch / InputEventScreenDrag " +
        "and also InputEventMouseButton / InputEventMouseMotion in _input(event).\n" +
        "- Title screen with how-to-play text and a 開始 button, score display, game-over screen with restart. " +
        "All on-screen text in Traditional Chinese (a CJK font is already set globally).\n" +
        "- Line 1: `# 遊戲名稱：<short Chinese name>`, line 2: `# 玩法：<one Chinese sentence>`, then `extends Node2D`.\n" +
        "- Make sure there are no errors: declare every variable with var, correct indentation with tabs.\n" +
        "- Output ONLY the code inside one ```gdscript code block, no explanation."

    fun isGodot(f: File?) = f?.extension == "gd"

    /** 有 NPU 畫圖模型時，請寫程式的模型列出要畫的圖 */
    private const val ART_RULE = ""


    // ---------- 遊戲執行時的錯誤（改遊戲時一起交給模型修） ----------
    private val errs = HashMap<String, MutableList<String>>()
    fun reportError(f: File, msg: String) = synchronized(errs) {
        val l = errs.getOrPut(f.absolutePath) { mutableListOf() }
        if (msg !in l && l.size < 6) l.add(msg.take(300))
    }
    fun errors(f: File?): List<String> = synchronized(errs) { f?.let { errs[it.absolutePath]?.toList() } ?: emptyList() }

    // ---------- 遊戲圖片（NPU 畫） ----------
    fun artFile(f: File) = File(f.path + ".art.json")

    /** 一個遊戲最多畫幾張圖 */
    private const val MAX_ART = 12

    /**
     * 讀出程式裡的 ART 清單，用 NPU 畫圖。之前畫過一樣描述的就沿用。
     * 角色的白底在遊戲裡自動挖掉（GameKit 做），這裡不再另外跑去背模型——少載入一個引擎，少一個會當掉的地方。
     */
    private fun makeArt(ctx: Context, f: File, code: String, prev: File?, force: Boolean = false, onStage: (String) -> Unit) {
        if (!NpuDream.anyReady(ctx)) return
        val body = Regex("const\\s+ART\\s*=\\s*(\\{[\\s\\S]*?\\})\\s*;").find(code)?.groupValues?.get(1) ?: return
        val want = runCatching { org.json.JSONObject(body) }.getOrNull() ?: return
        // 之前畫過的（同一個遊戲上次畫到一半、或改版前的）可以沿用
        fun readArt(x: File?) = x?.let { artFile(it) }?.takeIf { it.exists() }?.let { runCatching { org.json.JSONObject(it.readText()) }.getOrNull() }
        val keys = want.keys().asSequence().take(MAX_ART).toList()
        // 「重新畫圖」：圖都齊了就整組重畫；還缺圖（上次畫到一半）就只補缺的
        val have = readArt(f) ?: readArt(prev)
        val old = if (force && have != null && keys.all { k -> have.optJSONObject(k)?.optString("img").orEmpty().isNotEmpty() }) null else have
        val out = org.json.JSONObject()
        if (keys.isEmpty()) return
        fun save() = runCatching { artFile(f).writeText(out.toString()) }
        fun enc(b: android.graphics.Bitmap, bg: Boolean): String {
            val side = if (bg) 640 else 320
            val sc = minOf(1f, side.toFloat() / maxOf(b.width, b.height))
            val small = if (sc < 1f) android.graphics.Bitmap.createScaledBitmap(b, maxOf(1, (b.width * sc).toInt()), maxOf(1, (b.height * sc).toInt()), true) else b
            val bos = java.io.ByteArrayOutputStream()
            if (bg) small.compress(android.graphics.Bitmap.CompressFormat.JPEG, 82, bos) else small.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, bos)
            if (small !== b) small.recycle()
            return (if (bg) "data:image/jpeg;base64," else "data:image/png;base64,") + android.util.Base64.encodeToString(bos.toByteArray(), android.util.Base64.NO_WRAP)
        }
        // 寫程式的模型先關掉，讓出記憶體給畫圖
        if (coder != null) unload()
        var drew = 0
        keys.forEachIndexed { i, k ->
            val desc = want.optString(k).take(200)
            if (desc.isBlank() || cancelled) return@forEachIndexed
            val reuse = old?.optJSONObject(k)?.takeIf { it.optString("d") == desc && it.optString("img").isNotEmpty() }
            if (reuse != null) { out.put(k, reuse); save(); return@forEachIndexed }
            onStage("🎨 畫遊戲圖片 ${i + 1}/${keys.size}：$k" + if (drew == 0) "（第一張要先啟動畫圖引擎）" else "")
            Llama.crumb("做遊戲：畫圖 ${i + 1}/${keys.size}（$k）")
            val bg = k.startsWith("bg", true)
            val prompt = "2D game art, illustration, vibrant colors, $desc" +
                if (bg) ", game background scenery, no characters, no text" else ", single game sprite, full body, centered, plain white background, no text"
            runCatching {
                val b = NpuDream.generate(ctx, prompt, 20, light = true)
                val data = enc(b, bg)
                b.recycle()
                data
            }.onSuccess { out.put(k, org.json.JSONObject().put("d", desc).put("img", it).put("cut", true)); save(); drew++ }
                .onFailure { Llama.crumb("做遊戲：畫圖 $k 沒成功（${it.message?.take(40)}）") }
        }
        Llama.crumb("做遊戲：圖畫完了，關閉畫圖引擎")
        runCatching { NpuDream.stop() }
        if (out.length() > 0) save()
        Llama.crumb("做遊戲：畫圖結束")
    }

    /** 幫遊戲畫圖。畫到一半 App 被關掉的話下次開會提醒（遊戲本身照樣能玩）；連續兩次就先不自動畫 */
    private fun drawArt(ctx: Context, f: File, prev: File?, onStage: (String) -> Unit) {
        if (!NpuDream.anyReady(ctx)) return
        if (sp(ctx).getInt("art_crash", 0) >= 2) { onStage("（之前畫圖時 App 連續被關掉兩次，這次先不畫圖；說「重新畫圖」可以再試）"); return }
        sp(ctx).edit().putString("art_pending", f.absolutePath).commit()
        runCatching { makeArt(ctx, f, f.readText(), prev, false, onStage) }
        sp(ctx).edit().remove("art_pending").putInt("art_crash", 0).apply()
    }

    /** 試玩：在看不見的瀏覽器載入遊戲、按「開始」，回傳出現的錯誤（在 AI 執行緒呼叫） */
    fun selfTest(ctx: Context, f: File): List<String> {
        val found = java.util.Collections.synchronizedList(mutableListOf<String>())
        val done = java.util.concurrent.CountDownLatch(1)
        val h = android.os.Handler(android.os.Looper.getMainLooper())
        var wv: android.webkit.WebView? = null
        val click = "(function(){try{var all=[].slice.call(document.querySelectorAll('button,[onclick],.btn,a'));" +
            "var b=all.filter(function(x){return /開始|start|play|開玩/i.test((x.textContent||'')+' '+(x.id||''))})[0];" +
            "if(b){b.click();setTimeout(function(){var v=b.offsetParent!==null&&getComputedStyle(b).display!=='none'&&getComputedStyle(b).visibility!=='hidden';" +
            "var p=b.parentElement;while(v&&p&&p!==document.body){var cs=getComputedStyle(p);if(cs.display==='none'||cs.visibility==='hidden'||cs.opacity==='0'){v=false;}p=p.parentElement;}" +
            "if(v&&document.body.contains(b))AndroidGame.error('按了「'+(b.textContent||'').trim()+'」按鈕後，開始畫面沒有消失（按鈕沒有作用，遊戲沒有開始）');},1500);}" +
            "else{var c=document.querySelector('canvas');if(c){['pointerdown','pointerup','click'].forEach(function(t){c.dispatchEvent(new MouseEvent(t,{clientX:200,clientY:400,bubbles:true}))});}}" +
            "}catch(e){AndroidGame.error('測試時出錯：'+e.message)}})()"
        h.post {
            runCatching {
                val w = android.webkit.WebView(ctx.applicationContext)
                w.settings.javaScriptEnabled = true
                w.settings.domStorageEnabled = true
                w.settings.blockNetworkLoads = true
                w.measure(android.view.View.MeasureSpec.makeMeasureSpec(720, android.view.View.MeasureSpec.EXACTLY),
                    android.view.View.MeasureSpec.makeMeasureSpec(1280, android.view.View.MeasureSpec.EXACTLY))
                w.layout(0, 0, 720, 1280)
                w.addJavascriptInterface(object {
                    @android.webkit.JavascriptInterface fun error(m: String) { if (m !in found && found.size < 6) found.add(m.take(300)) }
                }, "AndroidGame")
                w.webViewClient = object : android.webkit.WebViewClient() {
                    var fired = false
                    override fun onPageFinished(v: android.webkit.WebView, url: String?) {
                        if (fired) return; fired = true
                        h.postDelayed({ v.evaluateJavascript(click, null) }, 1000)
                        h.postDelayed({ done.countDown() }, 4500)
                    }
                }
                w.loadDataWithBaseURL("about:blank", playableHtml(ctx, f), "text/html", "utf-8", null)
                wv = w
            }.onFailure { done.countDown() }
        }
        done.await(20, java.util.concurrent.TimeUnit.SECONDS)
        h.post { runCatching { wv?.destroy() } }
        return found.toList()
    }

    /** 給 WebView 或分享用：塞進圖片、按鈕修正、錯誤回報 */
    @Volatile private var kitCache: String? = null
    private fun kit(ctx: Context): String = kitCache ?: ctx.assets.open("gamekit.js").bufferedReader().use { it.readText() }.also { kitCache = it }

    /**
     * 修掉模型常犯、會讓遊戲整個打不開的錯：
     * - 自己又寫了一個假的 GK（蓋掉內建引擎）→ 刪掉
     * - 外部程式庫 <script src=http…>（離線載不到）→ 刪掉
     * - 忘了在最後 GK.go('title') 開始遊戲 → 補上
     */
    fun sanitize(html0: String): String {
        var html = html0.replace(Regex("<script[^>]+src=[\"']https?://[^>]*>\\s*</script>", RegexOption.IGNORE_CASE), "")
        while (true) {
            val m = Regex("(?:const|let|var)\\s+GK\\s*=\\s*\\{").find(html) ?: break
            var i = m.range.last; var depth = 0; var end = -1
            var q: Char? = null
            while (i < html.length) {
                val ch = html[i]
                if (q != null) { if (ch == '\\') i++ else if (ch == q) q = null }
                else when (ch) {
                    '"', '\'', '`' -> q = ch
                    '{' -> depth++
                    '}' -> { depth--; if (depth == 0) { end = i; break } }
                }
                i++
            }
            if (end < 0) break
            var e = end + 1
            while (e < html.length && (html[e] == ';' || html[e] == ' ')) e++
            html = html.substring(0, m.range.first) + "/* 已移除模型自己寫的 GK，改用內建引擎 */" + html.substring(e)
        }
        // 也不能把引擎的功能換掉（GK.scene = … 之類）
        html = html.replace(Regex("(?m)^\\s*GK\\s*=\\s*(?=\\{)"), "window.__fakeGK = ")
        // 保險：頁面載完還沒進任何場景，就自動進第一個場景（title 優先）
        val first = Regex("GK\\.scene\\(\\s*['\"]([^'\"]+)").findAll(html).map { it.groupValues[1] }.toList()
        val start = first.firstOrNull { it == "title" } ?: first.firstOrNull()
        val k = html.lastIndexOf("</script>", ignoreCase = true)
        if (start != null && k > 0) html = html.substring(0, k) +
            "\n;window.addEventListener('load',function(){setTimeout(function(){if(window.GK&&GK.current&&!GK.current())GK.go('$start');},50);});\n" + html.substring(k)
        return html
    }

    fun playableHtml(ctx: Context, f: File): String {
        val html = sanitize(f.readText())
        val art = artFile(f).takeIf { it.exists() }?.let { runCatching { org.json.JSONObject(it.readText()) }.getOrNull() }
        val data = org.json.JSONObject()
        art?.keys()?.forEach { k -> art.optJSONObject(k)?.optString("img")?.let { data.put(k, it) } }
        val head = "<script>window.ART_DATA=" + data.toString() + ";" +
            "window.addEventListener('touchend',function(e){setTimeout(function(){if(!e.defaultPrevented)return;var t=e.changedTouches&&e.changedTouches[0];if(!t)return;" +
            "var el=document.elementFromPoint(t.clientX,t.clientY);var b=el&&(el.closest?el.closest('button,a,[onclick]'):el);if(b&&b.click)b.click();},0);},true);" +
            "window.addEventListener('error',function(e){var m=(e.message||'error')+' (line '+(e.lineno||'?')+')';" +
            "if(window.AndroidGame)AndroidGame.error(m);var d=document.getElementById('__err');if(!d){d=document.createElement('div');d.id='__err';" +
            "d.style.cssText='position:fixed;left:0;right:0;bottom:0;background:rgba(180,0,0,.85);color:#fff;font:12px sans-serif;padding:6px;z-index:99999';" +
            "(document.body||document.documentElement).appendChild(d);}d.textContent='⚠️ 遊戲出錯：'+m+'（回聊天說「修好它」）';});</script>" +
            "<script>" + kit(ctx).replace("</script", "<\\/script") + "</script>"
        val i = html.indexOf("<head>", ignoreCase = true)
        return if (i >= 0) html.substring(0, i + 6) + head + html.substring(i + 6) else head + html
    }

    /** 在 AI 執行緒呼叫：做新遊戲或改目前的遊戲，回傳存好的檔案 */
    /** 接著做上次中斷的遊戲 */
    fun resume(ctx: Context, onStage: (String) -> Unit): File {
        val (req, godot, code) = unfinished(ctx) ?: throw IllegalStateException("沒有中斷的遊戲")
        return build(ctx, req, false, godot, code, onStage)
    }

    /** 這個程序裡正在做遊戲（畫面重開時用來判斷是不是真的被關掉） */
    @Volatile var working = false

    fun build(ctx: Context, request: String, modify: Boolean, godotNew: Boolean = false, resumeCode: String? = null, onStage: (String) -> Unit): File {
        working = true
        try { return build0(ctx, request, modify, godotNew, resumeCode, onStage) } finally { working = false }
    }

    private fun build0(ctx: Context, request: String, modify: Boolean, godotNew: Boolean, resumeCode: String?, onStage: (String) -> Unit): File {
        // 前景服務：切到別的 App、關螢幕也會繼續寫
        val app = ctx.applicationContext
        GameBuildService.start(app)
        var result: File? = null
        var err: String? = null
        lastSummary = ""
        cancelled = false
        var lastKey = ""
        var lastAt = 0L
        try {
            result = buildInner(ctx, request, modify, godotNew, resumeCode) { st ->
                onStage(st); GameBuildService.update(app, st)
                // 當掉時知道做到哪一步：階段有變、或隔一陣子就記一筆
                val key = st.take(8)
                val now = System.currentTimeMillis()
                if (key != lastKey || now - lastAt > 30_000L) { lastKey = key; lastAt = now; Llama.crumb("做遊戲：" + st.take(50)) }
            }
            clearProgress(app)
            return result
        } catch (e: Throwable) {
            err = e.message; throw e
        } finally {
            restoreBrain(ctx)
            Llama.crumb(if (err == null) "做遊戲結束（成功）" else "做遊戲結束（沒成功：${err.take(40)}）")
            GameBuildService.finish(app, result, err)
        }
    }

    // ---------- 遊戲範本：核心程式是事先寫好測過的，模型只填內容 ----------
    class Tpl(val id: String, val name: String, val keys: Regex, val howto: String, val artKeys: String)
    val TEMPLATES = listOf(
        Tpl("td", "塔防", Regex("塔防|tower ?defen[cs]e|守塔|防守遊戲|保衛戰|王國保衛", RegexOption.IGNORE_CASE), "點空位蓋塔、點塔升級或進階；下方三個技能危急時用；過關拿星星換天賦",
            "bg, boss_<boss id>"),
        Tpl("shmup", "彈幕射擊", Regex("射擊|雷電|打飛機|彈幕|飛機大戰|shmup|shoot.?em", RegexOption.IGNORE_CASE), "拖曳移動戰機，自動射擊，撿道具升級火力",
            "bg, player, boss, enemy_<enemy id>, item_<powerup id>"),
        Tpl("survivor", "割草生存", Regex("割草|倖存者|吸血鬼|survivor|生存遊戲|肉鴿生存", RegexOption.IGNORE_CASE), "拖曳移動，武器自動攻擊，撿寶石升級三選一",
            "bg, player, boss, enemy_<enemy id>"),
        Tpl("brawler", "橫版動作", Regex("橫版|橫向動作|雙截龍|快打|格鬥|清版|街頭|beat.?em|brawler", RegexOption.IGNORE_CASE), "左邊拖曳移動，按拳頭連段攻擊，集氣放必殺",
            "bg, player, boss, food, enemy_<enemy id>"),
        Tpl("platformer", "橫向跳躍", Regex("瑪利|馬力歐|跳躍|平台|platform|跳跳", RegexOption.IGNORE_CASE), "左右鍵移動、右下跳，踩敵人吃金幣衝到終點",
            "bg, player, goal, coin, powerup, enemy_<enemy id>"),
        Tpl("match3", "消除益智", Regex("消除|三消|消消|糖果|寶石|match.?3", RegexOption.IGNORE_CASE), "滑動交換相鄰的兩個，三個一樣連線就消除",
            "bg, bomb, rainbow, tile_<tile id>"),
        Tpl("runner", "跑酷", Regex("跑酷|地鐵|酷跑|無限奔跑|runner|奔跑", RegexOption.IGNORE_CASE), "左右滑換跑道，上滑跳、下滑滾，閃障礙吃金幣",
            "bg, player, coin, obstacle_<obstacle id>, item_<powerup id>"),
        Tpl("fps", "第一人稱射擊", Regex("毀滅戰士|doom|第一人稱|fps|迷宮射擊|3d射擊", RegexOption.IGNORE_CASE), "左下搖桿移動轉身，右下開火，找鑰匙到出口",
            "bg, enemy_<enemy id>, weapon_<weapon id>, item_health, item_ammo, item_key"),
        Tpl("rpg", "武俠 RPG", Regex("武俠|rpg|角色扮演遊戲|回合制|江湖|仙俠|修仙", RegexOption.IGNORE_CASE), "沿江湖路線前進，回合制戰鬥用武功，客棧買藥、奇遇、打魔頭",
            "bg, player, boss, enemy_<enemy id>"),
        Tpl("tactics", "戰棋", Regex("戰棋|策略|火焰紋章|tactics|srpg|兵棋", RegexOption.IGNORE_CASE), "點角色看移動範圍、移動後攻擊，打倒全部敵人過關",
            "bg, boss, unit_<unit id>, enemy_<enemy id>"),
        Tpl("monopoly", "大富翁", Regex("大富翁|地產|monopoly|擲骰|買地", RegexOption.IGNORE_CASE), "擲骰走格子、買地蓋房收過路費，讓對手破產",
            "bg, player_0, player_1, player_2, player_3"),
    )
    private val TPL_SRC = HashMap<String, String>()
    private fun tplSrc(ctx: Context, id: String) = TPL_SRC.getOrPut(id) { ctx.assets.open("templates/$id.js").bufferedReader().use { it.readText() } }
    /** 比較具體的類型先比（例如「第一人稱射擊」不要被當成彈幕射擊） */
    private val TPL_ORDER = listOf("fps", "monopoly", "tactics", "rpg", "td", "brawler", "survivor", "runner", "match3", "platformer", "shmup")
    fun detectTemplate(text: String): Tpl? = TPL_ORDER.mapNotNull { id -> TEMPLATES.firstOrNull { it.id == id } }.firstOrNull { it.keys.containsMatchIn(text) }
    /** 做好之後提示可以怎麼改（範本遊戲和從頭寫的遊戲能改的東西不一樣） */
    fun editHint(f: File): String = if (tplOf(f) != null) "想調整就直接說，例如「改成太空主題」「主角換成貓」「難一點」「重新畫圖」；說「不改了」結束修改。"
        else "想調整就直接說，例如「球太快」「加音效」「難一點」；說「不改了」結束修改。"

    private fun tplOf(f: File?): Tpl? { val h = runCatching { f?.readText() }.getOrNull() ?: return null
        val id = Regex("/\\*TPL:(\\w+)\\*/").find(h)?.groupValues?.get(1) ?: return null; return TEMPLATES.firstOrNull { it.id == id } }
    private fun cfgOf(f: File): String? = Regex("/\\*CFG_START\\*/window\\.CFG = ([\\s\\S]*?);/\\*CFG_END\\*/").find(f.readText())?.groupValues?.get(1)

    private fun tplHtml(ctx: Context, t: Tpl, cfg: org.json.JSONObject): String {
        val title = cfg.optString("title").ifBlank { t.name }.replace("<", "")
        val art = cfg.optJSONObject("art") ?: org.json.JSONObject()
        val esc = { x: String -> x.replace("</", "<\\/") }
        return "<!DOCTYPE html>\n<html lang=\"zh-Hant\">\n<head>\n<meta charset=\"utf-8\">\n" +
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,user-scalable=no\">\n<title>$title</title>\n" +
            "<meta name=\"description\" content=\"玩法：${t.howto}\">\n</head>\n<body>\n" +
            "<script>/*CFG_START*/window.CFG = ${esc(cfg.toString(1))};/*CFG_END*/\nconst ART = ${esc(art.toString())};</script>\n" +
            "<script>/*TPL:${t.id}*/\n${tplSrc(ctx, t.id)}</script>\n</body>\n</html>\n"
    }

    /** 範本的預設設定（標準 JSON；打包時由 tools/tplmeta.js 從範本產生） */
    @Volatile private var metaCache: org.json.JSONObject? = null
    private fun tplDef(ctx: Context, id: String): org.json.JSONObject {
        val m = metaCache ?: org.json.JSONObject(ctx.assets.open("templates/meta.json").bufferedReader().use { it.readText() }).also { metaCache = it }
        return GameTheme.copy(m.getJSONObject(id))
    }

    /** 最近一次做好的遊戲的簡介（故事、登場角色），顯示在聊天裡 */
    @Volatile var lastSummary = ""

    private val BROKEN = Regex("打不開|進不去|黑屏|黑畫面|一片黑|漆黑|壞掉|壞了|修好|當掉|沒有?反應|卡住|不能玩|不會動")

    /**
     * 用範本做（或改）遊戲。
     * 遊戲程式、數值、關卡結構用測過的範本；內容（名稱、圖示、故事、難度、圖片描述）交給平常聊天的模型填。
     * 不用載入十幾 GB 的寫程式模型：比較快，不會把手機記憶體擠爆，模型寫錯也不會讓遊戲打不開。
     */
    private fun buildFromTemplate(ctx: Context, t: Tpl, request: String, oldFile: File?, onStage: (String) -> Unit): File {
        val def = tplDef(ctx, t.id)
        val plan = GameTheme.plan(t.id, def)
        val old = oldFile?.let { f -> cfgOf(f)?.let { runCatching { org.json.JSONObject(it) }.getOrNull() } }
        val cur = if (old != null) GameTheme.normalize(def, old, plan) else GameTheme.copy(def)
        val modify = oldFile != null
        val tag = if (modify) "🛠️ 調整遊戲內容中（約半分鐘）…" else "🎮 設計「${t.name}」的遊戲內容中（取名字、寫故事，約半分鐘到一分鐘）…"
        onStage(tag)
        // 玩家只是在講難度、或說遊戲壞了：不用問模型
        val lv = if (modify) GameTheme.levelFromRequest(request, cur.optDouble("difficulty", 1.0)) else null
        val repair = modify && BROKEN.containsMatchIn(request)
        var cfg = cur
        var themed = false
        if (!repair && (lv == null || request.length > 14)) {
            val brain = Assistant.brain ?: run { onStage("🧠 載入平常的模型…"); Assistant.loadNow(ctx) }
            if (brain != null) {
                val (sys, user) = GameTheme.prompt(t.name, request, cur, plan, modify)
                for (attempt in 1..2) {
                    onStage(if (attempt == 1) tag else "$tag（再試一次）")
                    Llama.crumb("做遊戲：請平常的模型設計「${t.name}」的內容（第 $attempt 次）")
                    val out = runCatching { brain.design(sys, user) }.getOrElse { "" }
                    if (cancelled) throw IllegalStateException("已停止")
                    val r = GameTheme.apply(cur, plan, out)
                    // 改名字、改難度、改圖片描述，有一樣就算有改到
                    val diffChanged = r.cfg.optDouble("difficulty", 1.0) != cur.optDouble("difficulty", 1.0)
                    if (r.changed > 0 || (modify && (diffChanged || r.arts > 0))) { cfg = r.cfg; themed = true; break }
                }
            }
            if (!themed && !modify) onStage("⚠️ 模型沒寫出內容，先用預設的名稱")
        }
        if (lv != null) cfg.put("difficulty", lv)
        else if (!modify) GameTheme.level(request)?.let { cfg.put("difficulty", it) }
        if (modify && !themed && lv == null && !repair) throw IllegalStateException(
            "這次沒改成功。這類遊戲可以改：主題和名稱（例如「主角換成貓」「改成太空主題」）、故事、難度（「難一點／簡單一點」），或說「重新畫圖」。")
        GameTheme.applyDifficulty(def, cfg)
        // 存檔代號：同一個遊戲改來改去都用同一個，進度（星星、天賦、最高紀錄）才會留著
        if (cfg.optString("gid").isBlank()) cfg.put("gid", "g" + java.lang.Long.toString(System.currentTimeMillis(), 36))
        val title = cfg.optString("title").ifBlank { t.name }.replace(Regex("[\\\\/:*?\"<>|]"), "").take(20)
        val f = File(dir(ctx), "${title}_${System.currentTimeMillis()}.html")
        f.writeText(tplHtml(ctx, t, cfg))
        clearProgress(ctx)
        sp(ctx).edit().putString("last", f.absolutePath).apply()
        editing = true
        lastSummary = GameTheme.summary(cfg, plan)
        Llama.crumb("做遊戲：「$title」已存檔（範本 ${t.id}）")
        drawArt(ctx, f, oldFile, onStage)
        return f
    }

    private fun buildInner(ctx: Context, request: String, modify: Boolean, godotNew: Boolean, resumeCode: String?, onStage: (String) -> Unit): File {
        // 有對應範本的類型：走範本（穩定、好玩、快）
        if (!godotNew && resumeCode == null) {
            val oldF = if (modify) last(ctx) else null
            val t = if (modify) tplOf(oldF) else detectTemplate(request)
            if (t != null && (!modify || oldF != null)) return buildFromTemplate(ctx, t, request, oldF, onStage)
        }
        val (l, m) = pickLlama(ctx, onStage)
        val oldFile = if (modify) last(ctx) else null
        val godot = if (modify) isGodot(oldFile) else godotNew
        val art = !godot && NpuDream.anyReady(ctx)
        val sys = (if (m == AiModel.GPTOSS) "Reasoning: low\n" else "") + (if (godot) GODOT_SYSTEM else if (art) SYSTEM.replace("- Output ONLY", ART_RULE + "- Output ONLY") else SYSTEM)
        val old = oldFile?.readText()
        // 玩的時候出過錯：一起交給模型修
        val testErrs = if (oldFile != null && !godot) { onStage("🔍 先試玩找問題…"); selfTest(ctx, oldFile) } else emptyList()
        val errNote = (errors(oldFile) + testErrs).distinct().takeIf { it.isNotEmpty() }?.let { "\nWhen the player ran the game these errors appeared, fix them too:\n" + it.joinToString("\n") } ?: ""
        val tag = if (modify) "🛠️ 改遊戲中…" else if (godot) "🎮 寫 Godot 遊戲中…" else "🎮 寫遊戲中…"
        val lang = if (godot) "gdscript" else "html"
        // 先替模型寫好開頭，不讓它長篇思考、直接寫程式
        val special = if (m == AiModel.GPTOSS) "<|channel|>final<|message|>" else ""
        val codeHead = if (godot) "```gdscript\n# 遊戲名稱：" else
            "```html\n<!DOCTYPE html>\n<html lang=\"zh-Hant\">\n<head>\n<meta charset=\"utf-8\">\n" +
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,user-scalable=no\">\n<title>"
        val t0 = System.currentTimeMillis()
        fun gen(user: String, maxTok: Int, head: String = codeHead, save: Boolean = false): String {
            onStage(tag)
            running = l
            // 每次都從乾淨的狀態開始算（避免沿用上次的記憶時引擎出錯）
            runCatching { l.newChat() }
            // 卡住偵測：讀完題目後 4 分鐘都沒寫出新東西就停掉
            var lastLen = 0
            var lastGrow = System.currentTimeMillis()
            var stuck = false
            val dog = Thread {
                try {
                    while (true) {
                        Thread.sleep(5000)
                        if (System.currentTimeMillis() - lastGrow > 300_000L) { stuck = true; l.cancel(); break }
                    }
                } catch (_: InterruptedException) {}
            }.apply { isDaemon = true; start() }
            try {
                val out = clean(l.write(sys, user, maxTok, 0.4f, special, head) { p ->
                    if (p.length > lastLen) { lastLen = p.length; lastGrow = System.currentTimeMillis() }
                    if (save) saveProgress(ctx, request, godot, p)
                    val code = clean(p)
                    onStage(if (code.isBlank()) "🤔 先想想怎麼做…" else "$tag 已寫 ${code.count { it == '\n' }} 行，${(System.currentTimeMillis() - t0) / 1000} 秒（約 300 行會完成，按 ■ 可停止）")
                })
                if (stuck) throw IllegalStateException("stuck")
                return out
            } catch (e: Throwable) {
                if (stuck) {
                    markCrash(ctx, m) // 下次做遊戲先用別的模型
                    throw IllegalStateException("${m.label.substringBefore('（')} 卡住了（5 分鐘沒有進度），已停止。再說一次就會改用其他模型來寫")
                }
                throw e
            } finally { running = null; dog.interrupt() }
        }
        fun ext(out: String) = if (godot) extractGd(out) else extract(out)
        var code: String? = null
        if (old != null) {
            // 改遊戲：只寫要改的地方（快很多，遊戲再大也改得動）
            val out = runCatching { gen("Here is the current game file:\n```$lang\n$old\n```\n\nThe player asks for this change (in Chinese): $request$errNote\n" +
                "Apply the change and fix any bugs you notice.\n$PATCH_RULES", 6000, "<<<<<<< SEARCH\n") }.getOrNull()
            code = out?.let { applyPatches(old, it, godot) }
            // 改不上去：遊戲不大的話整個重寫
            if (code == null && old.length < 14000) code = ext(gen("Here is the current game:\n```$lang\n$old\n```\n\nThe player asks for this change (in Chinese): $request$errNote\n" +
                "Apply the change, fix any bugs you notice, and return the COMPLETE updated file.", 9000))
            if (code == null) throw IllegalStateException("這次沒改成功，換個說法再試一次（一次改一件事比較容易成功）")
        } else {
            // 有中斷的就從斷掉的地方接著寫（把已寫的當開頭）
            code = ext(gen("Make this game (request in Chinese): $request\nKeep the code compact (about 250-400 lines) so it finishes quickly; " +
                "the player can ask for more features later.", 7000, resumeCode ?: codeHead, save = true))
                ?: throw IllegalStateException("沒寫出完整的遊戲程式，再說一次試試（可以先做簡單版，再一步一步說要加什麼）")
        }
        val rawTitle = if (godot) Regex("#\\s*遊戲名稱[:：]\\s*(.+)").find(code)?.groupValues?.get(1)
            else Regex("<title>(.*?)</title>", RegexOption.IGNORE_CASE).find(code)?.groupValues?.get(1)
        val title = rawTitle?.trim()?.replace(Regex("[\\\\/:*?\"<>|]"), "")?.take(20)?.ifEmpty { null } ?: "小遊戲"
        val f = File(dir(ctx), "${title}_${System.currentTimeMillis()}.${if (godot) "gd" else "html"}")
        f.writeText(if (godot) code else sanitize(code))
        // 自動試玩：載入、按「開始」，有錯就自動修（最多兩輪）
        if (!godot && !sp(ctx).getBoolean("skip_autofix", false)) for (round in 1..2) {
            onStage("🔍 自動試玩檢查中…")
            val errs = selfTest(ctx, f)
            if (errs.isEmpty()) break
            onStage("🔧 試玩發現問題，自動修正中（第 $round 次）…")
            sp(ctx).edit().putString("fixing", f.absolutePath).commit()
            val cur = f.readText()
            val fixed = runCatching { gen("Here is the current game file:\n```html\n$cur\n```\n\nWhen the game was tested (load the page, then tap the 開始 button) these problems appeared:\n" +
                errs.joinToString("\n") + "\nFix them so the game starts and runs without errors.\n$PATCH_RULES", 2500, "<<<<<<< SEARCH\n") }.getOrNull()
                ?.let { applyPatches(cur, it) } ?: break
            f.writeText(fixed)
        }
        sp(ctx).edit().remove("fixing").apply()
        sp(ctx).edit().putString("last", f.absolutePath).apply()
        editing = true
        // 程式寫好了：清掉「中斷進度」（之後畫圖被關掉也不會叫你重寫）
        clearProgress(ctx)
        if (godot) runCatching { exportGodot(ctx, f) }
        else drawArt(ctx, f, oldFile, onStage)
        return f
    }

    /** 抓出 GDScript；不像完整程式就回傳 null */
    private fun extractGd(s: String): String? {
        val a = s.indexOf("# 遊戲名稱").takeIf { it >= 0 } ?: s.indexOf("extends ").takeIf { it >= 0 } ?: return null
        val c = s.substring(a).substringBefore("```").trimEnd()
        return c.takeIf { it.contains("extends Node2D") && it.contains("func ") } 
    }

    /** 做成 Godot 4 專案 zip，存到「下載」資料夾；回傳檔名 */
    fun exportGodot(ctx: Context, f: File): String {
        val title = titleOf(f)
        val project = """config_version=5

[application]

config/name="$title"
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.3", "Mobile")

[autoload]

CjkFont="*res://cjk_font.gd"

[display]

window/size/viewport_width=720
window/size/viewport_height=1280
window/handheld/orientation=1
window/stretch/mode="canvas_items"
window/stretch/aspect="expand"

[input_devices]

pointing/emulate_mouse_from_touch=true

[rendering]

renderer/rendering_method="mobile"
"""
        val scene = """[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://main.gd" id="1"]

[node name="Main" type="Node2D"]
script = ExtResource("1")
"""
        // 中文字型：用手機系統字型（Godot 內建字型沒有中文）
        val font = "extends Node\n\nfunc _enter_tree() -> void:\n" +
            "\tvar f := SystemFont.new()\n" +
            "\tf.font_names = PackedStringArray([\"Noto Sans CJK TC\", \"Noto Sans TC\", \"Noto Sans CJK JP\", \"Microsoft JhengHei\", \"PingFang TC\", \"sans-serif\"])\n" +
            "\tThemeDB.fallback_font = f\n"
        val bytes = java.io.ByteArrayOutputStream()
        java.util.zip.ZipOutputStream(bytes).use { z ->
            fun put(name: String, text: String) { z.putNextEntry(java.util.zip.ZipEntry("$title/$name")); z.write(text.toByteArray()); z.closeEntry() }
            put("project.godot", project); put("main.tscn", scene); put("main.gd", f.readText()); put("cjk_font.gd", font)
        }
        val name = "${title}_Godot.zip"
        val cv = android.content.ContentValues().apply {
            put(android.provider.MediaStore.Downloads.DISPLAY_NAME, name)
            put(android.provider.MediaStore.Downloads.MIME_TYPE, "application/zip")
        }
        val uri = ctx.contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv)!!
        ctx.contentResolver.openOutputStream(uri)!!.use { it.write(bytes.toByteArray()) }
        return name
    }

    /** 套用「SEARCH／REPLACE」修改；一個都沒套上就回傳 null */
    private fun applyPatches(old: String, out: String, godot: Boolean = false): String? {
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
        return if (ok > 0 && (if (godot) cur.contains("extends") else cur.contains("<script", true))) cur else null
    }

    /** 從模型的回答抓出 HTML；沒寫完、不像程式就回傳 null */
    private fun extract(s: String): String? {
        val a = Regex("<!DOCTYPE html|<html", RegexOption.IGNORE_CASE).find(s)?.range?.first ?: return null
        var c = s.substring(a)
        val e = c.indexOf("</html>", ignoreCase = true)
        c = if (e >= 0) c.substring(0, e + 7) else c.substringBefore("```")
        c = c.trim()
        // 一定要有完整的程式區塊
        if (!c.contains("<script", true) || !c.contains("</script>", true)) return null
        if (e < 0) { if (!c.contains("</body>", true)) c += "\n</body>"; c += "\n</html>" }
        return c
    }

    fun titleOf(f: File) = f.name.substringBeforeLast('_')

    /** 遊戲裡寫的玩法（<meta name="description">） */
    fun howTo(f: File?): String {
        val html = runCatching { f?.readText() }.getOrNull() ?: return ""
        if (isGodot(f)) return Regex("#\\s*玩法[:：]\\s*(.+)").find(html)?.groupValues?.get(1)?.trim()?.let { "玩法：$it" } ?: ""
        return Regex("<meta\\s+name=[\"']description[\"']\\s+content=[\"']([^\"']*)[\"']", RegexOption.IGNORE_CASE).find(html)?.groupValues?.get(1)?.trim() ?: ""
    }

    /** 給聊天顯示：怎麼玩 */
    fun howToText(f: File?): String {
        val h = howTo(f)
        return "🎮 「${f?.let { titleOf(it) } ?: "遊戲"}」" + (if (h.isNotEmpty()) "\n$h" else "：操作方式寫在遊戲開始畫面上。") +
            "\n點這裡開始玩（或說「玩遊戲」）"
    }
}
