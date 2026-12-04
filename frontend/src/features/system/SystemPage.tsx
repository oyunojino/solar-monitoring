"use client";

import { Tabs } from "@/components/ui";
import { SimulatorTab } from "./SimulatorTab";

/**
 * 시스템 관리. 1차는 시뮬레이터 탭만 둔다.
 * 사용자 관리, 알람 기준값·공통 코드(SYS-001, 002)는 2차 범위다.
 */
export function SystemPage() {
  return (
    <Tabs
      label="시스템 관리"
      items={[{ key: "simulator", label: "시뮬레이터" }]}
      value="simulator"
      onChange={() => {}}
    >
      <SimulatorTab />
    </Tabs>
  );
}
