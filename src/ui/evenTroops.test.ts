import { expect, it } from 'vitest';
import { evenShare, troopsAfterToggle } from './evenTroops';

it('병사를 100명 단위로 고르게 나누고, 합이 도시 병사를 넘지 않는다', () => {
  expect(evenShare(20000, 3)).toBe(6600);
  expect(evenShare(20000, 0)).toBe(20000);
  expect(evenShare(1500, 3)).toBe(1000);
});

it('한꺼번에 맞춘 숫자는 장수를 넣고 빼도 지키고, 병사가 모자랄 때만 줄인다', () => {
  expect(troopsAfterToggle(3000, 20000, 18000, 4)).toBe(3000);
  expect(troopsAfterToggle(6000, 20000, 18000, 4)).toBe(5000);
  expect(troopsAfterToggle(0, 20000, 18000, 4)).toBe(4500);
});
