plugins {
    id("com.android.library")
    kotlin("plugin.compose")
}

android {
    namespace = "io.github.gitguy268.glassform"
    compileSdk { version = release(37) { minorApiLevel = 1 } }
    defaultConfig { minSdk = 23 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    sourceSets["main"].kotlin.directories.add("../common")
}

dependencies {
    api("androidx.compose.foundation:foundation:1.13.1")
}
