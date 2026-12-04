import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { PointsPage } from "@/features/points";

export const metadata: Metadata = { title: "설비 포인트" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <PointsPage />
    </Suspense>
  );
}
