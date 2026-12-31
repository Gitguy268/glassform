pluginManagement { repositories { gradlePluginPortal(); google(); mavenCentral() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }

rootProject.name = "glassform-compose"
include("desktop")
// Android needs its SDK, also only to configure the project.
if (System.getenv("ANDROID_HOME") != null) include("android")
