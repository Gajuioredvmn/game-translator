package com.gtrans.app

import android.content.Context
import android.util.Log
import com.geniex.sdk.GenieXSdk
import com.geniex.sdk.LlmWrapper
import com.geniex.sdk.ModelManagerWrapper
import com.geniex.sdk.bean.ChatMessage
import com.geniex.sdk.bean.GenerationConfig
import com.geniex.sdk.bean.HubSource
import com.geniex.sdk.bean.LlmCreateInput
import com.geniex.sdk.bean.LlmStreamResult
import com.geniex.sdk.bean.ModelConfig
import com.geniex.sdk.bean.ModelPullInput
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking

/** 高通 GenieX 的模型下載（模型存在 App 內部的 geniex 資料夾）。 */
object GeniexStore {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @Volatile var running = false
        private set
    @Volatile var percent = 0
        private set
    @Volatile var failed: String? = null
        private set
    /** 目前在下載、或上次失敗的是哪個模型 */
    @Volatile var currentId: String? = null
        private set

    fun ensureSdk(ctx: Context) {
        var err: String? = null
        GenieXSdk.getInstance().init(ctx.applicationContext, object : GenieXSdk.InitCallback {
            override fun onSuccess() {}
            override fun onFailure(reason: String) { err = reason }
        })
        err?.let { Log.w(TAG, "GenieX init: $it") }
    }

    fun start(ctx: Context, m: ModelChoice) {
        val name = m.geniexName ?: return
        if (running) return
        running = true
        failed = null
        percent = 0
        currentId = m.id
        val app = ctx.applicationContext
        scope.launch {
            try {
                ensureSdk(app)
                // 高通伺服器上 Snapdragon 8 Elite 的名稱是 SM8750-AC（不是 SM8750），依序嘗試
                val chipsets: List<String?> = if (m.geniexChipset == null) listOf(null)
                else listOf("SM8750-AC", m.geniexChipset, "SM8750-AB")
                // 晶片名稱 × 量化版本，依序嘗試到成功為止
                val attempts = chipsets.flatMap { cs -> m.geniexQuants.map { q -> cs to q } }
                for ((cs, quant) in attempts) {
                    if (Prefs.geniexReady(app, m)) break
                    var chipsetMissing = false
                    failed = null
                    try {
                    ModelManagerWrapper.pullFlow(
                        ModelPullInput(
                            model_name = name,
                            precision = quant,
                            hub = if (cs != null) HubSource.AUTO else HubSource.HUGGINGFACE,
                            chipset = cs,
                        )
                    ).collect { e ->
                        when (e) {
                            is ModelManagerWrapper.PullEvent.Progress -> {
                                val total = e.files.sumOf { if (it.total_bytes > 0) it.total_bytes else 0L }
                                val done = e.files.sumOf { it.downloaded_bytes }
                                percent = if (total > 0) ((done * 100) / total).toInt() else 0
                            }
                            is ModelManagerWrapper.PullEvent.Completed -> Prefs.setGeniexReady(app, m, true)
                            is ModelManagerWrapper.PullEvent.Error -> {
                                failed = "${e.message}（${cs ?: ""} ${quant ?: ""}）"
                                // 找不到這個晶片或這個量化版本的檔案 → 換下一個組合
                                chipsetMissing = true
                            }
                        }
                    }
                    } catch (t: Throwable) {
                        // 錯誤也可能用例外丟出來：晶片名稱不對就換下一個，其他錯誤照常回報
                        failed = "${t.message}（${cs ?: ""} ${quant ?: ""}）"
                        chipsetMissing = true
                    }
                    if (!chipsetMissing) break
                }
            } catch (t: Throwable) {
                Log.w(TAG, "pull", t)
                failed = t.message ?: t.toString()
            } finally {
                running = false
            }
        }
    }

    fun remove(ctx: Context, m: ModelChoice) {
        val name = m.geniexName ?: return
        Prefs.setGeniexReady(ctx, m, false)
        val app = ctx.applicationContext
        scope.launch {
            runCatching {
                ensureSdk(app)
                ModelManagerWrapper.remove(name)
            }.onFailure { Log.w(TAG, "remove", it) }
        }
    }

    private const val TAG = "GeniexStore"
    /** 高通伺服器上沒有這個晶片名稱的模型 */
    private const val CHIPSET_UNAVAILABLE = -100015
}

/**
 * 用高通 GenieX 跑的模型：Qwen3 0.6B（llama.cpp，NPU＋CPU 混合）、Qwen3 4B／8B（高通 NPU 專用版）。
 * 只能在同一條背景執行緒使用。
 */
class GeniexEngine(ctx: Context, val model: ModelChoice) : AutoCloseable {

    private val llm: LlmWrapper

    init {
        GeniexStore.ensureSdk(ctx)
        val m = model
        val name = m.geniexName ?: throw IllegalArgumentException("not a GenieX model")
        llm = runBlocking {
            val paths = ModelManagerWrapper.getPaths(name)
                ?: throw IllegalStateException("模型還沒下載完成，請到 App 裡重新下載")
            val runtime = paths.runtime_id.ifEmpty {
                if (m.geniexChipset != null) GenieXSdk.PLUGIN_ID_QAIRT else GenieXSdk.PLUGIN_ID_LLAMA_CPP
            }
            // NPU 專用模型（qairt）的長度已經在編譯時固定，要傳 0
            val conf = if (runtime == GenieXSdk.PLUGIN_ID_QAIRT) ModelConfig(nCtx = 0, nGpuLayers = 0)
            else ModelConfig(nCtx = 2048)
            LlmWrapper.builder()
                .llmCreateInput(
                    LlmCreateInput(
                        model_path = paths.model_path,
                        tokenizer_path = paths.tokenizer_path,
                        config = conf,
                        runtime_id = runtime,
                    )
                ).build().getOrThrow()
        }
    }

    /** 回傳 null 代表中途停止（英文已經換掉）。 */
    fun generate(system: String?, user: String, isWanted: () -> Boolean): String? = runBlocking {
        runCatching { llm.reset() }
        val msgs = if (system == null) arrayOf(ChatMessage("user", user))
        else arrayOf(ChatMessage("system", system), ChatMessage("user", user))
        val prompt = llm.applyChatTemplate(
            msgs,
            null,
            false, // 不要「思考」，直接回答
        ).getOrThrow().formattedText
        val sb = StringBuilder()
        var cancelled = false
        llm.generateStreamFlow(prompt = prompt, config = GenerationConfig(maxTokens = 256)).collect { r ->
            when (r) {
                is LlmStreamResult.Token -> if (!cancelled) {
                    if (!isWanted()) cancelled = true else sb.append(r.text)
                }
                is LlmStreamResult.Completed -> {}
                is LlmStreamResult.Error -> throw r.throwable
            }
        }
        if (cancelled) null else sb.toString().replace(THINK, "").trim()
    }

    override fun close() {
        runCatching { llm.close() }
    }

    companion object {
        private val THINK = Regex("<think>[\\s\\S]*?</think>")
    }
}
