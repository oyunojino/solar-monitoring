import type { PlantHistory } from "@/api/types";
import { PERIOD_UNIT_LABEL } from "@/domain/monitoring/period";
import { CHART_AXIS, CHART_TITLE, historyBars } from "./chart";
import {
  averageNote,
  comparisonNote,
  comparisonTitle,
  cumulativeNote,
  formatDateTime,
  peakNote,
  peakTitle,
  periodLabel,
} from "./labels";

/** 숫자 셀: 엑셀에서 계산할 수 있게 숫자로 두고 표시 형식만 정한다. */
export type Cell = string | number | null;
export type Sheet = {
  name: string;
  columns: { header: string; width: number; format?: string }[];
  rows: Cell[][];
};

const ONE = "#,##0.0";
/** 정의서 소수 규칙: kWh·kW·% 소수 첫째 자리 */
const round1 = (v: number | null) =>
  v === null ? null : Math.round(v * 10) / 10;

/** 엑셀 내용 (PMON-014): 요약, 기간별 발전량, 인버터별. 화면과 같은 값·문구를 쓴다. */
export function excelSheets(h: PlantHistory): Sheet[] {
  const summary: Cell[][] = [
    ["발전소", h.plant.name, null, null],
    ["조회 단위", PERIOD_UNIT_LABEL[h.unit], null, null],
    ["조회 기간", periodLabel(h), null, null],
    ["총 발전량", round1(h.totalEnergyKwh), "kWh", null],
    [
      comparisonTitle(h),
      round1(h.comparison.changePercent),
      "%",
      comparisonNote(h),
    ],
    ...(h.dailyAverage
      ? [
          [
            "일 평균 발전량",
            round1(h.dailyAverage.energyKwh),
            "kWh",
            averageNote(h),
          ] as Cell[],
        ]
      : []),
    [peakTitle(h), round1(h.peak.energyKwh), "kWh", peakNote(h)],
    ["최대 출력", round1(h.maxOutput.kw), "kW", formatDateTime(h.maxOutput.at)],
    ["누적발전량", round1(h.cumulativeEnergyKwh), "kWh", cumulativeNote(h)],
  ];

  // 기간별 발전량: 일간은 화면과 달리 0~23시를 모두 넣는다.
  const bars =
    h.unit === "day"
      ? h.series.map((b, hour) => ({
          label: `${String(hour).padStart(2, "0")}시`,
          kwh: b.energyKwh,
          inProgress: b.inProgress,
        }))
      : historyBars(h);

  return [
    {
      name: "요약",
      columns: [
        { header: "항목", width: 20 },
        { header: "값", width: 16, format: ONE },
        { header: "단위", width: 8 },
        { header: "비고", width: 40 },
      ],
      rows: summary,
    },
    {
      name: CHART_TITLE[h.unit],
      columns: [
        { header: CHART_AXIS[h.unit], width: 10 },
        { header: "발전량(kWh)", width: 16, format: ONE },
        { header: "비고", width: 12 },
      ],
      rows: bars.map((b) => [
        b.label,
        round1(b.kwh),
        b.inProgress ? "진행 중" : null,
      ]),
    },
    {
      name: "인버터별",
      columns: [
        { header: "인버터", width: 10 },
        { header: "발전량(kWh)", width: 16, format: ONE },
        { header: "최대출력(kW)", width: 14, format: ONE },
        { header: "최대출력 발생", width: 18 },
        { header: "가동률(%)", width: 12, format: ONE },
      ],
      rows: h.inverters.map((i) => [
        i.name,
        round1(i.energyKwh),
        round1(i.maxOutput.kw),
        formatDateTime(i.maxOutput.at),
        round1(i.availabilityPercent),
      ]),
    },
  ];
}

/** "발전소모니터링_햇살1발전소_월간_2026-11.xlsx" */
export const excelFileName = (h: PlantHistory) =>
  `발전소모니터링_${h.plant.name}_${PERIOD_UNIT_LABEL[h.unit]}_${h.key}.xlsx`;

/** .xlsx 파일 내용. ExcelJS는 버튼을 누를 때만 불러온다. */
export async function buildWorkbook(h: PlantHistory): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "햇살관제";
  for (const sheet of excelSheets(h)) {
    const ws = book.addWorksheet(sheet.name);
    ws.columns = sheet.columns.map((c, i) => ({
      header: c.header,
      key: String(i),
      width: c.width,
      style: c.format ? { numFmt: c.format } : {},
    }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    sheet.rows.forEach((row) => ws.addRow(row));
  }
  return (await book.xlsx.writeBuffer()) as ArrayBuffer;
}

/** 파일로 내려받는다(브라우저). */
export async function downloadExcel(h: PlantHistory): Promise<void> {
  const buffer = await buildWorkbook(h);
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = excelFileName(h);
  a.click();
  // 내려받기가 시작된 뒤에 해제한다.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
