package dev.solarmonitoring.domain.plant;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.domain.plant.ProvinceCoordinates.LatLng;
import org.junit.jupiter.api.Test;

class ProvinceCoordinatesTest {

  @Test
  void 시도_짧은_이름의_대표_좌표() {
    assertThat(ProvinceCoordinates.of("전남 해남군")).isEqualTo(new LatLng(34.87, 126.99));
    assertThat(ProvinceCoordinates.of("  경기 여주시 ")).isEqualTo(new LatLng(37.41, 127.52));
  }

  @Test
  void 긴_이름도_같은_좌표() {
    assertThat(ProvinceCoordinates.of("전라남도 해남군")).isEqualTo(ProvinceCoordinates.of("전남"));
    assertThat(ProvinceCoordinates.of("제주특별자치도 서귀포시")).isEqualTo(ProvinceCoordinates.of("제주 제주시"));
  }

  @Test
  void 모르는_시도는_국토_중앙() {
    assertThat(ProvinceCoordinates.of("어딘가 마을")).isEqualTo(ProvinceCoordinates.DEFAULT);
    assertThat(ProvinceCoordinates.of("")).isEqualTo(ProvinceCoordinates.DEFAULT);
    assertThat(ProvinceCoordinates.of(null)).isEqualTo(ProvinceCoordinates.DEFAULT);
  }

  @Test
  void 모든_대표_좌표는_국내_범위() {
    for (String p :
        new String[] {
          "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북",
          "경남", "제주"
        }) {
      LatLng c = ProvinceCoordinates.of(p);
      assertThat(c).isNotEqualTo(ProvinceCoordinates.DEFAULT);
      assertThat(c.latitude()).isBetween(33.0, 38.7);
      assertThat(c.longitude()).isBetween(124.5, 131.0);
    }
  }
}
