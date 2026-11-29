package com.gtrans.app

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import org.json.JSONObject
import java.io.File
import java.nio.LongBuffer
import java.text.Normalizer

/**
 * OpusMT 英翻中（Helsinki-NLP/opus-mt-en-zh 的 ONNX 版）。
 * 傳統翻譯模型：一句話零點幾秒就翻完，品質比 AI 生硬，但看得懂。
 * 句子前面加 >>cmn_Hant<< 指定輸出繁體中文。
 */
class OpusEngine(dir: File) : AutoCloseable {

    private val env = OrtEnvironment.getEnvironment()
    private val encoder: OrtSession
    private val decoder: OrtSession
    private val pieceScores = HashMap<String, Float>()
    private var maxPieceLen = 1
    private val vocab = HashMap<String, Long>()
    private val idToPiece = HashMap<Long, String>()
    private val unkId: Long
    private val padId: Long
    private val eosId: Long
    private val langId: Long?
    private val decIdsName: String
    private val decMaskName: String
    private val decHiddenName: String

    init {
        val opts = OrtSession.SessionOptions().apply {
            setIntraOpNumThreads(4)
            setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
        }
        encoder = env.createSession(File(dir, "opus_encoder.onnx").absolutePath, opts)
        decoder = env.createSession(File(dir, "opus_decoder.onnx").absolutePath, opts)

        // 依模型實際的輸入名稱對應（不同匯出版本名稱可能略有差異）
        val names = decoder.inputNames
        decIdsName = names.firstOrNull { it == "input_ids" } ?: names.first { it.contains("input_ids") }
        decMaskName = names.firstOrNull { it == "encoder_attention_mask" } ?: names.first { it.contains("mask") }
        decHiddenName = names.firstOrNull { it == "encoder_hidden_states" } ?: names.first { it.contains("hidden") }

        // vocab.json：片段 -> 編號
        val vj = JSONObject(File(dir, "opus_vocab.json").readText())
        val keys = vj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val id = vj.getLong(k)
            vocab[k] = id
            idToPiece[id] = k
        }
        unkId = vocab["<unk>"] ?: 1L
        padId = vocab["<pad>"] ?: 65000L
        eosId = vocab["</s>"] ?: 0L
        langId = vocab[">>cmn_Hant<<"]

        readSpm(File(dir, "opus_source.spm").readBytes())
    }

    override fun close() {
        runCatching { encoder.close() }
        runCatching { decoder.close() }
    }

    fun translate(text: String, isWanted: () -> Boolean = { true }): String? {
        val src = ArrayList<Long>()
        langId?.let { src.add(it) }
        src.addAll(tokenize(text))
        if (src.size > 250) while (src.size > 250) src.removeAt(src.size - 1)
        src.add(eosId)
        val n = src.size

        val ids = OnnxTensor.createTensor(env, LongBuffer.wrap(src.toLongArray()), longArrayOf(1, n.toLong()))
        val mask = OnnxTensor.createTensor(env, LongBuffer.wrap(LongArray(n) { 1L }), longArrayOf(1, n.toLong()))
        ids.use {
            mask.use {
                val encOut = encoder.run(mapOf(encoder.inputNames.first { it.contains("input_ids") } to ids,
                    encoder.inputNames.first { it.contains("mask") } to mask))
                encOut.use {
                    val hidden = encOut.get(0) as OnnxTensor
                    val out = ArrayList<Long>()
                    out.add(padId) // 解碼起始符號
                    val maxLen = (n * 2 + 10).coerceAtMost(256)
                    while (out.size < maxLen) {
                        if (!isWanted()) return null
                        val next = step(out, mask, hidden)
                        if (next == eosId) break
                        out.add(next)
                    }
                    return detokenize(out.drop(1))
                }
            }
        }
    }

    /** 跑一步解碼器，回傳下一個字的編號（取機率最高的）。 */
    private fun step(seq: List<Long>, mask: OnnxTensor, hidden: OnnxTensor): Long {
        val len = seq.size
        val input = OnnxTensor.createTensor(env, LongBuffer.wrap(seq.toLongArray()), longArrayOf(1, len.toLong()))
        input.use {
            val res = decoder.run(mapOf(decIdsName to input, decMaskName to mask, decHiddenName to hidden))
            res.use {
                val logits = res.get(0) as OnnxTensor
                val fb = logits.floatBuffer
                val shape = logits.info.shape
                val vocabSize = shape[shape.size - 1].toInt()
                val base = (len - 1) * vocabSize
                var best = 0
                var bestV = Float.NEGATIVE_INFINITY
                for (i in 0 until vocabSize) {
                    if (i.toLong() == padId) continue
                    val v = fb.get(base + i)
                    if (v > bestV) { bestV = v; best = i }
                }
                return best.toLong()
            }
        }
    }

    // ------------------------------------------------------------ 斷詞（SentencePiece Unigram）

    private fun tokenize(text: String): List<Long> {
        val norm = Normalizer.normalize(text, Normalizer.Form.NFKC).replace(Regex("\\s+"), " ").trim()
        if (norm.isEmpty()) return emptyList()
        val s = "▁" + norm.replace(" ", "▁")
        val n = s.length
        val best = FloatArray(n + 1) { Float.NEGATIVE_INFINITY }
        val from = IntArray(n + 1)
        best[0] = 0f
        for (i in 0 until n) {
            if (best[i] == Float.NEGATIVE_INFINITY) continue
            var matched = false
            val maxJ = minOf(n, i + maxPieceLen)
            for (j in i + 1..maxJ) {
                val sc = pieceScores[s.substring(i, j)] ?: continue
                matched = true
                if (best[i] + sc > best[j]) { best[j] = best[i] + sc; from[j] = i }
            }
            if (!matched || best[i + 1] == Float.NEGATIVE_INFINITY) {
                // 沒有對應片段的字：當成未知字
                val sc = best[i] - 20f
                if (sc > best[i + 1]) { best[i + 1] = sc; from[i + 1] = i }
            }
        }
        val pieces = ArrayList<String>()
        var j = n
        while (j > 0) {
            val i = from[j]
            pieces.add(s.substring(i, j))
            j = i
        }
        pieces.reverse()
        return pieces.map { vocab[it] ?: unkId }
    }

    private fun detokenize(ids: List<Long>): String {
        val sb = StringBuilder()
        for (id in ids) {
            if (id == padId || id == eosId) continue
            val p = idToPiece[id] ?: continue
            if (p.startsWith("<") && p.endsWith(">")) continue
            if (p.startsWith(">>") && p.endsWith("<<")) continue
            sb.append(p)
        }
        val t = sb.toString().replace('▁', ' ').trim()
        // 中文字之間不要有空白
        return t.replace(Regex("(?<=[\\u3400-\\u9fff，。！？、：；「」（）])\\s+|\\s+(?=[\\u3400-\\u9fff，。！？、：；「」（）])"), "")
    }

    /** 讀 SentencePiece 模型檔（protobuf）裡的片段和分數。 */
    private fun readSpm(b: ByteArray) {
        var pos = 0
        fun varint(): Long {
            var r = 0L
            var shift = 0
            while (true) {
                val x = b[pos++].toInt() and 0xFF
                r = r or ((x and 0x7F).toLong() shl shift)
                if (x and 0x80 == 0) return r
                shift += 7
            }
        }
        while (pos < b.size) {
            val tag = varint()
            val field = (tag ushr 3).toInt()
            val wt = (tag and 7).toInt()
            when (wt) {
                0 -> varint()
                1 -> pos += 8
                5 -> pos += 4
                2 -> {
                    val len = varint().toInt()
                    val end = pos + len
                    if (field == 1) {
                        var piece: String? = null
                        var score = 0f
                        var type = 1
                        while (pos < end) {
                            val t2 = varint()
                            val f2 = (t2 ushr 3).toInt()
                            when ((t2 and 7).toInt()) {
                                0 -> { val v = varint(); if (f2 == 3) type = v.toInt() }
                                1 -> pos += 8
                                5 -> {
                                    val bits = (b[pos].toInt() and 0xFF) or ((b[pos + 1].toInt() and 0xFF) shl 8) or
                                        ((b[pos + 2].toInt() and 0xFF) shl 16) or ((b[pos + 3].toInt() and 0xFF) shl 24)
                                    if (f2 == 2) score = java.lang.Float.intBitsToFloat(bits)
                                    pos += 4
                                }
                                2 -> {
                                    val l2 = varint().toInt()
                                    if (f2 == 1) piece = String(b, pos, l2, Charsets.UTF_8)
                                    pos += l2
                                }
                                else -> pos = end
                            }
                        }
                        // type 1 = 一般片段、4 = 使用者定義；控制符號（2/3）不拿來斷詞
                        val p = piece
                        if (p != null && (type == 1 || type == 4)) {
                            pieceScores[p] = score
                            if (p.length > maxPieceLen) maxPieceLen = p.length
                        }
                    }
                    pos = end
                }
                else -> return
            }
        }
    }
}
