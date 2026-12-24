// Newer than the one that comes with the Android Gradle plugin, which cannot read what Kotlin 2.5 writes.
buildscript {
    dependencies {
        classpath("com.android.tools:r8:9.5.39")
    }
    repositories {
        google()
        mavenCentral()
    }
}

plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.jetbrains.kotlin.android) apply false
    alias(libs.plugins.jetbrains.kotlin.compose) apply false
    alias(libs.plugins.jetbrains.kotlin.serialization) apply false
    alias(libs.plugins.ksp) apply false
}
