plugins { alias(libs.plugins.spring.boot) }

dependencies {
  implementation(project(":domain"))
  implementation("org.springframework.boot:spring-boot-starter-webmvc")
  implementation("org.springframework.boot:spring-boot-starter-actuator")
  implementation("org.springframework.boot:spring-boot-starter-kafka")

  testImplementation(project(":test-support"))
  testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
}
