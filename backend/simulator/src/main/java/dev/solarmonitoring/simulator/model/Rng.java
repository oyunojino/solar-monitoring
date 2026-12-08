package dev.solarmonitoring.simulator.model;

/** 결정적 해시와 난수. 프론트 가짜 API(mocks/data/sim.ts)와 같은 값을 낸다. */
public final class Rng {

  private Rng() {}

  /** 글자 해시(0~9972) */
  public static int hashOf(String seed) {
    int acc = 7;
    for (int i = 0; i < seed.length(); i++) acc = (acc * 31 + seed.charAt(i)) % 9973;
    return acc;
  }

  /** 정수 세 개로 만드는 0~1 난수. 같은 입력이면 같은 값 */
  public static double mix(int a, int b, int c) {
    int h =
        (a ^ 0x9e3779b9) * 0x85ebca6b
            ^ (b + 0x632be5ab) * 0xc2b2ae35
            ^ (c + 0x165667b1) * 0x27d4eb2f;
    h ^= h >>> 15;
    h *= 0x2c1b3c6d;
    h ^= h >>> 12;
    h *= 0x297a2d39;
    h ^= h >>> 15;
    return Integer.toUnsignedLong(h) / 4294967296.0;
  }
}
