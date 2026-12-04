import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { AlarmHistory } from "@/features/history";

export const metadata: Metadata = { title: "알람/제어 이력" };

export default function HistoryPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AlarmHistory />
    </Suspense>
  );
}
