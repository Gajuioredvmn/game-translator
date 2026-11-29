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

    buildTypes {
        release {
            isMinifyEnabled = false
            // 用 debug 金鑰簽名，下載後可以直接安裝
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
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
    // 離線英文文字辨識
    implementation("com.google.mlkit:text-recognition:16.0.1")
    // 簡體 -> 台灣繁體 保險轉換
    implementation("com.github.houbb:opencc4j:1.13.1")
}
