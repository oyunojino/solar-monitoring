"use client";

import Link from "next/link";
import type { PlantSnapshot } from "@/api/types";
import { getMyProfile } from "@/api/simulator";
import {
  DataTable,
  ErrorState,
  Loading,
  Panel,
  StatusBadge,
} from "@/components/ui";
import { useBusinessQuery } from "@/features/business";
import { useDashboardPlants } from "@/features/dashboard/queries";
import {
  PLANT_STATUS_LABEL,
  PLANT_STATUS_TONE,
  plantStatus,
} from "@/features/dashboard/rules";
import { formatKw } from "@/lib/format";

/** 이름-값 목록 */
function Facts({ rows }: { rows: readonly [string, string][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-mu">{k}</dt>
          <dd className="min-w-0 font-semibold break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 내 발전소 (MY-001): 계정에서 볼 수 있는 발전소와 상태 */
function MyPlants({ isAdmin }: { isAdmin: boolean }) {
  const plants = useDashboardPlants();
  return (
    <Panel
      title="내 발전소"
      actions={
        isAdmin && (
          <span className="text-xs text-mu">관리자는 상단에서 사업자 전환</span>
        )
      }
    >
      {plants.isPending ? (
        <Loading />
      ) : plants.isError ? (
        <ErrorState onRetry={() => plants.refetch()} />
      ) : (
        <DataTable<PlantSnapshot>
          caption="내 발전소"
          columns={[
            {
              key: "status",
              header: "상태",
              align: "left",
              cell: (p) => {
                const s = plantStatus(p);
                return (
                  <StatusBadge tone={PLANT_STATUS_TONE[s]}>
                    {PLANT_STATUS_LABEL[s]}
                  </StatusBadge>
                );
              },
            },
            {
              key: "name",
              header: "발전소명",
              align: "left",
              cell: (p) => (
                <Link
                  href={`/plants?${new URLSearchParams({ plant: p.id })}`}
                  className="font-semibold text-tx hover:text-ac hover:underline"
                >
                  {p.name}
                </Link>
              ),
            },
            {
              key: "region",
              header: "위치",
              align: "left",
              cell: (p) => p.region,
            },
            {
              key: "capacity",
              header: "설비용량 (kW)",
              cell: (p) => formatKw(p.capacityKw),
            },
          ]}
          rows={[...plants.data.plants].sort((a, b) =>
            a.name.localeCompare(b.name, "ko"),
          )}
          rowKey={(p) => p.id}
          empty="볼 수 있는 발전소가 없습니다."
        />
      )}
    </Panel>
  );
}

/** 마이페이지 (MY-001 ~ 003). 읽기 전용 */
export function MyPage() {
  const profile = useBusinessQuery(["my-profile"], () => getMyProfile());
  if (profile.isPending) return <Loading />;
  if (profile.isError) return <ErrorState onRetry={() => profile.refetch()} />;
  const { account: a, business: b } = profile.data;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="내 정보">
          <Facts
            rows={[
              ["소속", a.businessName],
              ["아이디", a.loginId],
              ["이름", a.name],
              ["전화번호", a.phone],
              ["이메일", a.email],
            ]}
          />
        </Panel>
        <Panel title="소속 상세">
          <Facts
            rows={[
              ["상호명", b.name],
              ["사업자 종류", b.kind],
              ["사업자 유형", b.category],
              ["사업자등록번호", b.registrationNo],
              ["대표자", b.representative],
              ["대표번호", b.phone],
              ["주소", b.address],
              ["대표이메일", b.email],
            ]}
          />
        </Panel>
      </div>
      <MyPlants isAdmin={a.role === "admin"} />
    </div>
  );
}
