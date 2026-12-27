import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { terrainProfile } from '../data/terrain';
import { afloat, createBattle, distanceField, estimateDamage, isNaval, reachable, tileAt } from './battle';
import type { BattleUnit, UnitType } from './types';
import { isWaterCity, LAYOUT_NAME, makeField, START_X, type LayoutId } from './maps';
import { BATTLE } from './rules';
import { SKY_NAME, skyOf, themeOf, THEMES } from '../render/fieldTheme';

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
  it('지형 틀과 땅 겉모습이 둘 다 같은 도시는 없고, 하늘은 싸움마다 달라진다', () => {
    const themes = cities.map((c) => themeOf(c.id, terrainProfile(c.x, c.y).region));
    expect(new Set(themes).size).toBe(Object.keys(THEMES).length);
    expect(new Set(cities.map((c, i) => `${field(c).layout} ${themes[i]}`)).size).toBe(cities.length);
    const skies = Array.from({ length: 360 }, (_, i) => skyOf('ye', 189 + Math.floor(i / 12), 1 + (i % 12), i % 12 > 9));
    expect(new Set(skies).size).toBe(Object.keys(SKY_NAME).length);
    expect(skyOf('ye', 190, 3, false)).toBe(skyOf('ye', 190, 3, false));
  });
  it('수상전: 공격군은 물 위에서 시작하고, 배는 병종과 상관없이 같은 빠르기로 가며, 수비 함대가 배 위에서 맞선다', () => {
    const u = (type: UnitType, naval = false) => ({ officerId: null, name: type, type, troops: 5000, leadership: 70, war: 70, intelligence: 50, training: 60, naval });
    const water = cities.filter((c) => isWaterCity(c.id));
    expect(water.length).toBe(6);
    for (const c of water) {
      const b = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: c.id, cityDefense: 0, profile: terrainProfile(c.x, c.y),
        attackers: [u('spear'), u('cavalry'), u('archer', true), u('catapult')], defenders: [u('spear'), u('archer'), u('spear'), u('cavalry'), u('spear')] });
      expect(isNaval(b)).toBe(true);
      const [spear] = b.units;
      expect(b.units.filter((v) => v.side === 'attack' && afloat(b, v)).length, c.id).toBeGreaterThanOrEqual(3); // 포구는 물가 길로도 간다
      const crew = b.units.filter((v) => v.side === 'defend' && afloat(b, v));
      expect(crew.map((v) => tileAt(b, v.x, v.y)), c.id).toEqual(['ship', 'ship']);
      // 사방이 트인 물에서 하루에 가는 칸 수
      b.tiles = b.tiles.map(() => 'water');
      const far = (v: BattleUnit) => Math.max(...[...reachable({ ...b, units: [v] }, v).keys()].map((k) => Number(k.split(',')[0]) - v.x));
      expect(b.units.slice(0, 4).map(far)).toEqual([4, 4, 5, 4]);
      const horse = { ...spear, type: 'cavalry' as const }, foe = b.units[4];
      expect(estimateDamage(b, horse, foe)).toBeLessThan(estimateDamage({ ...b, layout: 'river' }, horse, foe));
    }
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
