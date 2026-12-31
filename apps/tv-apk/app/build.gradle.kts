plugins {
    id("com.android.application")
}

android {
    namespace = "com.funtime.tv"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.funtime.tv"
        minSdk = 23
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            // Sideload-friendly: sign release builds with the local debug key too.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
