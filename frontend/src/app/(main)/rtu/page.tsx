import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { RtuPage } from "@/features/rtu";

export const metadata: Metadata = { title: "RTU 통신 이력" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <RtuPage />
    </Suspense>
  );
}
