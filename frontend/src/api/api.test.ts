import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { db } from "@/mocks/data/db";
import { server } from "@/mocks/node";
import { ApiError, apiFetch } from "./client";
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
  it("관리자는 사업자를 바꿀 수 있고 다음 접속에도 유지된다", async () => {
    expect((await getMe()).businessId).toBe("biz-gaon");

    const me = await updateMyBusiness("biz-narae");
    expect(me.businessId).toBe("biz-narae");
    expect(localStorage.getItem("mock:admin-business")).toBe("biz-narae");
  });

  it("관리자가 아니면 사업자를 바꿀 수 없다", async () => {
    db.setCurrentUser("operator");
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
    db.setCurrentUser("customer");
    await expect(getUnreadAlarmCount("biz-gaon")).rejects.toMatchObject({
      status: 403,
    });
    await expect(getUnreadAlarmCount("biz-narae")).resolves.toMatchObject({
      total: 1,
    });
  });
});
