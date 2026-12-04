/**
 * 숫자 표시 규칙 (기능 정의서 MON-009 ~ MON-014)
 * - 천단위 쉼표
 * - 값이 없으면 0으로 표시 (예: 0.0)
 * - 통신 비정상(OLD)이면 "--"
 * - 반올림은 표시할 때만 한다. 계산은 원값으로 한다.
 */
export const OLD_TEXT = "--";

type FormatOptions = {
  /** 통신 비정상(OLD)이면 값 대신 "--" */
  old?: boolean;
};

const formatters = new Map<number, Intl.NumberFormat>();

function formatter(digits: number): Intl.NumberFormat {
  let f = formatters.get(digits);
  if (!f) {
    f = new Intl.NumberFormat("ko-KR", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      signDisplay: "negative",
    });
    formatters.set(digits, f);
  }
  return f;
}

export function formatNumber(
  value: number | null | undefined,
  digits: number,
  { old = false }: FormatOptions = {},
): string {
  if (old) return OLD_TEXT;
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return formatter(digits).format(n);
}

/** 출력 kW: 소수 첫째 자리 (MON-009) */
export const formatKw = (
  value: number | null | undefined,
  options?: FormatOptions,
) => formatNumber(value, 1, options);

/** 발전량 kWh: 소수 첫째 자리 (MON-010) */
export const formatKwh = (
  value: number | null | undefined,
  options?: FormatOptions,
) => formatNumber(value, 1, options);

/** 전압 V: 정수 (MON-012) */
export const formatVoltage = (
  value: number | null | undefined,
  options?: FormatOptions,
) => formatNumber(value, 0, options);

/** 전류 A: 정수 (MON-013) */
export const formatCurrent = (
  value: number | null | undefined,
  options?: FormatOptions,
) => formatNumber(value, 0, options);

/** IV 스캔 포인트 전류 A: 소수 둘째 자리 (IVS-008) */
export const formatIvCurrent = (
  value: number | null | undefined,
  options?: FormatOptions,
) => formatNumber(value, 2, options);

/** 무효전력 kvar: 소수 첫째 자리 */
export const formatKvar = (
  value: number | null | undefined,
  options?: FormatOptions,
) => formatNumber(value, 1, options);

/** 역률 현황·추이: 소수 셋째 자리 (설정값은 둘째 자리) */
export const formatPowerFactor = (
  value: number | null | undefined,
  options?: FormatOptions,
) => formatNumber(value, 3, options);

/** 비율 %: 소수 첫째 자리 (MON-014) */
export const formatPercent = (
  value: number | null | undefined,
  options?: FormatOptions,
) => formatNumber(value, 1, options);

const clock = new Intl.DateTimeFormat("ko-KR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const clockWithSeconds = new Intl.DateTimeFormat("ko-KR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** 시각 "HH:MM" 또는 "HH:MM:SS" (24시간) */
export function formatClock(
  value: string | Date,
  { seconds = false } = {},
): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return OLD_TEXT;
  return (seconds ? clockWithSeconds : clock).format(date);
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** 수신 시각: 오늘이면 "HH:MM:SS", 아니면 "MM.DD HH:MM:SS". 없으면 "--" */
export function formatReceivedAt(value: string | null, now: Date): string {
  if (!value) return OLD_TEXT;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return OLD_TEXT;
  const time = formatClock(d, { seconds: true });
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return sameDay
    ? time
    : `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${time}`;
}
