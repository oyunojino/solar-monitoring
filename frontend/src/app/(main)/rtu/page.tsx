import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout";

export const metadata: Metadata = { title: "RTU 통신 이력" };

export default function Page() {
  return <ComingSoon stage={10} />;
}
