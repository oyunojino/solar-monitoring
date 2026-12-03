import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type BusinessSelection = {
  /** 관리자가 이 탭에서 고른 사업자. 없으면 서버가 기억한 마지막 선택값을 쓴다. */
  selectedId: string | null;
  select: (id: string) => void;
  clear: () => void;
};

/** 새로고침해도 탭을 닫기 전까지 유지한다(sessionStorage). */
export const useBusinessSelection = create<BusinessSelection>()(
  persist(
    (set) => ({
      selectedId: null,
      select: (id) => set({ selectedId: id }),
      clear: () => set({ selectedId: null }),
    }),
    {
      name: "business-selection",
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
);
