plugins {
    `java-library`
}

group = "io.github.gitguy268"
version = "0.1.0"

tasks.withType<JavaCompile> {
    options.release = 22
}

// The test is a plain program, so it needs no test library.
val checkGlass by tasks.registering(JavaExec::class) {
    classpath = sourceSets["test"].runtimeClasspath
    mainClass = "GlassformTest"
    jvmArgs("--enable-native-access=ALL-UNNAMED")
}

tasks.test {
    enabled = false
}

tasks.check {
    dependsOn(checkGlass)
}
