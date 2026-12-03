import type { ReactNode } from "react";

type StatCellProps = {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  note?: ReactNode;
};

/** 요약 칸: 이름, 큰 숫자와 단위, 보조 설명 */
export function StatCell({ label, value, unit, note }: StatCellProps) {
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-mu">{label}</div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-[5px]">
        <span className="text-[30px] leading-tight font-semibold whitespace-nowrap max-sm:text-[24px]">
          {value}
        </span>
        {unit && <span className="text-mu">{unit}</span>}
      </div>
      {note && <div className="mt-1 text-xs text-mu">{note}</div>}
    </div>
  );
}
