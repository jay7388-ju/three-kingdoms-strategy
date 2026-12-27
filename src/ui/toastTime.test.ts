import { expect, test } from 'vitest';
import { toastTime } from './toastTime';

test('알림은 글이 길수록 오래 두되 4~10초 안에 사라진다', () => {
  expect(toastTime('저장했어요')).toBe(4000);
  expect(toastTime('가'.repeat(40))).toBeGreaterThan(toastTime('가'.repeat(20)));
  expect(toastTime('가'.repeat(500))).toBe(10000);
});
