import type { ReactNode } from "react";
import { AlarmLive, NotificationLink } from "@/features/alarm";
import { RouteGuard } from "@/features/auth";
import { BusinessSelect } from "@/features/business";
import { AppHeader } from "./AppHeader";
import { SideNav } from "./SideNav";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-md focus:bg-ac focus:px-3 focus:py-2 focus:text-onac"
      >
        본문 바로가기
      </a>
      <AlarmLive />
      <SideNav />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          tools={
            <>
              <BusinessSelect />
              <NotificationLink />
            </>
          }
        />
        <main id="main" className="flex flex-col gap-4 p-6 max-lg:p-4">
          <RouteGuard>{children}</RouteGuard>
        </main>
      </div>
    </div>
  );
}
