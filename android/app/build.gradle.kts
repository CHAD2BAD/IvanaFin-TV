plugins { id("com.android.application") }

// build.ps1 -Only android passes these: the version (samsung/config.xml) and whether this is the test app
// that installs next to the old IvanaFin (its own id and name) or the one that replaces it
val ivfVersion = providers.gradleProperty("ivfVersion").getOrElse("0.0.0")
val ivfCode = providers.gradleProperty("ivfCode").getOrElse("1").toInt()
val ivfTest = providers.gradleProperty("ivfTest").getOrElse("true").toBoolean()
// the owner's PC for the Games tile, "uuid|name|app id|app name" - only in ~/.gradle/gradle.properties;
// without it the tile just opens Moonlight. Left out of a build for everyone (build.ps1 -Public).
val ivfPublic = providers.gradleProperty("ivfPublic").getOrElse("false").toBoolean()
val ivfGames = if (ivfPublic) "" else providers.gradleProperty("IVF_GAMES").getOrElse("")
// where newer versions are announced (Updater.kt); the test app can't be updated from there: it has another id
val ivfUpdates = providers.gradleProperty("ivfUpdates").getOrElse(if (ivfTest) "" else "https://api.github.com/repos/CHAD2BAD/IvanaFin-TV/releases/latest")

android {
    namespace = "org.ivanafin.tv"
    compileSdk = 37
    defaultConfig {
        applicationId = if (ivfTest) "com.chad2badfin.tv" else "com.chad2badfin.app"
        minSdk = 24
        targetSdk = 36
        versionCode = ivfCode
        versionName = ivfVersion
        resValue("string", "app_name", if (ivfTest) "IvanaFin New" else "IvanaFin")
        buildConfigField("String", "GAMES", "\"" + ivfGames + "\"")
        buildConfigField("String", "UPDATES", "\"" + ivfUpdates + "\"")
    }
    buildFeatures { buildConfig = true; resValues = true }
    signingConfigs {
        val store = providers.gradleProperty("IVF_RELEASE_STORE_FILE").orNull
        if (store != null) create("ivf") {
            storeFile = file(store)
            storePassword = providers.gradleProperty("IVF_RELEASE_STORE_PASSWORD").get()
            keyAlias = providers.gradleProperty("IVF_RELEASE_KEY_ALIAS").get()
            keyPassword = providers.gradleProperty("IVF_RELEASE_STORE_PASSWORD").get()
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("ivf") ?: signingConfigs.getByName("debug") // (your own build: installs, but not over a released one)
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    splits {
        abi { isEnable = true; reset(); include("armeabi-v7a", "arm64-v8a", "x86_64"); isUniversalApk = true }
    }
}

dependencies {
    val media3 = "1.11.1"
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-exoplayer-hls:$media3")
    implementation("androidx.media3:media3-session:$media3")
    implementation("androidx.media3:media3-ui:$media3")
    implementation("com.github.damontecres.wholphin.media3:decoder-ffmpeg:0.2.4")
}
