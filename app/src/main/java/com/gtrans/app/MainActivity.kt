package com.gtrans.app

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {

    private lateinit var modelStatus: TextView
    private lateinit var serviceStatus: TextView
    private val modelButtons = LinkedHashMap<ModelChoice, Button>()
    private val deleteButtons = HashMap<ModelChoice, Button>()
    private lateinit var glossary: EditText
    private val handler = Handler(Looper.getMainLooper())

    private val poll = object : Runnable {
        override fun run() {
            val downloading = refresh()
            if (downloading) handler.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(16), dp(20), dp(32))
        }
        val scroll = ScrollView(this).apply {
            fitsSystemWindows = true
            setBackgroundColor(Color.rgb(246, 247, 249))
            addView(root)
        }
        setContentView(scroll)

        root.addView(TextView(this).apply {
            text = "遊戲即時翻譯"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f)
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.rgb(30, 58, 95))
        })
        root.addView(note("英文遊戲的對話和介面一出現，就用手機內建的離線 AI 翻成繁體中文，直接蓋在原本的英文上。不需要網路，畫面不會上傳。"))

        // 1. 模型
        root.addView(header("1. 下載翻譯模型（只要一次）"))
        modelStatus = note("")
        root.addView(modelStatus)
        for (m in ModelChoice.entries) {
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            val b = button(m.label) { onModelClick(m) }
            modelButtons[m] = b
            row.addView(b, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
            // 已下載的模型可以單獨刪除，釋放空間
            val del = button("刪除") { confirmDelete(m) }
            deleteButtons[m] = del
            row.addView(del, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))
            root.addView(row)
        }
        root.addView(note("建議用 Wi-Fi 下載。下載完會自動設為使用中；兩個都下載的話，按一下就能切換。"))

        // 2. 開啟
        root.addView(header("2. 開啟翻譯"))
        serviceStatus = note("")
        root.addView(serviceStatus)
        root.addView(button("前往「無障礙」設定") {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        })
        root.addView(note(
            "第一次設定：\n" +
                "① 按上面的按鈕，在「已下載的應用程式」找到「遊戲即時翻譯」並開啟。\n" +
                "② 如果顯示「受限制的設定」不能開，先按下面的「應用程式資訊」，點右上角 ⋮ →「允許受限制的設定」，再回去開啟。\n" +
                "③ 建議在同一頁打開「遊戲即時翻譯捷徑」，之後在遊戲裡點螢幕邊的無障礙小按鈕（或同時長按音量鍵）就能隨時開關翻譯。"
        ))
        root.addView(button("應用程式資訊") {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        })

        root.addView(android.widget.Switch(this).apply {
            text = "只翻對話和說明句子（選單、按鈕上的短字詞保留英文，畫面最穩定）"
            isChecked = Prefs.dialogueOnly(this@MainActivity)
            setPadding(0, dp(12), 0, dp(4))
            setOnCheckedChangeListener { _, v -> Prefs.setDialogueOnly(this@MainActivity, v) }
        })
        root.addView(android.widget.Switch(this).apply {
            text = "所有 App 都翻譯（預設只翻遊戲；如果你的遊戲沒被翻到再打開）"
            isChecked = Prefs.allApps(this@MainActivity)
            setPadding(0, dp(12), 0, dp(4))
            setOnCheckedChangeListener { _, v -> Prefs.setAllApps(this@MainActivity, v) }
        })

        // 3. 詞彙表
        root.addView(header("3. 固定譯名（選填）"))
        root.addView(note("角色名、地名、技能名想固定怎麼翻，每行寫一個「英文=中文」。例如：\nAria=艾莉亞\nMana=魔力"))
        glossary = EditText(this).apply {
            setText(Prefs.glossaryText(this@MainActivity))
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines = 4
            gravity = Gravity.TOP or Gravity.START
            setBackgroundColor(Color.WHITE)
            setPadding(dp(12), dp(10), dp(12), dp(10))
        }
        root.addView(glossary, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(8)
        })
        root.addView(button("儲存譯名") {
            Prefs.setGlossaryText(this, glossary.text.toString())
            Toast.makeText(this, "已儲存，下一句翻譯就會套用", Toast.LENGTH_SHORT).show()
        })

        // 4. 翻譯記憶
        root.addView(header("翻譯記憶"))
        root.addView(note("翻過的句子會記在手機裡，下次出現立刻顯示中文（重開也還在）。改了固定譯名、或覺得某些句子翻錯了，可以清掉重翻。"))
        root.addView(button("清除翻譯記憶") {
            Prefs.clearMemory(this)
            Toast.makeText(this, "已清除，之後的句子會重新翻譯", Toast.LENGTH_SHORT).show()
        })

        root.addView(header("說明"))
        root.addView(note(
            "・新句子會先蓋住英文，中文大約半秒開始一個字一個字跑出來；翻過的句子會立刻顯示。\n" +
                "・換模型或改設定後，把翻譯關掉再打開才會套用。\n" +
                "・少數遊戲禁止截圖，這種遊戲沒辦法翻譯。\n" +
                "・翻譯時手機會比較耗電、發熱，屬正常現象。"
        ))
    }

    override fun onResume() {
        super.onResume()
        handler.removeCallbacks(poll)
        handler.post(poll)
    }

    override fun onPause() {
        super.onPause()
        handler.removeCallbacks(poll)
    }

    private fun onModelClick(m: ModelChoice) {
        when {
            ModelStore.isReady(this, m) -> {
                Prefs.setActiveModel(this, m)
                Toast.makeText(this, "已改用 ${m.shortName}，請把翻譯關掉再打開", Toast.LENGTH_LONG).show()
            }
            ModelStore.poll(this, m)?.running == true -> {
                Toast.makeText(this, "下載中，請稍候", Toast.LENGTH_SHORT).show()
            }
            else -> {
                try {
                    ModelStore.start(this, m)
                    Toast.makeText(this, "開始下載 ${m.shortName}", Toast.LENGTH_SHORT).show()
                } catch (t: Throwable) {
                    Toast.makeText(this, "下載失敗：${t.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
        handler.removeCallbacks(poll)
        handler.post(poll)
    }

    private fun confirmDelete(m: ModelChoice) {
        android.app.AlertDialog.Builder(this)
            .setMessage("要刪除 ${m.shortName} 嗎？之後要用需要重新下載。")
            .setPositiveButton("刪除") { _, _ ->
                ModelStore.delete(this, m)
                if (Prefs.activeModel(this) == m) {
                    ModelChoice.entries.firstOrNull { it != m && ModelStore.isReady(this, it) }?.let { Prefs.setActiveModel(this, it) }
                }
                Toast.makeText(this, "已刪除 ${m.shortName}", Toast.LENGTH_SHORT).show()
                refresh()
            }
            .setNegativeButton("取消", null)
            .show()
    }

    /** 更新畫面；回傳是否還有模型在下載。 */
    private fun refresh(): Boolean {
        var downloading = false
        val active = Prefs.activeModel(this)
        val lines = ArrayList<String>()
        for ((m, d) in deleteButtons) {
            d.visibility = if (ModelStore.isReady(this, m)) View.VISIBLE else View.GONE
        }
        for ((m, b) in modelButtons) {
            val p = ModelStore.poll(this, m)
            val ready = ModelStore.isReady(this, m)
            if (ready && !ModelStore.isReady(this, active)) Prefs.setActiveModel(this, m)
            when {
                p != null && p.running -> {
                    downloading = true
                    val pct = if (p.total > 0) (p.done * 100 / p.total) else 0
                    b.text = if (m.isGeniex) "${m.shortName}：下載中 ${p.done}%"
                    else "${m.shortName}：下載中 $pct%（${mb(p.done)} / ${if (p.total > 0) mb(p.total) else "?"}）"
                }
                p != null && p.failed -> {
                    b.text = "${m.shortName}：下載失敗，按這裡重試"
                }
                ready -> {
                    b.text = if (Prefs.activeModel(this) == m) "✔ ${m.shortName}（使用中）" else "${m.shortName}：已下載，按這裡改用"
                }
                else -> b.text = "下載 ${m.label}"
            }
        }
        val nowActive = Prefs.activeModel(this)
        lines.add(
            if (ModelStore.isReady(this, nowActive)) "目前使用：${nowActive.shortName}"
            else "尚未下載模型"
        )
        // 高通模型下載失敗時，把原因顯示出來（方便回報）
        GeniexStore.failed?.let { reason ->
            val m = ModelChoice.entries.firstOrNull { it.id == GeniexStore.currentId }
            if (m != null && !ModelStore.isReady(this, m)) lines.add("⚠ ${m.shortName} 下載失敗原因：$reason")
        }
        modelStatus.text = lines.joinToString("\n")

        val on = isServiceEnabled()
        serviceStatus.text = if (on) "● 翻譯服務：已開啟" else "○ 翻譯服務：未開啟"
        serviceStatus.setTextColor(if (on) Color.rgb(20, 130, 60) else Color.rgb(150, 60, 40))
        return downloading
    }

    private fun isServiceEnabled(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        val me = ComponentName(this, TranslatorService::class.java)
        return enabled.split(':').any { ComponentName.unflattenFromString(it) == me }
    }

    private fun mb(bytes: Long): String = String.format("%.1f GB", bytes / 1_000_000_000.0)

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun header(s: String) = TextView(this).apply {
        text = s
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
        setTypeface(typeface, Typeface.BOLD)
        setTextColor(Color.rgb(30, 30, 30))
        setPadding(0, dp(24), 0, dp(4))
    }

    private fun note(s: String) = TextView(this).apply {
        text = s
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        setTextColor(Color.rgb(80, 80, 80))
        setLineSpacing(0f, 1.25f)
        setPadding(0, dp(4), 0, dp(4))
    }

    private fun button(label: String, onClick: (View) -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        setOnClickListener { onClick(it) }
    }
}
