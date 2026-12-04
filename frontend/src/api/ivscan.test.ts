import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { controlOutcomeSettings } from "@/mocks/data/controls";
import { ivScanSettings, weakString } from "@/mocks/data/ivscans";
import { loginAs } from "@/test/auth";
import { getControls, getPlantControl, requestControl } from "./controls";
import { getInverterStrings, getIvScan, requestIvScan } from "./ivscans";
import { getPlantRealtime } from "./plants";

const NOW = new Date(2026, 11, 3, 12, 0, 0);
const after = (sec: number) =>
  vi.setSystemTime(new Date(NOW.getTime() + sec * 1000));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  controlOutcomeSettings.force = "success";
  controlOutcomeSettings.delayMs = [3000, 3000];
  ivScanSettings.force = "completed";
  ivScanSettings.runMs = [20_000, 20_000];
});
afterEach(() => {
  vi.useRealTimers();
  controlOutcomeSettings.force = null;
  controlOutcomeSettings.delayMs = [2000, 4000];
  ivScanSettings.force = null;
  ivScanSettings.runMs = [18_000, 22_000];
});

const inv = async (plantId: string, n: number) =>
  (await getPlantControl(plantId)).inverters[n - 1];

describe("가짜 API: 인버터 기동·정지 (IVS-005)", () => {
  it("정지가 성공하면 출력 0·정지 상태, 기동하면 다시 발전한다", async () => {
    loginAs("operator");
    const before = await inv("p-haessal1", 2);
    expect(before.stopped).toBe(false);
    expect(before.dcCurrentA).toBeGreaterThan(0.5);
    await requestControl({
      inverterId: "p-haessal1-inv2",
      item: "inverter_stop",
      setting: null,
    });

    vi.setSystemTime(new Date(NOW.getTime() + 10 * 60_000));
    const stopped = await inv("p-haessal1", 2);
    expect(stopped.stopped).toBe(true);
    expect(stopped.activeKw).toBe(0);
    const rt = await getPlantRealtime("p-haessal1");
    expect(rt.inverters[1].status).toBe("stopped");

    await expect(
      requestControl({
        inverterId: "p-haessal1-inv2",
        item: "inverter_stop",
        setting: null,
      }),
    ).rejects.toMatchObject({ status: 409, code: "INVALID_STATE" });
    await requestControl({
      inverterId: "p-haessal1-inv2",
      item: "inverter_start",
      setting: null,
    });
    vi.setSystemTime(new Date(NOW.getTime() + 20 * 60_000));
    const started = await inv("p-haessal1", 2);
    expect(started.stopped).toBe(false);
    expect(started.activeKw).toBeGreaterThan(0);
  });

  it("운전 중에는 기동 409, 설정값이 있으면 400", async () => {
    loginAs("admin");
    await expect(
      requestControl({
        inverterId: "p-haessal1-inv3",
        item: "inverter_start",
        setting: null,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(
      requestControl({
        inverterId: "p-haessal1-inv3",
        item: "inverter_stop",
        setting: { kind: "mppt" },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("가짜 API: IV 스캔 (IVS-006)", () => {
  it("대기 → 진행 → 완료, 완료되면 이력과 스트링 곡선이 바뀐다", async () => {
    loginAs("operator");
    const before = await getInverterStrings("p-haessal1-inv4");
    const scan = await requestIvScan("p-haessal1-inv4");
    expect(scan).toMatchObject({
      status: "waiting",
      inverterName: "INV-04",
      finishedAt: null,
    });
    expect((await inv("p-haessal1", 4)).pendingScan?.id).toBe(scan.id);
    await expect(
      requestControl({
        inverterId: "p-haessal1-inv4",
        item: "inverter_stop",
        setting: null,
      }),
    ).rejects.toMatchObject({ code: "CONTROL_PENDING" });

    after(3);
    expect((await getIvScan(scan.id)).status).toBe("running");
    after(22);
    const done = await getIvScan(scan.id);
    expect(done.status).toBe("completed");

    const strings = await getInverterStrings("p-haessal1-inv4");
    expect(strings.scan?.id).toBe(scan.id);
    expect(strings.scan?.id).not.toBe(before.scan?.id);
    const list = await getControls({
      businessId: "biz-gaon",
      from: "2026-12-03",
      to: "2026-12-03",
    });
    expect(list.items[0]).toMatchObject({
      id: scan.id,
      item: "iv_scan",
      setting: null,
      result: "completed",
    });
  });

  it("실패한 스캔은 곡선을 바꾸지 않는다", async () => {
    loginAs("admin");
    ivScanSettings.force = "failure";
    const before = await getInverterStrings("p-haessal1-inv5");
    const scan = await requestIvScan("p-haessal1-inv5");
    after(30);
    expect((await getIvScan(scan.id)).status).toBe("failure");
    expect((await getInverterStrings("p-haessal1-inv5")).scan?.id).toBe(
      before.scan?.id,
    );
  });

  it("조건 불충족(정지·밤)과 OLD는 409", async () => {
    loginAs("admin");
    await expect(requestIvScan("p-deulnyeok-inv3")).rejects.toMatchObject({
      code: "INVERTER_OLD",
    });
    vi.setSystemTime(new Date(2026, 11, 3, 22, 0, 0));
    await expect(requestIvScan("p-haessal1-inv1")).rejects.toMatchObject({
      status: 409,
      code: "SCAN_CONDITIONS",
    });
  });
});

describe("가짜 API: 스트링 정보·IV 포인트 (IVS-007, 008)", () => {
  it("인버터마다 12개, 발전소 전체 번호, 21포인트, 전압 0~Voc에서 전류는 줄어든다", async () => {
    loginAs("admin");
    const s = await getInverterStrings("p-haessal1-inv2");
    expect(s.scan?.at).toBe(new Date(2026, 11, 2, 12, 0, 0).toISOString());
    expect(s.strings).toHaveLength(12);
    expect(s.strings.map((x) => x.no).slice(0, 2)).toEqual(["S-013", "S-014"]);
    expect(s.strings[0].name).toBe("스트링 1");
    const pts = s.strings[0].points;
    expect(pts).toHaveLength(21);
    expect(pts[0].v).toBe(0);
    expect(pts.at(-1)!.i).toBe(0);
    expect(pts.at(-1)!.v).toBeGreaterThan(800);
    expect(pts.at(-1)!.v).toBeLessThan(850);
    for (let k = 1; k < pts.length; k++)
      expect(pts[k].i).toBeLessThanOrEqual(pts[k - 1].i);
  });

  it("전류가 낮은 스트링이 있는 인버터", async () => {
    loginAs("admin");
    const ids = Array.from({ length: 10 }, (_, k) => `p-haessal1-inv${k + 1}`);
    const weak = ids.find((id) => weakString(id) !== null)!;
    const s = await getInverterStrings(weak);
    const no = weakString(weak)!;
    const isc = s.strings.map((x) => x.points[0].i);
    expect(isc[no - 1]).toBeLessThan(
      Math.min(...isc.filter((_, k) => k !== no - 1)) * 0.85,
    );
  });

  it("고객은 볼 수 없다", async () => {
    loginAs("customer");
    await expect(getInverterStrings("p-narae1-inv1")).rejects.toMatchObject({
      status: 403,
    });
  });
});
