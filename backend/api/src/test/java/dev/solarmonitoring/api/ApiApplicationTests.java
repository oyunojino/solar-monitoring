package dev.solarmonitoring.api;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
class ApiApplicationTests {

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;

  @Test
  void DB와_Redis에_연결되면_헬스체크가_UP이다() {
    assertThat(mvc.get().uri("/actuator/health"))
        .hasStatusOk()
        .bodyJson()
        .extractingPath("$.status")
        .isEqualTo("UP");
  }

  @Test
  void Flyway가_TimescaleDB_확장을_켠다() {
    var count =
        jdbc.queryForObject(
            "select count(*) from pg_extension where extname = 'timescaledb'", Integer.class);
    assertThat(count).isEqualTo(1);
  }
}
