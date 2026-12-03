import type { PlantRealtime } from "@/api/types";
import { StatCell, StatGrid, StatGridCell } from "@/components/ui";
import { formatGenerationTime } from "@/domain/monitoring/rules";
import {
  formatCurrent,
  formatKw,
  formatKwh,
  formatNumber,
  formatPercent,
  formatVoltage,
} from "@/lib/format";
import { occurredAtText } from "./labels";

/** 발전소 지표 (MON-003, 009 ~ 014) */
export function MetricBand({ realtime: rt }: { realtime: PlantRealtime }) {
  const old = rt.comm.status === "abnormal";
  const liveInverters = rt.inverters.filter(
    (i) => i.commStatus === "normal",
  ).length;

  return (
    <section aria-label="발전 지표" className="rounded-[10px] bg-sf py-[22px]">
      <StatGrid>
        <StatGridCell>
          <StatCell
            label="현재 출력"
            value={formatKw(rt.currentOutputKw)}
            unit="kW"
            note={`통신 정상 인버터 ${liveInverters}대 합산`}
          />
        </StatGridCell>
        <StatGridCell>
          <StatCell
            label="발전량"
            value={formatKwh(rt.todayEnergyKwh)}
            unit="kWh"
            note="금일 누적"
          />
        </StatGridCell>
        <StatGridCell>
          <StatCell
            label="최대출력"
            value={formatKw(rt.maxOutput.kw)}
            unit="kW"
            note={occurredAtText(rt.maxOutput.at)}
          />
        </StatGridCell>
        <StatGridCell>
          <StatCell
            label="이용률"
            value={formatPercent(rt.utilizationPercent)}
            unit="%"
            note="24시간 기준"
          />
        </StatGridCell>
      </StatGrid>
      <StatGrid className="mt-5 border-t border-ln pt-5">
        <StatGridCell>
          <StatCell
            size="sm"
            label="발전시간"
            value={formatGenerationTime(rt.generationHours)}
            note="발전량 ÷ 설비용량"
          />
        </StatGridCell>
        <StatGridCell>
          <StatCell
            size="sm"
            label="전압"
            value={formatVoltage(rt.voltageV, { old })}
            unit="V"
            note="10 V 이상 평균"
          />
        </StatGridCell>
        <StatGridCell>
          <StatCell
            size="sm"
            label="전류"
            value={formatCurrent(rt.currentA, { old })}
            unit="A"
            note="인버터 합산"
          />
        </StatGridCell>
        <StatGridCell>
          <StatCell
            size="sm"
            label="일사량"
            value={
              rt.irradianceWm2 === null
                ? "--"
                : formatNumber(rt.irradianceWm2, 0)
            }
            unit="W/m²"
            note="경사면"
          />
        </StatGridCell>
      </StatGrid>
    </section>
  );
}
