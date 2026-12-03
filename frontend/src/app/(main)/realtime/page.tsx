import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { RealtimeMonitoring } from "@/features/realtime";

export const metadata: Metadata = { title: "실시간 모니터링" };

export default function RealtimePage() {
  return (
    <Suspense fallback={<Loading />}>
      <RealtimeMonitoring />
    </Suspense>
  );
}
