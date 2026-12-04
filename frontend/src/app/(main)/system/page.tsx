import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { SystemPage } from "@/features/system";

export const metadata: Metadata = { title: "시스템 관리" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <SystemPage />
    </Suspense>
  );
}
