# 서비스 이미지(api, ingest, simulator 공통). 먼저 ./gradlew build로 jar를 만든 뒤
#   docker build --build-arg MODULE=api -t solar-monitoring-api .
FROM eclipse-temurin:21-jre

ARG MODULE
RUN groupadd --system app && useradd --system --gid app app
WORKDIR /app
COPY ${MODULE}/build/libs/${MODULE}-0.0.1-SNAPSHOT.jar app.jar
USER app

# 메모리 상한은 컨테이너 설정(JAVA_TOOL_OPTIONS)으로 준다.
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
