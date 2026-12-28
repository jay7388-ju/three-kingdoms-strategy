// 병종 표시: 전투 화면의 부대 이름 옆, 부대 목록, 부대 정보가 같은 색·같은 모양을 쓴다
import type { UnitType } from '../battle/types';

/** 병종 색. 세력색과 헷갈리지 않게 작은 표지에만 쓴다 */
export const TYPE_COLOR: Record<UnitType, string> = {
  spear: '#2f6db3', cavalry: '#c2611c', archer: '#3d8a3f', ram: '#6b5a4a', catapult: '#6b5a4a',
};

/** 16×16 칸에 그린 흰 그림. s = 선, f = 채움 */
const SHAPE: Record<UnitType, { s?: string; f?: string }> = {
  spear: { s: 'M3.5 12.5L9.5 6.5', f: 'M13.5 2.5L12.4 7.2L8.8 3.6Z' },
  cavalry: { f: 'M4 13.5L5 9L3.2 9.6L2.4 7.8L6.4 3.8L6.8 2L8.6 3.4C11.6 4 13.2 7 13 13.5Z' },
  archer: { s: 'M5 2.5Q13 8 5 13.5M5 2.5L5 13.5M2.5 8L11 8', f: 'M14 8L10.8 6L10.8 10Z' },
  ram: { s: 'M2.5 6L13.5 6M4.5 6L4.5 9M11.5 6L11.5 9', f: 'M2 9L11 9L14 10.5L11 12L2 12Z' },
  catapult: { s: 'M2.5 13L13.5 13M8 13L8 8M3.5 11L11.5 5', f: 'M10.6 4.2L12.6 2.2L14.4 4.2L12.4 6.2Z' },
};

/** 책사 표지: 보랏빛 바탕의 흰 깃털 부채 */
export const fanIconSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M3 0L13 0L16 3L16 13L13 16L3 16L0 13L0 3Z" fill="#6b3a8c"/>'
  + '<path d="M8 11.5L1.8 6.6Q2.4 4.6 4.2 4Q5.6 2.2 8 2.1Q10.4 2.2 11.8 4Q13.6 4.6 14.2 6.6Z" fill="#ffffff"/>'
  + '<path d="M8 11L4.2 4M8 11L8 2.1M8 11L11.8 4" fill="none" stroke="#6b3a8c" stroke-width="0.8"/><path d="M8 10.5L8 14.4" fill="none" stroke="#f2c94c" stroke-width="1.8"/></svg>';

export function unitIconSvg(type: UnitType): string {
  const { s, f } = SHAPE[type];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M3 0L13 0L16 3L16 13L13 16L3 16L0 13L0 3Z" fill="${TYPE_COLOR[type]}"/>`
    + (f ? `<path d="${f}" fill="#ffffff"/>` : '')
    + (s ? `<path d="${s}" fill="none" stroke="#ffffff" stroke-width="1.6"/>` : '') + '</svg>';
}
