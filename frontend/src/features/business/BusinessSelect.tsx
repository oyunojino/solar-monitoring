"use client";

import { useQuery } from "@tanstack/react-query";
import { getBusinesses } from "@/api/businesses";
import { Select } from "@/components/ui";
import { useMe } from "@/features/session";
import { useBusinessId, useChangeBusiness } from "./hooks";

/** 상단 공통 사업자 선택기 (MY-004). 관리자에게만 보인다. */
export function BusinessSelect() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";
  const businessId = useBusinessId();
  const { data: businesses } = useQuery({
    queryKey: ["businesses"],
    queryFn: getBusinesses,
    enabled: isAdmin,
  });
  const change = useChangeBusiness();

  if (!isAdmin || !businesses || !businessId) return null;

  return (
    <Select
      aria-label="사업자 선택"
      value={businessId}
      disabled={change.isPending}
      onChange={(e) => change.mutate(e.target.value)}
    >
      {businesses.map((b) => (
        <option key={b.id} value={b.id}>
          사업자: {b.name}
        </option>
      ))}
    </Select>
  );
}
