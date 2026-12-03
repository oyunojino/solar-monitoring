"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui";
import { findMenu } from "@/config/menu";
import { useLogout } from "@/features/auth";
import { ROLE_LABEL, useMe } from "@/features/session";
import { ThemeToggle } from "@/features/theme";

type AppHeaderProps = {
  /** 제목과 테마 전환 사이에 두는 공통 도구(사업자 선택, 알림 등) */
  tools?: ReactNode;
};

export function AppHeader({ tools }: AppHeaderProps) {
  const pathname = usePathname();
  const { data: me } = useMe();
  const logout = useLogout();

  return (
    <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-ln bg-sf px-5 py-2.5 max-sm:px-4">
      <h1 className="text-lg font-semibold">
        {findMenu(pathname)?.label ?? "햇살관제"}
      </h1>
      <div className="flex flex-wrap items-center gap-2">
        {tools}
        <ThemeToggle />
        {me && <span className="pl-1.5 text-mu">{ROLE_LABEL[me.role]}</span>}
        <Button onClick={() => logout.mutate()} disabled={logout.isPending}>
          로그아웃
        </Button>
      </div>
    </header>
  );
}
