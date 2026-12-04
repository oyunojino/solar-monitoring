import { describe, expect, it } from "vitest";
import { actionBlockReasons, isRunning, scanConditions } from "./ivscan";

describe("IV 스캔 실행 조건 (IVS-006)", () => {
  it("통신 정상, 운전 중(DC 0.5 A 초과), 일사량 300 W/m² 이상", () => {
    expect(
      scanConditions({ commOk: true, dcCurrentA: 120, irradianceWm2: 612.4 }),
    ).toEqual([
      { key: "comm", met: true, text: "통신 정상 (충족)" },
      { key: "running", met: true, text: "운전 중 (충족)" },
      { key: "irradiance", met: true, text: "일사량 612 W/m² (300 이상 충족)" },
    ]);
    const night = scanConditions({
      commOk: true,
      dcCurrentA: 0.5,
      irradianceWm2: 299.6,
    });
    expect(night.map((c) => [c.met, c.text])).toEqual([
      [true, "통신 정상 (충족)"],
      [false, "운전 정지 (불충족)"],
      [false, "일사량 300 W/m² (300 이상 불충족)"],
    ]);
  });

  it("통신 비정상이면 운전·일사량은 확인 불가", () => {
    expect(
      scanConditions({
        commOk: false,
        dcCurrentA: null,
        irradianceWm2: 700,
      }).map((c) => c.text),
    ).toEqual([
      "통신 비정상 (불충족)",
      "운전 -- (확인 불가)",
      "일사량 -- (확인 불가)",
    ]);
    expect(isRunning(null)).toBeNull();
  });
});

describe("기동·정지·스캔 가능 여부 (IVS-005, 006)", () => {
  const ok = scanConditions({
    commOk: true,
    dcCurrentA: 100,
    irradianceWm2: 600,
  });

  it("운전 중이면 정지와 스캔만, 정지 중이면 기동만", () => {
    expect(
      actionBlockReasons({
        commOk: true,
        stopped: false,
        busy: false,
        conditions: ok,
      }),
    ).toEqual({
      start: "운전 중인 인버터입니다.",
      stop: null,
      scan: null,
    });
    const stopped = scanConditions({
      commOk: true,
      dcCurrentA: 0,
      irradianceWm2: 600,
    });
    const r = actionBlockReasons({
      commOk: true,
      stopped: true,
      busy: false,
      conditions: stopped,
    });
    expect(r.start).toBeNull();
    expect(r.stop).toBe("이미 정지한 인버터입니다.");
    expect(r.scan).toBe("정지한 인버터는 스캔할 수 없습니다.");
    const night = scanConditions({
      commOk: true,
      dcCurrentA: 0,
      irradianceWm2: 10,
    });
    expect(
      actionBlockReasons({
        commOk: true,
        stopped: false,
        busy: false,
        conditions: night,
      }).scan,
    ).toBe(
      "스캔 조건을 충족하지 않습니다: 운전 정지 (불충족), 일사량 10 W/m² (300 이상 불충족)",
    );
  });

  it("OLD와 처리 중에는 모두 막는다", () => {
    const old = actionBlockReasons({
      commOk: false,
      stopped: false,
      busy: false,
      conditions: ok,
    });
    expect(Object.values(old).every((v) => v?.includes("OLD"))).toBe(true);
    const busy = actionBlockReasons({
      commOk: true,
      stopped: false,
      busy: true,
      conditions: ok,
    });
    expect(Object.values(busy).every((v) => v?.includes("처리 중"))).toBe(true);
  });
});
