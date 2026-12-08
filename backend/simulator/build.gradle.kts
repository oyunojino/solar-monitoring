plugins { alias(libs.plugins.spring.boot) }

dependencies {
  implementation(project(":domain"))
  implementation("org.springframework.boot:spring-boot-starter-webmvc")
  implementation("org.springframework.boot:spring-boot-starter-actuator")
  implementation("org.springframework.boot:spring-boot-starter-kafka")
  // 기준 정보와 시뮬레이터 설정을 읽기 전용으로 읽는다.
  implementation("org.springframework.boot:spring-boot-starter-jdbc")
  runtimeOnly("org.postgresql:postgresql")

  testImplementation(project(":test-support"))
  testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
  // 테스트 DB에 스키마와 데모 데이터를 넣는다(운영에서는 api가 맡는다).
  testImplementation("org.springframework.boot:spring-boot-starter-flyway")
  testImplementation("org.flywaydb:flyway-database-postgresql")
  testRuntimeOnly(project(":schema"))
}
