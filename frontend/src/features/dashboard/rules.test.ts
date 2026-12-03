import { describe, expect, it } from "vitest";
import type { AlarmLevel, CommStatus, PlantSnapshot } from "@/api/types";
import { ALARM_LEVEL_BY_TYPE } from "@/features/alarm/rules";
import {
  plantStatus,
  sortPlantsByStatus,
  summarizePlants,
  utilizationPercent,
} from "./rules";

function plant(
  name: string,
  opts: Partial<PlantSnapshot> & {
    comm?: CommStatus;
    alarms?: AlarmLevel[];
  } = {},
): PlantSnapshot {
  const { comm = "normal", alarms = [], ...rest } = opts;
  return {
    id: name,
    name,
    region: "가상",
    latitude: 36,
    longitude: 127,
    capacityKw: 100,
    currentOutputKw: 50,
    todayEnergyKwh: 200,
    commStatus: comm,
    activeAlarmLevels: alarms,
    ...rest,
  };
}

describe("알람 등급 (ALM-004)", () => {
  it("계통 이상, 인버터 고장은 긴급, 통신 두절은 경고, 발전 저하는 정보", () => {
    expect(ALARM_LEVEL_BY_TYPE).toEqual({
      grid_fault: "critical",
      inverter_fault: "critical",
      comm_loss: "warning",
      low_generation: "info",
    });
  });
});

describe("발전소 상태 판정", () => {
  it("통신 비정상이면 알람과 관계없이 OLD", () => {
    expect(
      plantStatus(plant("a", { comm: "abnormal", alarms: ["critical"] })),
    ).toBe("old");
  });

  it("해제되지 않은 알람 중 가장 높은 등급을 따른다", () => {
    expect(
      plantStatus(plant("a", { alarms: ["warning", "critical", "info"] })),
    ).toBe("critical");
    expect(plantStatus(plant("a", { alarms: ["info", "warning"] }))).toBe(
      "warning",
    );
  });

  it("정보 등급만 있거나 알람이 없으면 정상", () => {
    expect(plantStatus(plant("a", { alarms: ["info"] }))).toBe("ok");
    expect(plantStatus(plant("a"))).toBe("ok");
  });
});

describe("이상 발전소 우선 정렬 (DASH-004)", () => {
  it("긴급 → 경고 → OLD → 정상, 같은 상태는 이름순", () => {
    const sorted = sortPlantsByStatus([
      plant("하늘발전소"),
      plant("가람발전소"),
      plant("솔마루발전소", { comm: "abnormal" }),
      plant("들녘발전소", { alarms: ["warning"] }),
      plant("바람골발전소", { alarms: ["critical"] }),
      plant("나무발전소", { alarms: ["info"] }),
      plant("강변발전소", { alarms: ["warning"] }),
    ]);
    expect(sorted.map((p) => p.name)).toEqual([
      "바람골발전소",
      "강변발전소",
      "들녘발전소",
      "솔마루발전소",
      "가람발전소",
      "나무발전소",
      "하늘발전소",
    ]);
  });

  it("원본 배열을 바꾸지 않는다", () => {
    const list = [plant("나"), plant("가")];
    sortPlantsByStatus(list);
    expect(list.map((p) => p.name)).toEqual(["나", "가"]);
  });
});

describe("이용률 (MON-014)", () => {
  it("당일 발전량 ÷ (설비용량 × 24h) × 100", () => {
    expect(utilizationPercent(1444.8, 998)).toBeCloseTo(6.032, 3);
    expect(utilizationPercent(2400, 100)).toBe(100);
  });

  it("설비용량이 0이면 0", () => {
    expect(utilizationPercent(100, 0)).toBe(0);
  });
});

describe("전체 현황 요약 (DASH-001)", () => {
  const plants = [
    plant("a", {
      capacityKw: 1000,
      currentOutputKw: 600.04,
      todayEnergyKwh: 1000.04,
    }),
    plant("b", {
      capacityKw: 500,
      currentOutputKw: 200.04,
      todayEnergyKwh: 500.04,
    }),
    plant("c", {
      capacityKw: 300,
      currentOutputKw: null,
      todayEnergyKwh: null,
      comm: "abnormal",
    }),
  ];

  it("총 설비용량은 모든 발전소를 더한다", () => {
    const s = summarizePlants(plants);
    expect(s.totalCapacityKw).toBe(1800);
    expect(s.plantCount).toBe(3);
  });

  it("출력과 발전량은 OLD를 빼고 반올림 전 원값으로 더한다", () => {
    const s = summarizePlants(plants);
    expect(s.oldCount).toBe(1);
    expect(s.currentOutputKw).toBeCloseTo(800.08, 10);
    expect(s.todayEnergyKwh).toBeCloseTo(1500.08, 10);
  });

  it("출력 비율의 분모는 통신 정상 발전소의 설비용량", () => {
    expect(summarizePlants(plants).outputRatioPercent).toBeCloseTo(
      (800.08 / 1500) * 100,
      10,
    );
  });

  it("발전소가 없거나 모두 OLD면 0", () => {
    expect(summarizePlants([]).outputRatioPercent).toBe(0);
    expect(summarizePlants([plants[2]]).outputRatioPercent).toBe(0);
    expect(summarizePlants([plants[2]]).currentOutputKw).toBe(0);
  });
});
