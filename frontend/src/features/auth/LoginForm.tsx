"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { restoreSession } from "@/api/auth";
import { ApiError } from "@/api/client";
import { Button, Input, cn } from "@/components/ui";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "./demo-accounts";
import { safeNextPath } from "./redirect";
import { readSavedLoginId, writeSavedLoginId } from "./saved-login-id";
import { useClearSession, useLogin } from "./useAuth";

type FieldErrors = { loginId?: string; password?: string };

const inputClass = "min-h-[46px] w-full";

const noSubscribe = () => () => {};

/** 저장한 아이디는 브라우저에서만 읽을 수 있어서, 읽은 뒤 폼을 다시 만든다. */
export function LoginForm() {
  // 로그인 화면에 오면 이전 계정의 조회 결과와 사업자 선택을 지운다.
  const clearSession = useClearSession();
  useEffect(() => clearSession(), [clearSession]);

  const savedLoginId = useSyncExternalStore(
    noSubscribe,
    readSavedLoginId,
    () => "",
  );
  return <LoginFormFields key={savedLoginId} savedLoginId={savedLoginId} />;
}

function LoginFormFields({ savedLoginId }: { savedLoginId: string }) {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));
  const ids = { loginId: useId(), password: useId() };

  const [loginId, setLoginId] = useState(savedLoginId);
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(savedLoginId !== "");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const loginMutation = useLogin(() => router.replace(next));

  // 이미 로그인한 상태면 바로 이동한다.
  useEffect(() => {
    let cancelled = false;
    restoreSession().then((ok) => {
      if (ok && !cancelled) router.replace(next);
    });
    return () => {
      cancelled = true;
    };
  }, [router, next]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const errors: FieldErrors = {
      loginId: loginId.trim() ? undefined : "아이디를 입력하세요.",
      password: password ? undefined : "비밀번호를 입력하세요.",
    };
    setFieldErrors(errors);
    if (errors.loginId || errors.password) return;

    writeSavedLoginId(remember ? loginId.trim() : null);
    loginMutation.mutate({ loginId: loginId.trim(), password });
  };

  const fillDemo = (id: string) => {
    setLoginId(id);
    setPassword(DEMO_PASSWORD);
    setFieldErrors({});
    loginMutation.reset();
  };

  const serverError = loginMutation.error
    ? loginMutation.error instanceof ApiError &&
      loginMutation.error.status === 401
      ? "아이디 또는 비밀번호가 올바르지 않습니다."
      : "로그인하지 못했습니다. 잠시 후 다시 시도하세요."
    : null;

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-[18px]">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.loginId}>아이디</label>
        <Input
          id={ids.loginId}
          name="loginId"
          autoComplete="username"
          placeholder="아이디"
          value={loginId}
          onChange={(e) => setLoginId(e.target.value)}
          aria-invalid={!!fieldErrors.loginId}
          aria-describedby={
            fieldErrors.loginId ? `${ids.loginId}-error` : undefined
          }
          className={inputClass}
        />
        {fieldErrors.loginId && (
          <p id={`${ids.loginId}-error`} className="text-xs text-cr">
            {fieldErrors.loginId}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.password}>비밀번호</label>
        <Input
          id={ids.password}
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="비밀번호"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={!!fieldErrors.password}
          aria-describedby={
            fieldErrors.password ? `${ids.password}-error` : undefined
          }
          className={inputClass}
        />
        {fieldErrors.password && (
          <p id={`${ids.password}-error`} className="text-xs text-cr">
            {fieldErrors.password}
          </p>
        )}
      </div>

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          className="size-4 accent-ac"
        />
        아이디 저장
      </label>

      {serverError && (
        <p role="alert" className="text-cr">
          {serverError}
        </p>
      )}

      <Button
        type="submit"
        variant="primary"
        disabled={loginMutation.isPending}
        className="min-h-12"
      >
        {loginMutation.isPending ? "로그인 중…" : "로그인"}
      </Button>

      <p className="text-xs leading-[1.7] text-mu">
        계정 발급과 비밀번호 초기화는 관리자에게 문의하세요. 포트폴리오용 가상
        서비스입니다.
      </p>

      <div
        role="group"
        aria-label="체험 계정"
        className="flex flex-col gap-2 border-t border-ln pt-4"
      >
        <p className="text-xs text-mu">
          체험 계정 (비밀번호 <code className="text-tx">{DEMO_PASSWORD}</code>)
        </p>
        <div className="grid grid-cols-3 gap-2">
          {DEMO_ACCOUNTS.map((a) => (
            <Button
              key={a.loginId}
              onClick={() => fillDemo(a.loginId)}
              aria-label={`${a.label} 체험 계정 입력`}
              className={cn("px-2")}
            >
              {a.label}
            </Button>
          ))}
        </div>
        <p className="text-xs leading-[1.7] text-mu">
          {process.env.NEXT_PUBLIC_API_MOCKING === "enabled"
            ? "모든 데이터는 브라우저 안의 가짜 API가 만든 가상 값입니다. 발전소 편집, 제어, 시뮬레이터 변경은 새로고침하면 처음으로 돌아갑니다."
            : "모든 데이터는 시뮬레이터가 만든 가상 값입니다."}
        </p>
      </div>
    </form>
  );
}
