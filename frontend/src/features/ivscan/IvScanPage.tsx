"use client";

import { InverterActivity } from "@/features/control/ControlActivity";
import { InverterWorkspace } from "@/features/control/InverterWorkspace";
import { InverterActions } from "./InverterActions";

/** IV 스캔·기동정지 (IVS-001 ~ 008). 관리자·운영자만 */
export function IvScanPage() {
  return (
    <InverterWorkspace>
      {({ plantId, control, inverter }) => (
        <>
          <InverterActions
            key={inverter.id}
            inverter={inverter}
            irradianceWm2={control.irradianceWm2}
          />
          <InverterActivity
            label="IV 스캔과 제어 이력"
            plantId={plantId}
            inverter={inverter}
            tabs={[]}
          />
        </>
      )}
    </InverterWorkspace>
  );
}
