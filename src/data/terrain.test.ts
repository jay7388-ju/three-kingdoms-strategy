import { describe, expect, it } from 'vitest';
import { makeField, createBattle, distanceField } from '../battle/battle';
import { SCENARIOS } from './scenarios';
import { devCaps, terrainProfile } from './terrain';
import { createGame } from '../game/state';
import { runCommand } from '../game/commands';

const cities = SCENARIOS[0].cities;
const city = (id: string) => cities.find((c) => c.id === id)!;
const prof = (id: string) => terrainProfile(city(id).x, city(id).y);

describe('실제 지형', () => {
  it('장강 옆 도시는 큰 강, 한중은 험한 산, 바닷가 도시는 바다를 낀다', () => {
    expect(prof('jiangling').river).toBe(2);
    expect(prof('jiangxia').river).toBe(2);
    expect(prof('hanzhong').mountains).toBeGreaterThanOrEqual(2);
    expect(prof('kuaiji').coast).toBe(true);
    expect(prof('xuchang').mountains).toBe(0);
  });

  it('전투 맵에 지형이 드러나고, 어느 도시든 출발점에서 본성까지 길이 있다', () => {
    const count = (tiles: string[], t: string) => tiles.filter((x) => x === t).length;
    expect(count(makeField('jiangling', prof('jiangling')).tiles, 'river')).toBeGreaterThanOrEqual(18);
    expect(count(makeField('xuchang', prof('xuchang')).tiles, 'river')).toBe(0);
    expect(count(makeField('hanzhong', prof('hanzhong')).tiles, 'mountain')).toBeGreaterThan(count(makeField('xuchang', prof('xuchang')).tiles, 'mountain'));
    for (const c of cities) {
      const b = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: c.id, cityDefense: 300, profile: prof(c.id), attackers: [], defenders: [] });
      const d = distanceField(b, b.keep, 'spear');
      expect(Math.min(...Array.from({ length: b.height }, (_, y) => d[y * b.width])), c.name).toBeLessThan(Infinity);
    }
  });

  it('황토 고원은 평야보다 농업 상한이 낮고, 상한에서 개발이 멈춘다', () => {
    expect(devCaps(city('wuwei')).agriculture).toBeLessThan(devCaps(city('xuchang')).agriculture);
    const s = createGame(SCENARIOS[0], 1, 'normal', 'mateng');
    const ww = s.cities.find((c) => c.id === 'wuwei')!;
    ww.agriculture = devCaps(ww).agriculture;
    const o = s.officers.find((x) => x.forceId === 'mateng')!;
    const r = runCommand(s, o.id, 'farm');
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/상한/);
  });
});
