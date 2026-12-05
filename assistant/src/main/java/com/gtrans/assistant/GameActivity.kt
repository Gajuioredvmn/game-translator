package com.gtrans.assistant

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import android.content.ContentValues
import android.provider.MediaStore
import android.widget.Toast
import java.io.File

/** 玩 AI 做的小遊戲（離線，不能連網路） */
class GameActivity : Activity() {
    private var web: WebView? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val f = intent.getStringExtra("path")?.let { File(it) }?.takeIf { it.exists() } ?: run { finish(); return }
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        val w = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.blockNetworkLoads = true   // 遊戲不准連網路
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, url: String?) = true
            }
            webChromeClient = WebChromeClient()
            // 遊戲的存檔（星星、天賦、最高紀錄）：存在 App 裡，關掉再開還在
            val saves = getSharedPreferences("game_saves", MODE_PRIVATE)
            addJavascriptInterface(object {
                @android.webkit.JavascriptInterface fun error(m: String) { GameMaker.reportError(f, m) }
                @android.webkit.JavascriptInterface fun save(k: String, v: String) { if (k.length <= 160 && v.length <= 200_000) saves.edit().putString(k, v).apply() }
                @android.webkit.JavascriptInterface fun load(k: String): String = saves.getString(k, "") ?: ""
            }, "AndroidGame")
            loadDataWithBaseURL("about:blank", GameMaker.playableHtml(this@GameActivity, f), "text/html", "utf-8", null)
        }
        web = w
        root.addView(w, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        fun btn(label: String, g: Int, click: () -> Unit) = TextView(this).apply {
            text = label; textSize = 13f; setTextColor(Color.WHITE)
            setBackgroundColor(0x88000000.toInt()); setPadding(24, 12, 24, 12)
            setOnClickListener { click() }
            root.addView(this, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, g))
        }
        btn("✕ 回去", Gravity.TOP or Gravity.START) { finish() }
        btn("存到下載＋分享", Gravity.TOP or Gravity.END) {
            runCatching {
                // 存到「下載」資料夾（用瀏覽器打開就能玩），再跳出分享
                val cv = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, GameMaker.titleOf(f) + ".html")
                    put(MediaStore.Downloads.MIME_TYPE, "text/html")
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv)!!
                contentResolver.openOutputStream(uri)!!.use { it.write(GameMaker.playableHtml(this, f).toByteArray()) }
                Toast.makeText(this, "已存到「下載」資料夾", Toast.LENGTH_SHORT).show()
                startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/html")
                    .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "分享遊戲"))
            }.onFailure { Toast.makeText(this, "存檔失敗：${it.message}", Toast.LENGTH_SHORT).show() }
        }
        setContentView(root)
    }

    override fun onDestroy() {
        web?.let { it.loadUrl("about:blank"); it.destroy() }
        web = null
        super.onDestroy()
    }
}
