import { describe, expect, it } from "vitest";
import {
  formatPointValue,
  INVERTER_POINTS,
  matchesPoint,
  pointDef,
} from "./points";

describe("설비 포인트 (PNT-001)", () => {
  it("인버터 포인트 11개와 단위", () => {
    expect(INVERTER_POINTS.map((p) => `${p.name}(${p.unit})`)).toEqual([
      "유효전력(kW)",
      "무효전력(kvar)",
      "R상 전압(V)",
      "S상 전압(V)",
      "T상 전압(V)",
      "R상 전류(A)",
      "S상 전류(A)",
      "T상 전류(A)",
      "내부 온도(℃)",
      "DC 전압(V)",
      "DC 전류(A)",
    ]);
    expect(pointDef("irradiance")).toMatchObject({
      name: "경사면 일사량",
      unit: "W/m²",
    });
  });

  it("소수점: kW·kvar·℃ 첫째 자리, V·A·W/m² 정수, 천단위 쉼표, OLD는 --", () => {
    expect(formatPointValue("active_power", 1234.56)).toBe("1,234.6");
    expect(formatPointValue("reactive_power", 0)).toBe("0.0");
    expect(formatPointValue("voltage_r", 381.4)).toBe("381");
    expect(formatPointValue("current_t", 116.5)).toBe("117");
    expect(formatPointValue("temperature", 38.24)).toBe("38.2");
    expect(formatPointValue("irradiance", 612.4)).toBe("612");
    expect(formatPointValue("dc_voltage", null)).toBe("--");
  });

  it("검색 필터: 설비, 상태, 포인트명(부분 일치, 공백·대소문자 무시)", () => {
    const p = {
      deviceId: "p-a-inv1",
      name: "DC 전압",
      status: "normal" as const,
    };
    const all = { deviceId: "", status: "" as const, q: "" };
    expect(matchesPoint(p, all)).toBe(true);
    expect(matchesPoint(p, { ...all, q: " dc " })).toBe(true);
    expect(matchesPoint(p, { ...all, q: "전류" })).toBe(false);
    expect(matchesPoint(p, { ...all, deviceId: "p-a-inv2" })).toBe(false);
    expect(matchesPoint(p, { ...all, status: "old" })).toBe(false);
  });
});
