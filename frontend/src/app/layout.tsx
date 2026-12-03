import type { Metadata } from "next";
import { IBM_Plex_Sans_KR } from "next/font/google";
import { cookies } from "next/headers";
import { THEME_COOKIE, ThemeProvider, parseTheme } from "@/features/theme";
import "./globals.css";
import { Providers } from "./providers";

const plex = IBM_Plex_Sans_KR({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-plex",
});

export const metadata: Metadata = {
  title: { default: "햇살관제", template: "%s | 햇살관제" },
  description: "태양광 발전소 모니터링 (포트폴리오, 가상 데이터)",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // 쿠키로 첫 화면부터 저장된 테마를 그려 깜빡임을 막는다.
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html lang="ko" data-theme={theme} className={plex.variable}>
      <body>
        <ThemeProvider initialTheme={theme}>
          <Providers>{children}</Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
