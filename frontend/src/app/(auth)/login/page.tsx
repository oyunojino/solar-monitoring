import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { LoginForm } from "@/features/auth";
import { ThemeToggle } from "@/features/theme";

export const metadata: Metadata = { title: "로그인" };

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col text-sm">
      <div className="flex justify-end p-4">
        <ThemeToggle />
      </div>
      <main className="flex flex-1 items-center justify-center px-4 pt-8 pb-24">
        <section
          aria-labelledby="login-title"
          className="flex w-full max-w-[400px] flex-col gap-[18px] rounded-xl bg-sf p-8 max-sm:p-6"
        >
          <div>
            <h1 id="login-title" className="text-[26px] font-bold">
              햇살관제
            </h1>
            <p className="mt-2 text-mu">태양광 발전소 관리 서비스</p>
          </div>
          <Suspense fallback={<Loading />}>
            <LoginForm />
          </Suspense>
        </section>
      </main>
    </div>
  );
}
