import { StatCell, StatGrid, StatGridCell } from "@/components/ui";
import {
  formatModuleKwh,
  formatModuleW,
  LOW_MODULE_RATIO,
} from "@/domain/mlpe/rules";
import {
  formatClock,
  formatKw,
  formatKwh,
  formatNumber,
  OLD_TEXT,
} from "@/lib/format";
import type { MlpeTab, Summary } from "./view";

/** 요약 (MLPE-001, 004, 007) */
export function MlpeSummary({
  tab,
  summary: s,
  measuredAt,
  periodLabel,
}: {
  tab: MlpeTab;
  summary: Summary;
  measuredAt: string | null;
  /** 이력: "선택 기간" 설명 */
  periodLabel: string;
}) {
  const realtime = tab === "realtime";
  const cells = [
    <StatCell
      key="count"
      label="모듈 개수"
      value={formatNumber(s.moduleCount, 0)}
      unit="개"
      note={`${s.zoneCount}개 구역`}
    />,
    <StatCell
      key="total"
      label={realtime ? "일일 총발전량" : "총발전량"}
      value={formatKwh(s.totalKwh)}
      unit="kWh"
      note={realtime ? "금일" : periodLabel}
    />,
    ...(realtime
      ? [
          <StatCell
            key="now"
            label="현재 출력량"
            value={formatKw(s.currentKw)}
            unit="kW"
            note="갱신 주기 1분"
          />,
          <StatCell
            key="at"
            label="계측 시간"
            value={
              measuredAt ? formatClock(measuredAt, { seconds: true }) : OLD_TEXT
            }
            note="마지막 계측"
          />,
        ]
      : []),
    <StatCell
      key="top"
      label="최고 발전 모듈"
      value={s.top ? s.top.module.id : OLD_TEXT}
      note={
        s.top
          ? realtime
            ? `현재 ${formatModuleW(s.top.value)} W`
            : `${formatModuleKwh(s.top.value)} kWh`
          : "발전 없음"
      }
    />,
    <StatCell
      key="low"
      label="저발전 모듈"
      value={formatNumber(s.lowCount, 0)}
      unit="개"
      note={`구역 평균의 ${LOW_MODULE_RATIO * 100}% 미만`}
    />,
  ];
  return (
    <section aria-label="MLPE 요약" className="rounded-[10px] bg-sf py-[18px]">
      <StatGrid columns={realtime ? 6 : 4}>
        {cells.map((c) => (
          <StatGridCell key={c.key}>{c}</StatGridCell>
        ))}
      </StatGrid>
    </section>
  );
}
