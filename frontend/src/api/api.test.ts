import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_PASSWORD } from "@/mocks/data/db";
import { server } from "@/mocks/node";
import { loginAs } from "@/test/auth";
import { login, logout, restoreSession } from "./auth";
import {
  ApiError,
  apiFetch,
  isUnauthorized,
  setAuthFailureHandler,
} from "./client";
import { getAccessToken, setAccessToken } from "./token";
import { getMe, updateMyBusiness } from "./session";

describe("apiFetch", () => {
  it("실패 응답을 코드와 메시지가 있는 ApiError로 바꾼다", async () => {
    server.use(
      http.get("*/api/broken", () =>
        HttpResponse.json({ code: "BROKEN", message: "고장" }, { status: 500 }),
      ),
    );
    const error = await apiFetch("/api/broken").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 500,
      code: "BROKEN",
      message: "고장",
    });
  });

  it("본문이 없는 실패 응답도 처리한다", async () => {
    server.use(
      http.get("*/api/empty", () => new HttpResponse(null, { status: 502 })),
    );
    await expect(apiFetch("/api/empty")).rejects.toMatchObject({
      status: 502,
      code: "UNKNOWN",
    });
  });
});

describe("가짜 API: 사용자와 사업자", () => {
  beforeEach(() => {
    loginAs("admin");
  });

  it("관리자는 사업자를 바꿀 수 있고 다음 접속에도 유지된다", async () => {
    expect((await getMe()).businessId).toBe("biz-gaon");

    const me = await updateMyBusiness("biz-narae");
    expect(me.businessId).toBe("biz-narae");
    expect(localStorage.getItem("mock:admin-business")).toBe("biz-narae");
  });

  it("관리자가 아니면 사업자를 바꿀 수 없다", async () => {
    loginAs("operator");
    await expect(updateMyBusiness("biz-narae")).rejects.toMatchObject({
      status: 403,
    });
  });

  it("없는 사업자는 거절한다", async () => {
    await expect(updateMyBusiness("biz-none")).rejects.toMatchObject({
      status: 400,
    });
  });
});

describe("가짜 API: 미확인 알람", () => {
  it("볼 수 없는 사업자의 알람은 거절한다", async () => {
    const { getUnreadAlarmCount } = await import("./alarms");
    loginAs("customer");
    await expect(getUnreadAlarmCount("biz-gaon")).rejects.toMatchObject({
      status: 403,
    });
    await expect(getUnreadAlarmCount("biz-narae")).resolves.toMatchObject({
      total: 1,
    });
  });
});

describe("토큰 갱신 (AUTH-001)", () => {
  it("액세스 토큰이 만료되면 갱신하고 원래 요청을 다시 보낸다", async () => {
    loginAs("operator");
    setAccessToken("mock-access.u-operator.0"); // 만료된 토큰

    const me = await getMe();

    expect(me.role).toBe("operator");
    expect(getAccessToken()).not.toBe("mock-access.u-operator.0");
  });

  it("동시에 여러 요청이 401을 받아도 갱신은 한 번만 한다", async () => {
    loginAs("admin");
    setAccessToken(null);
    let refreshCount = 0;
    server.events.on("request:start", ({ request }) => {
      if (request.url.endsWith("/api/auth/refresh")) refreshCount += 1;
    });

    await Promise.all([getMe(), getMe(), getMe()]);

    expect(refreshCount).toBe(1);
    server.events.removeAllListeners();
  });

  it("갱신도 실패하면 로그인이 풀린 것으로 처리한다", async () => {
    const onFailure = vi.fn();
    setAuthFailureHandler(onFailure);

    await expect(getMe()).rejects.toSatisfy(isUnauthorized);

    expect(onFailure).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBeNull();
    setAuthFailureHandler(null);
  });

  it("로그인하면 토큰을 받고, 로그아웃하면 갱신할 수 없다", async () => {
    const res = await login({ loginId: "customer", password: DEMO_PASSWORD });
    expect(res.user.role).toBe("customer");
    expect(getAccessToken()).toBe(res.accessToken);

    await logout();
    expect(getAccessToken()).toBeNull();
    expect(await restoreSession()).toBe(false);
  });

  it("비밀번호가 틀리면 401 INVALID_CREDENTIALS", async () => {
    await expect(
      login({ loginId: "admin", password: "wrong" }),
    ).rejects.toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
    });
    expect(getAccessToken()).toBeNull();
  });
});
