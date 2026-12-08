import com.android.build.api.dsl.ApplicationExtension
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    // AGP 9 uses the new ApplicationExtension DSL and Kotlin compilerOptions;
    // do not apply the legacy kotlin-android plugin here.
    id("dev.flutter.flutter-gradle-plugin")
}

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
val hasCustomKeystore = keystorePropertiesFile.exists()
if (hasCustomKeystore) {
    FileInputStream(keystorePropertiesFile).use { keystoreProperties.load(it) }
}

extensions.configure<ApplicationExtension> {
    namespace = "com.persiaping.app"
    compileSdk = 36

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    buildFeatures {
        buildConfig = true
    }

    defaultConfig {
        applicationId = "com.persiaping.app"
        minSdk = 24
        targetSdk = 35
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (hasCustomKeystore) {
            create("persiaKeystore") {
                val storePass = keystoreProperties.getProperty("storePassword") ?: ""
                keyAlias = keystoreProperties.getProperty("keyAlias") ?: "persiaping"
                keyPassword = keystoreProperties.getProperty("keyPassword") ?: storePass
                storePassword = storePass
                storeFile = file(
                    keystoreProperties.getProperty("storeFile") ?: "persiaping-release.jks"
                )
            }
        }
    }

    buildTypes {
        getByName("debug") {
            // Sign debug APKs with the same release keystore when available so SHA-1 stays
            // identical for Google Sign-In across debug and release builds.
            if (hasCustomKeystore) {
                signingConfig = signingConfigs.getByName("persiaKeystore")
            }
            isMinifyEnabled = false
            isShrinkResources = false
        }
        getByName("release") {
            signingConfig = if (hasCustomKeystore) {
                signingConfigs.getByName("persiaKeystore")
            } else {
                signingConfigs.getByName("debug")
            }
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_21)
    }
}

flutter {
    source = "../.."
}

// Fail fast with an actionable message if libbox.aar has not been built into android/app/libs/
val verifyLibboxAar = tasks.register("verifyLibboxAar") {
    doLast {
        val libboxFile = file("libs/libbox.aar")
        if (!libboxFile.exists() || libboxFile.length() == 0L) {
            throw GradleException(
                "Missing required sing-box core at ${libboxFile.absolutePath}. " +
                    "Build it from SagerNet/sing-box v1.11.15 using flutter_app/scripts/build_libbox.sh " +
                    "(or let the GitHub Actions build-libbox job produce it)."
            )
        }
    }
}

tasks.named("preBuild") {
    dependsOn(verifyLibboxAar)
}

dependencies {
    // Official SagerNet/sing-box v1.11.15 core built via gomobile (android/app/libs/libbox.aar)
    implementation(fileTree(mapOf("dir" to "libs", "include" to listOf("*.aar", "*.jar"))))
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.google.android.play:integrity:1.4.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
