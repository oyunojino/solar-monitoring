import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { IvScanPage } from "@/features/ivscan";

export const metadata: Metadata = { title: "IV 스캔·기동정지" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <IvScanPage />
    </Suspense>
  );
}
