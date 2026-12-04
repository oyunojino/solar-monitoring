"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { createPlant } from "@/api/plantAdmin";
import { EmptyState, ErrorState, Loading, Panel, Tabs } from "@/components/ui";
import { EMPTY_PLANT_DRAFT } from "@/domain/plant/profile";
import { useBusinessId } from "@/features/business";
import { useMe } from "@/features/session";
import {
  ADMIN_TAB_LABEL,
  type AdminParams,
  type AdminTab,
  fitPlant,
  parseAdminParams,
  tabsFor,
  toAdminSearch,
} from "./conditions";
import { DeviceTab } from "./DeviceTab";
import { MlpeConfigTab } from "./MlpeConfigTab";
import { PlantForm } from "./PlantForm";
import { PlantInfo } from "./PlantInfo";
import { PlantList } from "./PlantList";
import { useInvalidateAll, usePlantProfile, usePlantProfiles } from "./queries";

/** 발전소 관리 (PLNT-001 ~ 003, DEV-001 ~ 003, EDIT-002) */
export function PlantAdminPage() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const me = useMe();
  const isAdmin = me.data?.role === "admin";
  const businessId = useBusinessId();
  const invalidate = useInvalidateAll();
  const [creating, setCreating] = useState(false);

  const parsed = parseAdminParams(
    new URLSearchParams(search.toString()),
    isAdmin,
  );
  const list = usePlantProfiles(parsed.q, parsed.province);
  const params = list.data ? fitPlant(parsed, list.data.items) : null;
  const plant = usePlantProfile(params?.plantId ?? "");

  // 주소를 실제 조건으로(첫 발전소, 쓸 수 없는 탭)
  const fixed = params && me.data ? toAdminSearch(params) : null;
  const current = search.toString();
  useEffect(() => {
    if (fixed !== null && fixed !== current)
      router.replace(fixed ? `${pathname}?${fixed}` : pathname, {
        scroll: false,
      });
  }, [fixed, current, router, pathname]);

  if (me.isPending || list.isPending) return <Loading />;
  if (list.isError) return <ErrorState onRetry={() => list.refetch()} />;

  const go = (p: AdminParams) => {
    setCreating(false);
    router.push(`${pathname}?${toAdminSearch(p)}`, { scroll: false });
  };
  const p = params!;
  const others = list.data.items
    .filter((i) => i.id !== p.plantId)
    .map((i) => i.name);

  return (
    // 본문 폭이 넓을 때(1024px 이상)만 목록과 상세를 나란히 둔다.
    <div className="@container">
      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <PlantList
          key={`${p.q}|${p.province}`}
          items={list.data.items}
          provinces={list.data.provinces}
          q={p.q}
          province={p.province}
          selectedId={creating ? "" : p.plantId}
          isAdmin={isAdmin}
          onSearch={(q, province) => go({ ...p, q, province, plantId: "" })}
          onSelect={(plantId) => go({ ...p, plantId })}
          onCreate={() => setCreating(true)}
        />
        {creating ? (
          <Panel title="발전소 등록">
            <PlantForm
              label="발전소 등록"
              initial={EMPTY_PLANT_DRAFT}
              takenNames={list.data.items.map((i) => i.name)}
              submitLabel="등록"
              doneMessage="등록했습니다."
              onCancel={() => setCreating(false)}
              onSubmit={async (input) => {
                const created = await createPlant(businessId!, input);
                await invalidate();
                go({ q: "", province: "", plantId: created.id, tab: "info" });
              }}
            />
          </Panel>
        ) : !p.plantId ? (
          <Panel>
            <EmptyState>발전소를 선택하세요.</EmptyState>
          </Panel>
        ) : (
          <Panel
            aria-label={plant.data ? `${plant.data.name} 관리` : "발전소 관리"}
            className="pt-2"
          >
            <Tabs<AdminTab>
              label="발전소 관리 항목"
              items={tabsFor(isAdmin).map((key) => ({
                key,
                label: ADMIN_TAB_LABEL[key],
              }))}
              value={p.tab}
              onChange={(tab) => go({ ...p, tab })}
            >
              {plant.isPending ? (
                <Loading />
              ) : plant.isError ? (
                <ErrorState onRetry={() => plant.refetch()} />
              ) : p.tab === "mlpe" ? (
                <MlpeConfigTab key={plant.data.id} plant={plant.data} />
              ) : p.tab === "devices" ? (
                <DeviceTab key={plant.data.id} plant={plant.data} />
              ) : (
                <PlantInfo
                  plant={plant.data}
                  isAdmin={isAdmin}
                  takenNames={others}
                />
              )}
            </Tabs>
          </Panel>
        )}
      </div>
    </div>
  );
}
