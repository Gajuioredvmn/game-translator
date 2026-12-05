// llama.cpp 的 JNI 包裝：載入 GGUF、套聊天格式、串流產生文字。
#include <jni.h>
#include <android/log.h>
#include <android/set_abort_message.h>
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <mutex>
#include <string>
#include <vector>
#include "llama.h"
#include "mtmd.h"
#include "mtmd-helper.h"

#define TAG "llamajni"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)

namespace {

struct Session {
    llama_model *model = nullptr;
    llama_context *ctx = nullptr;
    const llama_vocab *vocab = nullptr;
    std::vector<llama_token> past;   // 已經在 KV cache 裡的 token
    std::atomic<bool> cancel{false};
    int n_ctx = 4096;
    int n_threads = 4;
    mtmd_context *mctx = nullptr;    // 看圖模組
    bool dirty = false;              // KV cache 裡有圖片，下次要全部重算
    // 固定的運算執行緒：一組產生文字用，一組讀題目用（多兩顆核心）
    ggml_threadpool *tp = nullptr;
    ggml_threadpool *tp_batch = nullptr;
};

std::string g_error;

// ---------- 診斷：引擎的訊息寫到檔案，當掉的原因下次開 App 看得到 ----------
FILE *g_logf = nullptr;
std::mutex g_log_mu;

void log_write(const char *prefix, const char *text, bool flush) {
    std::lock_guard<std::mutex> lk(g_log_mu);
    if (!g_logf || !text) return;
    if (prefix) fputs(prefix, g_logf);
    fputs(text, g_logf);
    if (flush) fflush(g_logf);
}

void on_llama_log(enum ggml_log_level level, const char *text, void *) {
    if (level == GGML_LOG_LEVEL_DEBUG || !text) return;
    size_t n = strlen(text);
    const char *prefix = level == GGML_LOG_LEVEL_ERROR ? "E " : level == GGML_LOG_LEVEL_WARN ? "W " : nullptr;
    log_write(prefix, text, n > 0 && text[n - 1] == '\n');
}

// ggml 的 GGML_ASSERT 失敗：把訊息留在紀錄檔和系統的當機紀錄裡（原本只印到看不到的地方）
void on_ggml_abort(const char *message) {
    log_write("\nABORT ", message ? message : "?", false);
    log_write(nullptr, "\n", true);
    if (message) android_set_abort_message(message);
    __android_log_print(ANDROID_LOG_FATAL, "llamajni", "ggml abort: %s", message ? message : "?");
}

std::terminate_handler g_prev_terminate = nullptr;

// C++ 的 std::terminate（沒接住的例外等）：先記下原因再照原本的方式結束
void on_terminate() {
    char buf[600];
    snprintf(buf, sizeof(buf), "std::terminate in llamajni: no active exception");
    if (std::exception_ptr e = std::current_exception()) {
        try { std::rethrow_exception(e); }
        catch (const std::exception &ex) { snprintf(buf, sizeof(buf), "std::terminate in llamajni: uncaught exception: %s", ex.what()); }
        catch (...) { snprintf(buf, sizeof(buf), "std::terminate in llamajni: uncaught non-standard exception"); }
    }
    log_write("\nTERMINATE ", buf, false);
    log_write(nullptr, "\n", true);
    android_set_abort_message(buf);
    __android_log_print(ANDROID_LOG_FATAL, "llamajni", "%s", buf);
    if (g_prev_terminate) g_prev_terminate();
    abort();
}

std::string jstr(JNIEnv *env, jstring s) {
    if (!s) return {};
    const char *c = env->GetStringUTFChars(s, nullptr);
    std::string out(c);
    env->ReleaseStringUTFChars(s, c);
    return out;
}

// Java 端字串一律用 UTF-8 bytes 傳，避免 4-byte 字元（emoji）出錯
std::string jbytes(JNIEnv *env, jbyteArray a) {
    if (!a) return {};
    jsize n = env->GetArrayLength(a);
    std::string out(n, '\0');
    env->GetByteArrayRegion(a, 0, n, reinterpret_cast<jbyte *>(&out[0]));
    return out;
}

jbyteArray tobytes(JNIEnv *env, const std::string &s) {
    jbyteArray a = env->NewByteArray((jsize) s.size());
    env->SetByteArrayRegion(a, 0, (jsize) s.size(), reinterpret_cast<const jbyte *>(s.data()));
    return a;
}

bool decode_tokens(Session *s, const std::vector<llama_token> &toks, size_t from) {
    const int n_batch = 512;
    for (size_t i = from; i < toks.size(); i += n_batch) {
        int n = (int) std::min((size_t) n_batch, toks.size() - i);
        llama_batch b = llama_batch_get_one(const_cast<llama_token *>(toks.data() + i), n);
        if (llama_decode(s->ctx, b) != 0) return false;
        if (s->cancel.load()) return false;
    }
    return true;
}


// 產生文字直到停止詞／結束；回傳產生的內容
std::string sample_loop(JNIEnv *env, Session *s, jint max_tokens, jfloat temp, jfloat penalty, jobjectArray stops, jobject cb) {
    llama_sampler *smpl = llama_sampler_chain_init(llama_sampler_chain_default_params());
    // 聊天：避免玩久了一直重複同樣的字句（越玩越亂）。
    // 寫程式／JSON 不能用：程式本來就一直重複 ; ) } 和變數名稱，一罰就會寫出拼錯的名稱和壞掉的括號
    if (penalty > 1.001f)
        llama_sampler_chain_add(smpl, llama_sampler_init_penalties(llama_vocab_n_tokens(s->vocab), 256, penalty, 0.0f, 0.0f));
    if (temp <= 0.01f) {
        llama_sampler_chain_add(smpl, llama_sampler_init_greedy());
    } else {
        llama_sampler_chain_add(smpl, llama_sampler_init_top_k(40));
        llama_sampler_chain_add(smpl, llama_sampler_init_top_p(0.95f, 1));
        llama_sampler_chain_add(smpl, llama_sampler_init_temp(temp));
        llama_sampler_chain_add(smpl, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));
    }
    jclass cls = env->GetObjectClass(cb);
    jmethodID onText = env->GetMethodID(cls, "onText", "([B)V");
    std::vector<std::string> stop;
    if (stops) for (jsize i = 0; i < env->GetArrayLength(stops); i++)
        stop.push_back(jstr(env, (jstring) env->GetObjectArrayElement(stops, i)));
    std::string out;
    char piece[256];
    for (int i = 0; i < max_tokens && !s->cancel.load(); i++) {
        llama_token t = llama_sampler_sample(smpl, s->ctx, -1);
        if (llama_vocab_is_eog(s->vocab, t)) break;
        int len = llama_token_to_piece(s->vocab, t, piece, sizeof(piece), 0, true);
        std::string ps = len > 0 ? std::string(piece, len) : std::string();
        bool hit = false;
        for (auto &st : stop) if (!st.empty() && ps == st) { hit = true; break; }
        if (hit) break;
        out += ps;
        if ((int) s->past.size() + 1 >= s->n_ctx) break;
        llama_batch b = llama_batch_get_one(&t, 1);
        if (llama_decode(s->ctx, b) != 0) break;
        s->past.push_back(t);
        if (i % 2 == 0) {
            jbyteArray a = tobytes(env, out);
            env->CallVoidMethod(cb, onText, a);
            env->DeleteLocalRef(a);
            // Kotlin 那邊顯示進度時出錯：不能帶著錯誤繼續呼叫 JNI（系統會直接把 App 關掉），清掉、停止產生
            if (env->ExceptionCheck()) { env->ExceptionDescribe(); env->ExceptionClear(); log_write("W ", "progress callback threw; generation stopped\n", true); break; }
        }
    }
    llama_sampler_free(smpl);
    return out;
}
} // namespace

extern "C" {

JNIEXPORT jlong JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeLoad(JNIEnv *env, jobject, jstring path, jint n_ctx, jint n_threads) {
    static bool inited = false;
    if (!inited) { llama_backend_init(); inited = true; }
    auto *s = new Session();
    s->n_ctx = n_ctx;
    s->n_threads = n_threads;
    llama_model_params mp = llama_model_default_params();
    mp.n_gpu_layers = 0;
    // 省記憶體：模型檔用對映的方式讀（系統缺記憶體時可以先丟掉、需要再從儲存空間讀回來，
    // 不會因此把 App 殺掉）；MoE 專家只在用到時才讀；不另外複製一份重排過的權重
    mp.load_mode = LLAMA_LOAD_MODE_MMAP;
    mp.lazy_mode = LLAMA_LAZY_MODE_OFF; // 「用到才讀」在長題目時會讓引擎當掉，關掉
    mp.use_extra_bufts = false;
    std::string p = jstr(env, path);
    s->model = llama_model_load_from_file(p.c_str(), mp);
    if (!s->model) { g_error = "模型檔讀不進來（格式不支援或檔案不完整）"; delete s; return 0; }
    llama_context_params cp = llama_context_default_params();
    cp.n_ctx = n_ctx;
    cp.n_batch = 512;
    cp.n_threads = n_threads;
    cp.n_threads_batch = n_threads + 2; // 讀題目（prefill）多用兩顆核心
    cp.flash_attn_type = LLAMA_FLASH_ATTN_TYPE_AUTO; // 手機上省記憶體、長對話較快
    s->ctx = llama_init_from_model(s->model, cp);
    if (!s->ctx) { // 有些模型不支援壓縮快取：退回一般設定再試
        cp.type_k = GGML_TYPE_F16; cp.type_v = GGML_TYPE_F16;
        s->ctx = llama_init_from_model(s->model, cp);
    }
    if (!s->ctx) { g_error = "記憶體不夠，無法建立對話"; llama_model_free(s->model); delete s; return 0; }
    // 運算執行緒固定開一組就好。沒有這段的話，引擎每算一個字都會重新開、關一次執行緒
    //（寫一篇遊戲程式就是幾萬次），比較慢，記憶體吃緊時還可能開不出執行緒而整個當掉。
    {
        ggml_threadpool_params tpp = ggml_threadpool_params_default(n_threads);
        ggml_threadpool_params tpb = ggml_threadpool_params_default(n_threads + 2);
        s->tp = ggml_threadpool_new(&tpp);
        s->tp_batch = ggml_threadpool_new(&tpb);
        if (s->tp && s->tp_batch) llama_attach_threadpool(s->ctx, s->tp, s->tp_batch);
    }
    s->vocab = llama_model_get_vocab(s->model);
    LOGI("loaded %s", p.c_str());
    return reinterpret_cast<jlong>(s);
}

// 引擎的訊息寫到這個檔案（每次開 App 第一次載入模型前呼叫一次）
JNIEXPORT void JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeLogFile(JNIEnv *env, jobject, jstring path) {
    std::string p = jstr(env, path);
    {
        std::lock_guard<std::mutex> lk(g_log_mu);
        if (g_logf) fclose(g_logf);
        g_logf = fopen(p.c_str(), "w");
    }
    static bool hooked = false;
    if (!hooked) {
        hooked = true;
        llama_log_set(on_llama_log, nullptr);
        ggml_set_abort_callback(on_ggml_abort);
        g_prev_terminate = std::set_terminate(on_terminate);
    }
}

JNIEXPORT jstring JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeLastError(JNIEnv *env, jobject) {
    return env->NewStringUTF(g_error.c_str());
}

// 用模型自帶的聊天格式組 prompt；不支援就回傳 null（Kotlin 端改用通用格式）
JNIEXPORT jbyteArray JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeTemplate(JNIEnv *env, jobject, jlong h, jobjectArray roles, jobjectArray contents) {
    auto *s = reinterpret_cast<Session *>(h);
    const char *tmpl = llama_model_chat_template(s->model, nullptr);
    if (!tmpl) return nullptr;
    jsize n = env->GetArrayLength(roles);
    std::vector<std::string> r(n), c(n);
    std::vector<llama_chat_message> msgs(n);
    for (jsize i = 0; i < n; i++) {
        r[i] = jstr(env, (jstring) env->GetObjectArrayElement(roles, i));
        c[i] = jbytes(env, (jbyteArray) env->GetObjectArrayElement(contents, i));
    }
    for (jsize i = 0; i < n; i++) msgs[i] = {r[i].c_str(), c[i].c_str()};
    std::vector<char> buf(16384);
    int len = llama_chat_apply_template(tmpl, msgs.data(), msgs.size(), true, buf.data(), (int) buf.size());
    if (len > (int) buf.size()) {
        buf.resize(len + 1);
        len = llama_chat_apply_template(tmpl, msgs.data(), msgs.size(), true, buf.data(), (int) buf.size());
    }
    if (len < 0) return nullptr;
    return tobytes(env, std::string(buf.data(), len));
}

// 產生回答。prompt 是整段對話；跟上次相同的開頭會沿用，不用重算。
// 回傳：產生的文字（UTF-8 bytes）；null = 對話太長（Kotlin 端要刪掉舊內容再試）
static jbyteArray generate_impl(JNIEnv *env, jlong h, jbyteArray prompt_bytes,
                               jint max_tokens, jfloat temp, jfloat penalty, jobjectArray stops, jobject cb);

// 引擎丟出 C++ 例外時不要讓整個 App 當掉：接住、記下原因、回傳 null
JNIEXPORT jbyteArray JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeGenerate(JNIEnv *env, jobject, jlong h, jbyteArray prompt_bytes,
                                               jint max_tokens, jfloat temp, jfloat penalty, jobjectArray stops, jobject cb) {
    g_error.clear();
    try {
        return generate_impl(env, h, prompt_bytes, max_tokens, temp, penalty, stops, cb);
    } catch (const std::exception &e) {
        g_error = std::string("引擎錯誤：") + e.what();
    } catch (...) {
        g_error = "引擎錯誤（未知）";
    }
    __android_log_print(ANDROID_LOG_ERROR, "llamajni", "%s", g_error.c_str());
    auto *s = reinterpret_cast<Session *>(h);
    try { llama_memory_clear(llama_get_memory(s->ctx), true); } catch (...) {}
    s->past.clear();
    if (env->ExceptionCheck()) env->ExceptionClear();
    return nullptr;
}

static jbyteArray generate_impl(JNIEnv *env, jlong h, jbyteArray prompt_bytes,
                               jint max_tokens, jfloat temp, jfloat penalty, jobjectArray stops, jobject cb) {
    auto *s = reinterpret_cast<Session *>(h);
    s->cancel = false;
    std::string prompt = jbytes(env, prompt_bytes);
    llama_memory_t mem = llama_get_memory(s->ctx);
    if (s->dirty) { llama_memory_clear(mem, true); s->past.clear(); s->dirty = false; }
    // 整段對話每次都從頭斷詞（含開頭 token），跟上次相同的部分會沿用
    int n = -llama_tokenize(s->vocab, prompt.c_str(), (int) prompt.size(), nullptr, 0, true, true);
    std::vector<llama_token> toks(n);
    llama_tokenize(s->vocab, prompt.c_str(), (int) prompt.size(), toks.data(), n, true, true);
    // 題目本身太長才放棄；要寫的字數超過剩下的空間就縮短（不要整個失敗）
    int room = s->n_ctx - (int) toks.size() - 8;
    if (room < 64) return nullptr;
    if (max_tokens > room) max_tokens = room;
    // 找跟上次相同的開頭
    size_t keep = 0;
    while (keep < s->past.size() && keep < toks.size() && s->past[keep] == toks[keep]) keep++;
    if (keep == toks.size() && keep > 0) keep--; // 至少重算最後一個，才拿得到下一個字的機率
    // 刪掉不同的部分；滑動視窗模型（GPT-OSS、Gemma、Cohere…）舊的記憶可能已經丟掉，
    // 接不上就整段重算，不然引擎會當掉
    bool ok = llama_memory_seq_rm(mem, 0, (llama_pos) keep, -1);
    if (ok && keep > 0) {
        int n_swa = llama_model_n_swa(s->model);
        llama_pos pmin = llama_memory_seq_pos_min(mem, 0);
        if (n_swa > 0 && pmin > std::max(0, (int) keep - n_swa)) ok = false;
        if (pmin < 0) ok = false; // 記憶是空的
    }
    if (!ok) { llama_memory_clear(mem, true); keep = 0; }
    s->past.resize(keep);
    if (!decode_tokens(s, toks, keep)) {
        llama_memory_clear(mem, true);
        s->past.clear();
        g_error = s->cancel ? "已停止" : "計算失敗";
        return tobytes(env, "");
    }
    s->past = toks;

    return tobytes(env, sample_loop(env, s, max_tokens, temp, penalty, stops, cb));
}

// 載入看圖模組（mmproj）
JNIEXPORT jboolean JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeLoadVision(JNIEnv *env, jobject, jlong h, jstring path) {
    auto *s = reinterpret_cast<Session *>(h);
    mtmd_context_params p = mtmd_context_params_default();
    p.use_gpu = false;
    p.n_threads = s->n_threads;
    p.print_timings = false;
    std::string ps = jstr(env, path);
    s->mctx = mtmd_init_from_file(ps.c_str(), s->model, p);
    if (!s->mctx) { g_error = "看圖模組載入失敗"; return JNI_FALSE; }
    return JNI_TRUE;
}

JNIEXPORT jstring JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeMarker(JNIEnv *env, jobject) {
    return env->NewStringUTF(mtmd_default_marker());
}

// 帶一張圖的問答：prompt 裡要有一個圖片標記；rgb 是 w*h*3 的像素
static jbyteArray generate_image_impl(JNIEnv *env, jlong h, jbyteArray prompt_bytes, jbyteArray rgb, jint w, jint hgt,
                                     jint max_tokens, jfloat temp, jobjectArray stops, jobject cb);

JNIEXPORT jbyteArray JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeGenerateImage(JNIEnv *env, jobject, jlong h, jbyteArray prompt_bytes,
                                                      jbyteArray rgb, jint w, jint hgt,
                                                      jint max_tokens, jfloat temp, jobjectArray stops, jobject cb) {
    try {
        return generate_image_impl(env, h, prompt_bytes, rgb, w, hgt, max_tokens, temp, stops, cb);
    } catch (const std::exception &e) {
        g_error = std::string("引擎錯誤：") + e.what();
    } catch (...) {
        g_error = "引擎錯誤（未知）";
    }
    auto *s = reinterpret_cast<Session *>(h);
    try { llama_memory_clear(llama_get_memory(s->ctx), true); } catch (...) {}
    s->past.clear();
    if (env->ExceptionCheck()) env->ExceptionClear();
    return nullptr;
}

static jbyteArray generate_image_impl(JNIEnv *env, jlong h, jbyteArray prompt_bytes, jbyteArray rgb, jint w, jint hgt,
                                     jint max_tokens, jfloat temp, jobjectArray stops, jobject cb) {
    auto *s = reinterpret_cast<Session *>(h);
    if (!s->mctx) { g_error = "沒有看圖模組"; return nullptr; }
    s->cancel = false;
    std::string prompt = jbytes(env, prompt_bytes);
    std::string px = jbytes(env, rgb);
    llama_memory_clear(llama_get_memory(s->ctx), true);
    s->past.clear();
    s->dirty = true;
    mtmd_bitmap *bmp = mtmd_bitmap_init((uint32_t) w, (uint32_t) hgt, reinterpret_cast<const unsigned char *>(px.data()));
    mtmd_input_chunks *chunks = mtmd_input_chunks_init();
    mtmd_input_text txt;
    txt.text = prompt.c_str();
    txt.add_special = true;
    txt.parse_special = true;
    const mtmd_bitmap *bmps[1] = {bmp};
    int r = mtmd_tokenize(s->mctx, chunks, &txt, bmps, 1);
    mtmd_bitmap_free(bmp);
    if (r != 0) { mtmd_input_chunks_free(chunks); g_error = "圖片處理失敗"; return nullptr; }
    if ((int) mtmd_helper_get_n_tokens(chunks) + max_tokens >= s->n_ctx) {
        mtmd_input_chunks_free(chunks); g_error = "圖片加對話太長"; return nullptr;
    }
    llama_pos new_n_past = 0;
    r = mtmd_helper_eval_chunks(s->mctx, s->ctx, chunks, 0, 0, 512, true, &new_n_past);
    mtmd_input_chunks_free(chunks);
    if (r != 0) { g_error = "看圖計算失敗"; return nullptr; }
    // past 留空：位置由 KV cache 接著算；下次文字對話會因為 dirty 全部重算
    return tobytes(env, sample_loop(env, s, max_tokens, temp, 1.12f, stops, cb));
}

JNIEXPORT void JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeCancel(JNIEnv *, jobject, jlong h) {
    reinterpret_cast<Session *>(h)->cancel = true;
}

JNIEXPORT void JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeReset(JNIEnv *, jobject, jlong h) {
    auto *s = reinterpret_cast<Session *>(h);
    llama_memory_clear(llama_get_memory(s->ctx), true);
    s->past.clear();
}

JNIEXPORT void JNICALL
Java_com_gtrans_assistant_LlamaJni_nativeFree(JNIEnv *, jobject, jlong h) {
    auto *s = reinterpret_cast<Session *>(h);
    if (s->mctx) mtmd_free(s->mctx);
    if (s->ctx) { llama_detach_threadpool(s->ctx); llama_free(s->ctx); }
    if (s->tp_batch) ggml_threadpool_free(s->tp_batch);
    if (s->tp) ggml_threadpool_free(s->tp);
    if (s->model) llama_model_free(s->model);
    delete s;
}

}
