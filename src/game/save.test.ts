import { beforeEach, describe, expect, it } from 'vitest';
import s189 from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { createGame } from './state';
import { anySave, exportSave, importSave, loadGame, saveGame, saveInfo } from './save';

// 테스트 환경에는 브라우저 저장소가 없으니 흉내 낸다
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(), key: () => null, length: 0,
} as Storage;

describe('저장 칸', () => {
  beforeEach(() => store.clear());
  it('1~5칸에 따로 저장하고, 예전 직접 저장은 1칸으로 읽힌다', () => {
    const a = createGame(s189 as unknown as Scenario, 1, 'normal', 'caocao');
    const b = { ...a, year: 195 };
    expect(anySave()).toBe(false);
    saveGame(a, '1');
    saveGame(b, '3');
    saveGame(b, '10');
    expect(loadGame('10')!.year).toBe(195);
    expect(loadGame('3')!.year).toBe(195);
    expect(loadGame('manual')!.year).toBe(189); // 예전 이름
    expect(saveInfo('3')!.force).toBe('조조군');
    expect(saveInfo('2')).toBeNull();
    expect(anySave()).toBe(true);
  });
  it('파일로 내보낸 것을 그대로 불러오고, 엉뚱한 파일은 거절한다', () => {
    const a = createGame(s189 as unknown as Scenario, 2, 'normal', 'caocao');
    const { name, text } = exportSave(a);
    expect(name).toContain('189년1월');
    expect(importSave(text)!.officers.length).toBe(a.officers.length);
    expect(importSave('{"hello":1}')).toBeNull();
    expect(importSave('not json')).toBeNull();
  });
});
