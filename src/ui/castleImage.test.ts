import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { castleImageLoader, RETRY_MS } from './castleImage';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('한 번에 읽히면 원래 주소를 쓴다', async () => {
  const l = castleImageLoader('a.webp', async () => {});
  await l.start();
  expect(l.get()).toEqual({ url: 'a.webp', failed: false });
});

it('실패하면 바로 실패로 알리고, 다시 받아지면 새 주소로 돌아온다', async () => {
  const load = vi.fn<(u: string) => Promise<void>>().mockRejectedValueOnce(new Error()).mockResolvedValue();
  const l = castleImageLoader('a.webp', load);
  const done = l.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(l.get()).toEqual({ url: null, failed: true });
  await vi.advanceTimersByTimeAsync(RETRY_MS[0]);
  await done;
  expect(l.get().failed).toBe(false);
  expect(l.get().url).toMatch(/^a\.webp\?retry=\d+$/);
});

it('끝까지 실패하면 멈추고, 다시 시작하면 또 받아 본다', async () => {
  const load = vi.fn<(u: string) => Promise<void>>().mockRejectedValue(new Error());
  const l = castleImageLoader('a.webp', load);
  const done = l.start();
  await vi.runAllTimersAsync();
  await done;
  expect(load).toHaveBeenCalledTimes(RETRY_MS.length + 1);
  expect(l.get().failed).toBe(true);
  load.mockResolvedValue();
  await l.start();
  expect(l.get().failed).toBe(false);
});
