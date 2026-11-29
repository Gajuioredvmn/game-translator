import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.gtrans.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.gtrans.app"
        // 需要 Android 14 以上：用無障礙服務的「單一視窗截圖」，截圖裡不會出現我們自己蓋上去的中文
        minSdk = 34
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        ndk {
            abiFilters += listOf("arm64-v8a")
        }
    }

    // 固定的簽名金鑰：每次更新都能直接覆蓋安裝，不用先解除安裝（模型才不會被刪掉）
    signingConfigs {
        create("fixed") {
            storeFile = file("release.keystore")
            storePassword = "gametrans"
            keyAlias = "gametrans"
            keyPassword = "gametrans"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("fixed")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        // 高通 GenieX 的外掛要從 App 的原生函式庫資料夾直接載入
        jniLibs {
            useLegacyPackaging = true
            pickFirsts += listOf("**/libc++_shared.so")
        }
        resources {
            excludes += listOf(
                "META-INF/DEPENDENCIES",
                "META-INF/LICENSE*",
                "META-INF/NOTICE*",
                "META-INF/*.md",
                "META-INF/INDEX.LIST",
            )
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
        freeCompilerArgs.add("-Xskip-metadata-version-check")
    }
}

dependencies {
    // 手機離線 AI（Gemma 4）
    implementation("com.google.ai.edge.litertlm:litertlm-android:0.20.0")
    // OpusMT 英翻中（傳統翻譯模型，ONNX）
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.20.0")
    // 高通 GenieX（Qwen3 0.6B，NPU 加速）
    implementation("com.qualcomm.qti:geniex-android:0.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    // 離線英文文字辨識
    implementation("com.google.mlkit:text-recognition:16.0.1")
    // 簡體 -> 台灣繁體 保險轉換
    implementation("com.github.houbb:opencc4j:1.13.1")
}
