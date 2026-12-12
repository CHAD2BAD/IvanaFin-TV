pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // the FFmpeg sound decoder (DTS, TrueHD...) - needs a GitHub token in ~/.gradle/gradle.properties
        maven("https://maven.pkg.github.com/damontecres/wholphin-extensions") {
            name = "WholphinExtensions"
            credentials(PasswordCredentials::class)
            content { includeGroupByRegex("com\\.github\\.damontecres\\..*") }
        }
    }
}
rootProject.name = "IvanaFin"
include(":app")
