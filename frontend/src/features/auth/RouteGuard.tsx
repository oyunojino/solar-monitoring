"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Panel, StatusIcon } from "@/components/ui";
import { HOME_PATH, findMenu } from "@/config/menu";
import { useMe } from "@/features/session";

/** 권한에 없는 화면은 주소로 들어와도 내용을 보여 주지 않는다(메뉴에서도 숨긴다). */
export function RouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { data: me } = useMe();
  const menu = findMenu(pathname);

  if (!me) return null;
  if (menu && !menu.roles.includes(me.role)) {
    return (
      <Panel>
        <div className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="inline-flex items-center gap-1.5 text-base font-semibold">
            <StatusIcon tone="warning" size={16} />
            접근 권한이 없습니다.
          </p>
          <p className="text-mu">이 화면은 현재 계정으로 볼 수 없습니다.</p>
          <Link href={HOME_PATH} className="underline underline-offset-2">
            통합 대시보드로 이동
          </Link>
        </div>
      </Panel>
    );
  }
  return children;
}
