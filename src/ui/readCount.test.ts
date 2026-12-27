import { expect, it } from 'vitest';
import { readCount } from './readCount';

it('숫자 칸은 쉼표·0으로 시작하는 숫자·빈 칸을 바르게 읽는다', () => {
  expect(readCount('')).toBe(0);
  expect(readCount('05000')).toBe(5000);
  expect(readCount('20,500')).toBe(20500);
  expect(readCount('-3000')).toBe(3000);
  expect(readCount('명')).toBe(0);
});
