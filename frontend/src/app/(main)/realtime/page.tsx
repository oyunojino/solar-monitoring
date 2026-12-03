import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout";

export const metadata: Metadata = { title: "실시간 모니터링" };

export default function Page() {
  return <ComingSoon stage={5} />;
}
