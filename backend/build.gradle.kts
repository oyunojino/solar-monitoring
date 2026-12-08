plugins {
  alias(libs.plugins.spring.boot) apply false
  alias(libs.plugins.spotless) apply false
}

val springBootBom = libs.spring.boot.bom
val googleJavaFormat = libs.versions.google.java.format.get()

subprojects {
  group = "dev.solarmonitoring"
  version = "0.0.1-SNAPSHOT"

  apply(plugin = "java-library")
  apply(plugin = "com.diffplug.spotless")

  repositories { mavenCentral() }

  extensions.configure<JavaPluginExtension> {
    toolchain { languageVersion = JavaLanguageVersion.of(21) }
  }

  // 버전은 Spring Boot BOM 하나로 맞춘다.
  dependencies {
    val bom = platform(springBootBom)
    "implementation"(bom)
    "testImplementation"(bom)
    "testImplementation"("org.springframework.boot:spring-boot-starter-test")
    "testRuntimeOnly"("org.junit.platform:junit-platform-launcher")
  }

  tasks.withType<JavaCompile>().configureEach { options.compilerArgs.add("-parameters") }

  tasks.withType<Test>().configureEach { useJUnitPlatform() }

  extensions.configure<com.diffplug.gradle.spotless.SpotlessExtension> {
    java {
      googleJavaFormat(googleJavaFormat)
      removeUnusedImports()
      trimTrailingWhitespace()
      endWithNewline()
    }
  }
}
