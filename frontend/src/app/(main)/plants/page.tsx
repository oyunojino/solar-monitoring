import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { PlantMonitoring } from "@/features/plant-history";

export const metadata: Metadata = { title: "발전소 모니터링" };

export default function PlantsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <PlantMonitoring />
    </Suspense>
  );
}
