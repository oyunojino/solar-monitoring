import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout";

export const metadata: Metadata = { title: "설비 포인트" };

export default function Page() {
  return <ComingSoon stage={10} />;
}
