import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { PlantControl } from "@/features/control";

export const metadata: Metadata = { title: "발전소 제어" };

export default function ControlPage() {
  return (
    <Suspense fallback={<Loading />}>
      <PlantControl />
    </Suspense>
  );
}
