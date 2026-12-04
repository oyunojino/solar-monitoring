import { create } from "zustand";
import type { Alarm } from "@/api/types";

/** 한 번에 쌓아 두는 긴급 알람 팝업 수. 넘으면 오래된 것부터 닫는다(알림 건수에는 남는다). */
export const MAX_POPUPS = 5;

type PopupState = {
  /** 최신순 */
  popups: Alarm[];
  push: (alarm: Alarm) => void;
  /** 닫기. 알람 확인과는 별개다. */
  dismiss: (id: string) => void;
  clear: () => void;
};

export const useCriticalPopups = create<PopupState>((set) => ({
  popups: [],
  push: (alarm) =>
    set((s) =>
      s.popups.some((p) => p.id === alarm.id)
        ? s
        : { popups: [alarm, ...s.popups].slice(0, MAX_POPUPS) },
    ),
  dismiss: (id) =>
    set((s) => ({ popups: s.popups.filter((p) => p.id !== id) })),
  clear: () => set({ popups: [] }),
}));
