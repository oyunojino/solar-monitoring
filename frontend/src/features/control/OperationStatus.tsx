import type { InverterControlStatus } from "@/api/types";
import { Panel, StatCell, StatGrid, StatGridCell } from "@/components/ui";
import { formatKvar, formatKw, formatPowerFactor } from "@/lib/format";

/** 인버터 운전 현황 (CTL-005): 유효전력, 무효전력, 역률 */
export function OperationStatus({
  inverter: inv,
}: {
  inverter: InverterControlStatus;
}) {
  const old = inv.commStatus !== "normal";
  return (
    <Panel
      title={`${inv.name} 운전 현황`}
      actions={
        <span className="text-xs text-mu">정격 {formatKw(inv.ratedKw)} kW</span>
      }
    >
      <div className="-mx-6 max-sm:-mx-4">
        <StatGrid columns={3}>
          <StatGridCell>
            <StatCell
              label="유효전력"
              value={formatKw(inv.activeKw, { old })}
              unit="kW"
            />
          </StatGridCell>
          <StatGridCell>
            <StatCell
              label="무효전력"
              value={formatKvar(inv.reactiveKvar, { old })}
              unit="kvar"
              note="+ 지상 · − 진상"
            />
          </StatGridCell>
          <StatGridCell>
            <StatCell
              label="역률"
              value={formatPowerFactor(inv.powerFactor, { old })}
            />
          </StatGridCell>
        </StatGrid>
      </div>
    </Panel>
  );
}
