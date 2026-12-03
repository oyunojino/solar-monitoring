import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout";

export const metadata: Metadata = { title: "MLPE 정보" };

export default function Page() {
  return <ComingSoon stage={11} />;
}
