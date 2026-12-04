"use client";

import { ControlActivity } from "./ControlActivity";
import { InverterControl } from "./InverterControl";
import { InverterWorkspace } from "./InverterWorkspace";

/** 발전소 제어 (CTL-003 ~ 007). 관리자·운영자만 */
export function PlantControl() {
  return (
    <InverterWorkspace>
      {({ plantId, inverter }) => (
        <>
          <InverterControl key={inverter.id} inverter={inverter} />
          <ControlActivity plantId={plantId} inverter={inverter} />
        </>
      )}
    </InverterWorkspace>
  );
}
