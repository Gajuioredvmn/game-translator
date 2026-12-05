import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.gtrans.assistant"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.gtrans.assistant"
        minSdk = 34
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        ndk { abiFilters += listOf("arm64-v8a") }
        externalNativeBuild {
            cmake {
                arguments += listOf("-DCMAKE_BUILD_TYPE=Release")
                // 留下行號資訊（只在沒去符號的那份裡；裝到手機的 APK 一樣會去掉，不會變大）
                cFlags += listOf("-g1")
                cppFlags += listOf("-g1")
            }
        }
    }

    // llama.cpp 引擎（GGUF 模型）
    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }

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

    // NPU 函式庫放在 assets 裡，不壓縮才能直接複製、查大小
    androidResources {
        noCompress += listOf("so")
    }

    packaging {
        jniLibs {
            useLegacyPackaging = true
            pickFirsts += listOf("**/libc++_shared.so")
        }
        resources {
            excludes += listOf("META-INF/DEPENDENCIES", "META-INF/LICENSE*", "META-INF/NOTICE*", "META-INF/*.md", "META-INF/INDEX.LIST")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
        freeCompilerArgs.add("-Xskip-metadata-version-check")
    }
}

// MediaPipe 生圖需要完整版 protobuf（完整版也包含精簡版的內容），不要兩個版本打架
configurations.all {
    exclude(group = "com.google.protobuf", module = "protobuf-javalite")
}

dependencies {
    implementation("com.google.protobuf:protobuf-java:4.26.1")
    // 手機離線 AI（Gemma 4，支援文字、圖片、聲音）
    implementation("com.google.ai.edge.litertlm:litertlm-android:0.20.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    // 聲紋辨識（pyannote 模型）
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.20.0")
    // 生圖（Stable Diffusion 1.5，手機 GPU）
    // 解開 sherpa-onnx 的 .tar.bz2 模型包
    implementation("org.apache.commons:commons-compress:1.27.1")
    implementation("com.google.mediapipe:tasks-vision-image-generator:0.10.26.1")
}
