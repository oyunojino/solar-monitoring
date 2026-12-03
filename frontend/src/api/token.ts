import { createStore } from "zustand/vanilla";

type TokenState = {
  /** 액세스 토큰. 메모리에만 두고 저장하지 않는다(새로고침하면 갱신으로 다시 받는다). */
  accessToken: string | null;
};

export const tokenStore = createStore<TokenState>()(() => ({
  accessToken: null,
}));

export const getAccessToken = () => tokenStore.getState().accessToken;
export const setAccessToken = (accessToken: string | null) =>
  tokenStore.setState({ accessToken });
