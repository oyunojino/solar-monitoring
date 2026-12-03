"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { isUnauthorized, setAuthFailureHandler } from "@/api/client";
import { ErrorState, Loading } from "@/components/ui";
import { useMe } from "@/features/session";
import { loginPathFor } from "./redirect";

const currentPath = () => window.location.pathname + window.location.search;

/**
 * 로그인한 사용자만 화면을 본다(AUTH-002).
 * 새로고침으로 액세스 토큰이 없으면 갱신으로 세션을 되살리고, 실패하면 로그인 화면으로 보낸다.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data: me, error, refetch } = useMe();

  // 사용 중에 로그인이 풀리면(갱신 실패) 로그인 화면으로 보낸다.
  // 이전 조회 결과는 다음 로그인 때 지운다. 여기서 지우면 사용자 정보를 다시 조회하며 401이 되풀이된다.
  useEffect(() => {
    setAuthFailureHandler(() => router.replace(loginPathFor(currentPath())));
    return () => setAuthFailureHandler(null);
  }, [router]);

  const signedOut = isUnauthorized(error);
  useEffect(() => {
    if (signedOut) router.replace(loginPathFor(currentPath()));
  }, [signedOut, router]);

  if (me) return children;
  if (error && !signedOut) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <ErrorState
          message="사용자 정보를 불러오지 못했습니다."
          onRetry={() => refetch()}
        />
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Loading label="로그인 확인 중" />
    </div>
  );
}
