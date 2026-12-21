/** 저장·재현이 되도록 상태에 씨앗을 두는 난수. 호출할 때마다 state.seed가 바뀐다. */
export function nextRandom(state: { seed: number }): number {
  let t = (state.seed = (state.seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** min 이상 max 이하 정수 */
export const randInt = (state: { seed: number }, min: number, max: number) =>
  min + Math.floor(nextRandom(state) * (max - min + 1));
