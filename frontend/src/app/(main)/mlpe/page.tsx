import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { MlpePage } from "@/features/mlpe";

export const metadata: Metadata = { title: "MLPE 정보" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <MlpePage />
    </Suspense>
  );
}
