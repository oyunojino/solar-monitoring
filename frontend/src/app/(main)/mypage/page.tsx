import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout";

export const metadata: Metadata = { title: "마이페이지" };

export default function Page() {
  return <ComingSoon stage={13} />;
}
