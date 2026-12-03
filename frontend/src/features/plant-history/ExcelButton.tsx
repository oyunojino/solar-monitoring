"use client";

import { useState } from "react";
import type { PlantHistory } from "@/api/types";
import { Button } from "@/components/ui";
import { downloadExcel } from "./excel";

/** 엑셀 다운로드 (PMON-014). 화면에 보이는 조회 결과를 내려받는다. */
export function ExcelButton({
  history,
}: {
  history: PlantHistory | undefined;
}) {
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");

  const download = async () => {
    if (!history) return;
    setState("working");
    try {
      await downloadExcel(history);
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  return (
    <>
      {state === "failed" && (
        <span role="alert" className="self-center text-xs text-cr">
          엑셀 파일을 만들지 못했습니다.
        </span>
      )}
      <Button
        type="button"
        onClick={download}
        disabled={!history || state === "working"}
      >
        {state === "working" ? "만드는 중…" : "엑셀 다운로드"}
      </Button>
    </>
  );
}
