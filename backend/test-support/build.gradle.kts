// 앱 모듈 테스트가 함께 쓰는 Testcontainers 설정
dependencies {
  api(platform(libs.spring.boot.bom))
  api("org.springframework.boot:spring-boot-testcontainers")
  api("org.testcontainers:testcontainers-postgresql")
  api("org.testcontainers:testcontainers-kafka")
}
