import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { PlantAdminPage } from "@/features/plant-admin";

export const metadata: Metadata = { title: "발전소 관리" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <PlantAdminPage />
    </Suspense>
  );
}
