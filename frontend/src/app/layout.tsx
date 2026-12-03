import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "햇살관제",
  description: "태양광 발전소 모니터링 (포트폴리오, 가상 데이터)",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
