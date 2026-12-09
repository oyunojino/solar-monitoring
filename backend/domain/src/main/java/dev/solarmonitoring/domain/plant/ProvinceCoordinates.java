package dev.solarmonitoring.domain.plant;

import java.util.Map;

/**
 * 시·도 대표 좌표 (PLNT-003). 등록 화면은 좌표를 받지 않으므로 위치의 시·도로 정한다. 좌표는 시뮬레이터의 일사량 계산에만 쓰여 시·도 단위로 충분하다. 모르는
 * 시·도면 국토 중앙 좌표를 쓴다.
 */
public final class ProvinceCoordinates {

  public record LatLng(double latitude, double longitude) {}

  /** 국토 중앙(충북 괴산 부근) */
  public static final LatLng DEFAULT = new LatLng(36.5, 127.8);

  private static final Map<String, LatLng> SHORT =
      Map.ofEntries(
          Map.entry("서울", new LatLng(37.57, 126.98)),
          Map.entry("부산", new LatLng(35.18, 129.08)),
          Map.entry("대구", new LatLng(35.87, 128.6)),
          Map.entry("인천", new LatLng(37.46, 126.71)),
          Map.entry("광주", new LatLng(35.16, 126.85)),
          Map.entry("대전", new LatLng(36.35, 127.38)),
          Map.entry("울산", new LatLng(35.54, 129.31)),
          Map.entry("세종", new LatLng(36.48, 127.29)),
          Map.entry("경기", new LatLng(37.41, 127.52)),
          Map.entry("강원", new LatLng(37.82, 128.16)),
          Map.entry("충북", new LatLng(36.8, 127.7)),
          Map.entry("충남", new LatLng(36.52, 126.8)),
          Map.entry("전북", new LatLng(35.72, 127.15)),
          Map.entry("전남", new LatLng(34.87, 126.99)),
          Map.entry("경북", new LatLng(36.49, 128.89)),
          Map.entry("경남", new LatLng(35.46, 128.21)),
          Map.entry("제주", new LatLng(33.49, 126.5)));

  /** 긴 이름 → 짧은 이름 */
  private static final Map<String, String> ALIAS =
      Map.ofEntries(
          Map.entry("서울특별시", "서울"),
          Map.entry("서울시", "서울"),
          Map.entry("부산광역시", "부산"),
          Map.entry("부산시", "부산"),
          Map.entry("대구광역시", "대구"),
          Map.entry("대구시", "대구"),
          Map.entry("인천광역시", "인천"),
          Map.entry("인천시", "인천"),
          Map.entry("광주광역시", "광주"),
          Map.entry("대전광역시", "대전"),
          Map.entry("대전시", "대전"),
          Map.entry("울산광역시", "울산"),
          Map.entry("울산시", "울산"),
          Map.entry("세종특별자치시", "세종"),
          Map.entry("세종시", "세종"),
          Map.entry("경기도", "경기"),
          Map.entry("강원도", "강원"),
          Map.entry("강원특별자치도", "강원"),
          Map.entry("충청북도", "충북"),
          Map.entry("충청남도", "충남"),
          Map.entry("전라북도", "전북"),
          Map.entry("전북특별자치도", "전북"),
          Map.entry("전라남도", "전남"),
          Map.entry("경상북도", "경북"),
          Map.entry("경상남도", "경남"),
          Map.entry("제주도", "제주"),
          Map.entry("제주특별자치도", "제주"));

  private ProvinceCoordinates() {}

  /** 위치("전남 해남군")의 시·도 대표 좌표 */
  public static LatLng of(String region) {
    String province = PlantRules.provinceOf(region == null ? "" : region);
    LatLng found = SHORT.get(ALIAS.getOrDefault(province, province));
    return found == null ? DEFAULT : found;
  }
}
