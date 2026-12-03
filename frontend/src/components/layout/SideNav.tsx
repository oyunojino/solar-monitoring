"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";
import { isActive, visibleMenu } from "@/config/menu";
import { useMe } from "@/features/session";

/** 데스크톱은 왼쪽 세로 메뉴, 900px 이하는 위쪽 가로 스크롤 메뉴 */
export function SideNav() {
  const pathname = usePathname();
  const { data: me } = useMe();

  return (
    <nav
      aria-label="주 메뉴"
      className={cn(
        "flex flex-none gap-0.5 overflow-x-auto border-b border-ln bg-nav p-2 whitespace-nowrap text-navtx",
        "lg:w-52 lg:flex-col lg:overflow-visible lg:border-r lg:border-b-0 lg:px-2.5 lg:py-3.5 lg:whitespace-normal",
      )}
    >
      <div className="flex flex-none items-center px-3 text-base font-bold lg:pt-1 lg:pb-4">
        햇살관제
      </div>
      {visibleMenu(me?.role).map((item) => {
        const active = isActive(item, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 flex-none items-center rounded-md px-3 text-[13.5px] lg:min-h-10",
              "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-navtx",
              active
                ? "bg-navon font-semibold text-navtx"
                : "text-navmu hover:text-navtx",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
