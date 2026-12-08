import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    id("kotlin-android")
    id("dev.flutter.flutter-gradle-plugin")
}

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
val hasCustomKeystore = keystorePropertiesFile.exists()
if (hasCustomKeystore) {
    FileInputStream(keystorePropertiesFile).use { keystoreProperties.load(it) }
}

android {
    namespace = "com.persiaping.app"
    compileSdk = 36

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_21.toString()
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
}

flutter {
    source = "../.."
}

dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.google.android.play:integrity:1.4.0")
}
