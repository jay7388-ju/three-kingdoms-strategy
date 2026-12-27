import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { terrainProfile } from '../data/terrain';
import { createBattle, distanceField } from './battle';
import { LAYOUT_NAME, makeField, START_X, type LayoutId } from './maps';
import { BATTLE } from './rules';

const cities = SCENARIOS[0].cities;
const field = (c: (typeof cities)[number], want?: LayoutId) => makeField(c.id, terrainProfile(c.x, c.y), want);
const { width: W, height: H } = BATTLE;

describe('공성전 전장', () => {
  it('도시마다 전장이 다르고, 모든 틀이 쓰이며, 길로 이어진 도시는 대부분 틀이 다르다', () => {
    expect(new Set(cities.map((c) => field(c).tiles.join())).size).toBe(cities.length);
    expect(new Set(cities.map((c) => field(c).layout)).size).toBe(Object.keys(LAYOUT_NAME).length);
    const of = new Map(cities.map((c) => [c.id, field(c).layout]));
    const roads = cities.flatMap((c) => c.neighbors.filter((n) => n > c.id).map((n) => of.get(c.id) === of.get(n)));
    expect(roads.filter(Boolean).length / roads.length).toBeLessThan(0.1);
  });
  it('어느 도시에 어느 틀을 써도 공격군과 지원군이 본성까지 갈 수 있다', () => {
    for (const c of cities) for (const id of Object.keys(LAYOUT_NAME) as LayoutId[]) {
      const f = field(c, id);
      const b = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: c.id, cityDefense: 0, attackers: [], defenders: [] });
      b.tiles = f.tiles; b.keep = f.keep;
      expect(f.tiles[f.keep.y * W + f.keep.x]).toBe('keep');
      for (const type of ['spear', 'cavalry', 'ram'] as const) {
        const d = distanceField(b, f.keep, type);
        for (const y of [1, 7, 13]) expect(d[y * W + START_X], `${c.id} ${id} ${type}`).toBeLessThan(Infinity);
      }
      const back = distanceField(b, f.keep, 'cavalry', 'defend');
      for (const y of [0, H - 1]) expect(Math.min(back[y * W + W - 1], back[Math.abs(y - 1) * W + W - 1]), `${c.id} ${id} 지원군`).toBeLessThan(Infinity);
    }
  });
});
