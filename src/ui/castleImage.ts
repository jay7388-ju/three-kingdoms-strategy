import { useEffect, useSyncExternalStore } from 'react';

/**
 * 성 안 그림(public/castle/city.webp, 가을·겨울은 city-autumn·city-winter.webp)을 읽는다.
 * 못 읽으면 깨진 그림 대신 코드로 그린 성을 보여 주고, 그동안 몇 번 더 받아 본다 (jay "화면이 깨졌어")
 */
export interface CastleImage { url: string | null; failed: boolean }

/** 실패한 뒤 다시 받아 보기까지 기다리는 시간(밀리초). 다 쓰면 성에 다시 들어올 때 또 받아 본다 */
export const RETRY_MS = [1500, 4000, 10000, 30000];

const loadImage = (url: string) => new Promise<void>((ok, fail) => {
  const im = new Image();
  im.onload = () => ok();
  im.onerror = () => fail(new Error(url));
  im.src = url;
});

export function castleImageLoader(src: string, load: (url: string) => Promise<void> = loadImage) {
  let state: CastleImage = { url: null, failed: false };
  let busy = false;
  const subs = new Set<() => void>();
  const set = (s: CastleImage) => { state = s; subs.forEach((f) => f()); };
  return {
    get: () => state,
    subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
    async start() {
      if (busy || state.url) return;
      busy = true;
      for (let i = 0; ; i++) {
        // 실패한 응답이 브라우저에 저장돼 있을 수 있어 다시 받을 때는 주소를 바꾼다
        const url = state.failed ? `${src}?retry=${Date.now()}` : src;
        try { await load(url); set({ url, failed: false }); break; }
        catch { if (!state.failed) set({ url: null, failed: true }); }
        if (i >= RETRY_MS.length) break;
        await new Promise((r) => setTimeout(r, RETRY_MS[i]));
      }
      busy = false;
    },
  };
}

const usual = castleImageLoader(`${import.meta.env.BASE_URL}castle/city.webp`);
const bySeason: Record<string, typeof usual> = {
  autumn: castleImageLoader(`${import.meta.env.BASE_URL}castle/city-autumn.webp`),
  winter: castleImageLoader(`${import.meta.env.BASE_URL}castle/city-winter.webp`),
};

/** on이 false면(코드 그림을 골랐으면) 받지 않는다 */
export function useCastleImage(season: string, on = true): CastleImage {
  const castle = bySeason[season] ?? usual;
  useEffect(() => { if (on) void castle.start(); }, [castle, on]);
  return useSyncExternalStore(castle.subscribe, castle.get);
}
