"use client";

import { InverterActivity } from "@/features/control/ControlActivity";
import { InverterWorkspace } from "@/features/control/InverterWorkspace";
import { InverterActions } from "./InverterActions";
import { PointsTab, StringsTab } from "./ScanTabs";

/** IV 스캔·기동정지 (IVS-001 ~ 008). 관리자·운영자만 */
export function IvScanPage() {
  return (
    <InverterWorkspace>
      {({ plantId, control, inverter }) => (
        <>
          <InverterActions
            inverter={inverter}
            irradianceWm2={control.irradianceWm2}
          />
          <InverterActivity
            key={inverter.id}
            label="IV 스캔과 제어 이력"
            plantId={plantId}
            inverter={inverter}
            tabs={[
              {
                key: "points",
                label: "IV SCAN POINTS",
                render: () => <PointsTab inverter={inverter} />,
              },
              {
                key: "strings",
                label: "스트링 정보",
                render: () => <StringsTab inverter={inverter} />,
              },
            ]}
          />
        </>
      )}
    </InverterWorkspace>
  );
}
