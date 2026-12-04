"use client";

import type { PlantProfile } from "@/api/types";
import { updatePlant } from "@/api/plantAdmin";
import { formatNumber } from "@/lib/format";
import {
  CONTRACT_TYPE_LABEL,
  formatUnitPrice,
  GRID_TYPE_LABEL,
  toPlantDraft,
} from "@/domain/plant/profile";
import { PlantForm } from "./PlantForm";
import { useInvalidateAll } from "./queries";

const dotDate = (d: string) => d.replaceAll("-", ".");

/** 설비 구성 요약 (PLNT-002) */
function Equipment({ plant: { equipment: e } }: { plant: PlantProfile }) {
  const rows: [string, string][] = [
    [
      "인버터",
      e.inverterCount
        ? `${e.inverterCount}대 · 정격 합계 ${formatNumber(e.inverterKw, 1)} kW`
        : "연결된 인버터 없음",
    ],
    ["센서", e.sensorCount ? `${e.sensorCount}대` : "연결된 센서 없음"],
    [
      "MLPE",
      e.mlpeModuleCount === null
        ? "설치되지 않음"
        : `모듈 ${e.mlpeModuleCount}개`,
    ],
  ];
  return (
    <section aria-label="설비 구성" className="mt-5 border-t border-ln pt-4">
      <h3 className="mb-2 text-sm font-semibold">설비 구성</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-mu">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** 읽기 전용(운영자·고객) */
function PlantFacts({ plant }: { plant: PlantProfile }) {
  const rows: [string, string][] = [
    ["발전소명", plant.name],
    ["위치", plant.region],
    ["설비용량", `${formatNumber(plant.capacityKw, 1)} kW`],
    ["준공일", dotDate(plant.installedOn)],
    ["계통 연계 방식", GRID_TYPE_LABEL[plant.gridType]],
    ["계약유형", CONTRACT_TYPE_LABEL[plant.contract.type]],
    ["계약 단가", formatUnitPrice(plant.contract)],
    ["REC 가중치", formatNumber(plant.contract.recWeight, 1)],
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 max-sm:grid-cols-1">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-mu">{k}</dt>
            <dd className="mt-1 font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-mu">
        발전소 정보 수정은 관리자만 할 수 있습니다.
      </p>
    </>
  );
}

/** 기본 정보·계약 탭 (PLNT-002, 003) */
export function PlantInfo({
  plant,
  isAdmin,
  takenNames,
}: {
  plant: PlantProfile;
  isAdmin: boolean;
  takenNames: readonly string[];
}) {
  const invalidate = useInvalidateAll();
  const initial = toPlantDraft(plant);
  return (
    <div>
      {isAdmin ? (
        <PlantForm
          // 다른 발전소를 고르면 처음 값으로 다시 연다. [취소]는 마지막 저장 값으로 되돌린다.
          key={plant.id}
          label={`${plant.name} 기본 정보`}
          initial={initial}
          takenNames={takenNames}
          submitLabel="저장"
          doneMessage="저장했습니다."
          onSubmit={async (input) => {
            await updatePlant(plant.id, input);
            await invalidate();
          }}
        />
      ) : (
        <PlantFacts plant={plant} />
      )}
      <Equipment plant={plant} />
    </div>
  );
}
