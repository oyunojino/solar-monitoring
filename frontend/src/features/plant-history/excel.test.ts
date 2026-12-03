import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPlantHistory } from "@/api/plants";
import { loginAs } from "@/test/auth";
import { buildWorkbook, excelFileName, excelSheets } from "./excel";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  loginAs("admin");
});
afterEach(() => {
  vi.useRealTimers();
});

describe("엑셀 다운로드 (PMON-014)", () => {
  it("요약, 기간별 발전량, 인버터별 세 시트. 숫자는 소수 첫째 자리 숫자로", async () => {
    const h = await getPlantHistory("p-haessal1", "month", "2026-11");
    const [summary, series, inverters] = excelSheets(h);

    expect(summary.name).toBe("요약");
    expect(summary.rows[0]).toEqual(["발전소", "햇살1발전소", null, null]);
    expect(summary.rows[3]).toEqual([
      "총 발전량",
      Math.round(h.totalEnergyKwh * 10) / 10,
      "kWh",
      null,
    ]);
    expect(summary.rows.map((r) => r[0])).toContain("일 평균 발전량");

    expect(series.name).toBe("일별 발전량");
    expect(series.rows).toHaveLength(30);
    expect(series.rows[0][0]).toBe("1");

    expect(inverters.rows).toHaveLength(10);
    expect(inverters.rows[0][0]).toBe("INV-01");
    expect(excelFileName(h)).toBe(
      "발전소모니터링_햇살1발전소_월간_2026-11.xlsx",
    );
  });

  it("일간은 0~23시를 모두 넣고 진행 중인 시간을 표시한다", async () => {
    const h = await getPlantHistory("p-haessal1", "day", "2026-12-03");
    const series = excelSheets(h)[1];
    expect(series.rows).toHaveLength(24);
    expect(series.rows[0][0]).toBe("00시");
    expect(series.rows[12][2]).toBe("진행 중");
    expect(series.rows[13][1]).toBeNull();
  });

  it(".xlsx로 만들고 다시 읽을 수 있다", async () => {
    const h = await getPlantHistory("p-haessal1", "year", "2026");
    const buffer = await buildWorkbook(h);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer);
    expect(book.worksheets.map((w) => w.name)).toEqual([
      "요약",
      "월별 발전량",
      "인버터별",
    ]);
    const ws = book.getWorksheet("요약")!;
    expect(ws.getCell("A1").value).toBe("항목");
    expect(ws.getCell("A5").value).toBe("총 발전량");
    expect(typeof ws.getCell("B5").value).toBe("number");
    expect(ws.getCell("B5").numFmt).toBe("#,##0.0");
  });
});
