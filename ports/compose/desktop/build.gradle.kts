plugins {
    kotlin("jvm")
    kotlin("plugin.compose")
    id("org.jetbrains.compose")
}

kotlin {
    jvmToolchain { languageVersion.set(JavaLanguageVersion.of(System.getProperty("java.specification.version"))) }
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
    sourceSets.main { kotlin.srcDir("../common") }
}
java { targetCompatibility = JavaVersion.VERSION_17 }

dependencies {
    api(compose.foundation)
    testImplementation(compose.desktop.currentOs)
    testImplementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
}

// Draws the scenes of fidelity/scenes.json: gradle desktop:scenes -Pout=/folder
tasks.register<JavaExec>("scenes") {
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("ScenesKt")
    args(rootDir.resolve("../../fidelity"), providers.gradleProperty("out").getOrElse("$rootDir/build/scenes"))
}
