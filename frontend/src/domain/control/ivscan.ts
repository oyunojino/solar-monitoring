/**
 * IV 스캔·기동정지 규칙 (IVS-005, IVS-006)
 * - IV 스캔 실행 조건: 통신 정상, 운전 중(DC 전류 0.5 A 초과, MON-008과 같은 기준), 일사량 300 W/m² 이상
 * - IV 스캔 상태: 대기 → 진행 → 완료/실패, 제한시간 3분(넘으면 실패)
 * - 기동·정지: 운전 중(정지 명령 상태가 아님)이면 정지만, 정지 중이면 기동만
 */
import { THRESHOLDS } from "@/domain/monitoring/rules";
import { formatNumber } from "@/lib/format";

export const IV_SCAN_MIN_IRRADIANCE_WM2 = 300;
export const IV_SCAN_LIMIT_MS = 3 * 60_000;

export type IvScanStatus = "waiting" | "running" | "completed" | "failure";

export const isScanFinished = (s: IvScanStatus) =>
  s === "completed" || s === "failure";

/** 운전 중: DC 전류가 운영 기준(0.5 A)을 넘는다. 통신 비정상이면 알 수 없음(null) */
export const isRunning = (dcCurrentA: number | null) =>
  dcCurrentA === null ? null : dcCurrentA > THRESHOLDS.runningDcCurrentA;

export type ScanCondition = {
  key: "comm" | "running" | "irradiance";
  /** "통신 정상 (충족)" */
  text: string;
  met: boolean;
};

export function scanConditions(input: {
  commOk: boolean;
  dcCurrentA: number | null;
  irradianceWm2: number | null;
}): ScanCondition[] {
  const running = input.commOk ? isRunning(input.dcCurrentA) : null;
  const irr = input.commOk ? input.irradianceWm2 : null;
  const irrMet = irr !== null && irr >= IV_SCAN_MIN_IRRADIANCE_WM2;
  const mark = (met: boolean) => (met ? "충족" : "불충족");
  return [
    {
      key: "comm",
      met: input.commOk,
      text: `통신 ${input.commOk ? "정상" : "비정상"} (${mark(input.commOk)})`,
    },
    {
      key: "running",
      met: running === true,
      text:
        running === null
          ? "운전 -- (확인 불가)"
          : `운전 ${running ? "중" : "정지"} (${mark(running)})`,
    },
    {
      key: "irradiance",
      met: irrMet,
      text:
        irr === null
          ? "일사량 -- (확인 불가)"
          : `일사량 ${formatNumber(irr, 0)} W/m² (${IV_SCAN_MIN_IRRADIANCE_WM2} 이상 ${mark(irrMet)})`,
    },
  ];
}

export type InverterAction = "start" | "stop" | "scan";

export const ACTION_LABEL: Record<InverterAction, string> = {
  start: "기동",
  stop: "정지",
  scan: "IV 스캔",
};

/**
 * 동작별로 지금 요청할 수 없는 이유. 요청할 수 있으면 null.
 * stopped: 정지 명령으로 멈춘 상태, busy: 처리 중인 요청(기동·정지·스캔 중 하나라도)이 있음
 */
export function actionBlockReasons(input: {
  commOk: boolean;
  stopped: boolean;
  busy: boolean;
  conditions: readonly ScanCondition[];
}): Record<InverterAction, string | null> {
  if (!input.commOk) {
    const old = "통신 비정상(OLD) 상태에서는 요청할 수 없습니다.";
    return { start: old, stop: old, scan: old };
  }
  if (input.busy) {
    const busy = "처리 중인 요청이 있습니다. 결과가 나온 뒤 다시 요청하세요.";
    return { start: busy, stop: busy, scan: busy };
  }
  const unmet = input.conditions.filter((c) => !c.met);
  return {
    start: input.stopped ? null : "운전 중인 인버터입니다.",
    stop: input.stopped ? "이미 정지한 인버터입니다." : null,
    // 정지 명령 직후에는 다음 주기통신 전까지 계측값이 운전 중으로 남을 수 있어 명령 상태도 본다.
    scan: input.stopped
      ? "정지한 인버터는 스캔할 수 없습니다."
      : unmet.length
        ? `스캔 조건을 충족하지 않습니다: ${unmet.map((c) => c.text).join(", ")}`
        : null,
  };
}

export const SCAN_STATUS_LABEL: Record<IvScanStatus, string> = {
  waiting: "대기",
  running: "진행",
  completed: "완료",
  failure: "실패",
};
