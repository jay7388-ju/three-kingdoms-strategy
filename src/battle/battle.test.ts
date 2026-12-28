import { describe, expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { terrainProfile } from '../data/terrain';
import { cityById, createGame, officerById } from '../game/state';
import { canExpedition, resolveBattle, startExpedition } from '../game/war';
import { attackUnit, counterRateOf, createBattle, distanceField, endBattleTurn, estimateDamage, forecast, makeField, moveUnit, rangeCells, reachable, runAI, sideTotal, strikeCells, targetsFrom, tileAt } from './battle';
import { BATTLE } from './rules';
import type { UnitType } from './types';

const scenario = scenarioData as Scenario;
const unit = (name: string, type: UnitType, troops = 5000) => ({ officerId: null, name, type, troops, leadership: 70, war: 70, intelligence: 50, training: 60 });

describe('전장', () => {
  it('같은 도시는 늘 같은 지형이고, 본성이 있다', () => {
    const a = makeField('luoyang'), b = makeField('luoyang');
    expect(a.tiles).toEqual(b.tiles);
    expect(a.tiles[a.keep.y * BATTLE.width + a.keep.x]).toBe('keep');
  });
  it('모든 도시에서 창병이 출발점에서 본성까지 걸어갈 수 있다', () => {
    for (const c of scenario.cities) {
      const bt = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: c.id, cityDefense: 0, profile: terrainProfile(c.x, c.y), attackers: [unit('창', 'spear')], defenders: [] });
      const u = bt.units[0];
      expect(distanceField(bt, bt.keep, 'spear')[u.y * bt.width + u.x], c.name).toBeLessThan(Infinity);
    }
  });
  it('강은 건널 수 없고 기병은 산에 못 들어간다', () => {
    for (const id of ['luoyang', 'xuchang', 'ye', 'wan', 'changan']) {
      const bt = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: id, cityDefense: 300, attackers: [unit('기', 'cavalry')], defenders: [unit('수', 'spear')] });
      const u = bt.units[0];
      for (const key of reachable(bt, u).keys()) {
        const [x, y] = key.split(',').map(Number);
        expect(tileAt(bt, x, y)).not.toBe('river');
        expect(tileAt(bt, x, y)).not.toBe('mountain');
      }
    }
  });
});

describe('피해', () => {
  it('상성: 창병은 기병에게, 기병은 궁병에게 강하다', () => {
    const bt = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'y', cityDefense: 0,
      attackers: [unit('창', 'spear'), unit('기', 'cavalry')], defenders: [unit('기2', 'cavalry'), unit('궁', 'archer')] });
    const [sp, cv, cv2, ar] = bt.units;
    for (const u of bt.units) { u.x = 3; u.y = 3; }
    expect(estimateDamage(bt, sp, cv2)).toBeGreaterThan(estimateDamage(bt, sp, ar) * 1.2);
    expect(estimateDamage(bt, cv, ar)).toBeGreaterThan(estimateDamage(bt, cv2, sp));
  });
  it('공격하면 상대 병력과 사기가 줄고 근접이면 반격을 받는다', () => {
    const bt = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'y', cityDefense: 0,
      attackers: [unit('창', 'spear')], defenders: [unit('수', 'spear')] });
    bt.units[0].x = 5; bt.units[0].y = 5; bt.units[1].x = 6; bt.units[1].y = 5;
    const after = attackUnit(bt, { seed: 1 }, 'attack-0', 'defend-0');
    expect(after.units[1].troops).toBeLessThan(5000);
    expect(after.units[1].morale).toBeLessThan(bt.units[1].morale);
    expect(after.units[0].troops).toBeLessThan(5000);
  });
  it('상대 사거리 밖에서 치면 반격을 받지 않는다', () => {
    const back = (a: UnitType, d: UnitType, gap: number) => {
      const bt = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'y', cityDefense: 0, attackers: [unit('가', a)], defenders: [unit('나', d)] });
      Object.assign(bt.units[0], { x: 5, y: 5 }); Object.assign(bt.units[1], { x: 5 + gap, y: 5 });
      const after = attackUnit(bt, { seed: 1 }, 'attack-0', 'defend-0');
      expect(after.units[1].troops).toBeLessThan(5000);
      return after.units[0].troops < 5000;
    };
    expect(back('spear', 'spear', 2)).toBe(true);
    expect(back('spear', 'cavalry', 2)).toBe(false);
    expect(back('archer', 'spear', 3)).toBe(false);
    expect(back('archer', 'archer', 3)).toBe(true);
    expect(back('catapult', 'cavalry', 5)).toBe(false);
    expect(back('spear', 'catapult', 1)).toBe(false);
  });
});

describe('AI끼리 싸우면 전투가 끝난다', () => {
  it.each(['luoyang', 'xuchang', 'ye', 'wan', 'changan', 'chengdu'])('%s', (cityId) => {
    let bt = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId, cityDefense: 300,
      attackers: [unit('창', 'spear', 8000), unit('기', 'cavalry', 8000), unit('궁', 'archer', 6000)],
      defenders: [unit('수1', 'spear', 6000), unit('수2', 'archer', 5000)] });
    const r = { seed: 7 };
    for (let i = 0; i < 40 && !bt.result; i++) {
      bt = runAI(bt, r, 'attack');
      if (!bt.result) bt = endBattleTurn(bt, r, 'attack');
    }
    expect(bt.result).not.toBeNull();
  });
});

describe('출진과 점령', () => {
  it('이웃한 적 도시만 공격할 수 있고 병사가 있어야 한다', () => {
    const s = createGame(scenario, 1);
    expect(canExpedition(s, 'chenliu', 'luoyang', [{ officerId: 'caocao', type: 'spear', troops: 5000 }])).toBeNull();
    expect(canExpedition(s, 'chenliu', 'changan', [{ officerId: 'caocao', type: 'spear', troops: 5000 }])).toMatch(/이웃/);
    expect(canExpedition(s, 'chenliu', 'luoyang', [{ officerId: 'caocao', type: 'spear', troops: 99999 }])).toMatch(/병사/);
  });
  it('이기면 도시를 얻고 장수가 들어가며, 지면 남은 병사가 돌아온다', () => {
    let s = createGame(scenario, 1);
    const before = cityById(s, 'chenliu').troops;
    s = startExpedition(s, 'chenliu', 'xuchang', [{ officerId: 'xiahoudun', type: 'cavalry', troops: 8000 }]);
    expect(cityById(s, 'chenliu').troops).toBe(before - 8000);
    const win = structuredClone(s);
    win.battle!.result = 'attackerWin';
    const w = resolveBattle(win);
    expect(cityById(w, 'xuchang').forceId).toBe('caocao');
    expect(officerById(w, 'xiahoudun').cityId).toBe('xuchang');
    expect(w.battle).toBeNull();
    const lose = structuredClone(s);
    lose.battle!.result = 'defenderWin';
    lose.battle!.units[0].troops = 3000;
    const l = resolveBattle(lose);
    expect(cityById(l, 'chenliu').troops).toBe(before - 8000 + 3000);
    expect(cityById(l, 'xuchang').forceId).toBeNull();
  });
  it('수비 장수는 이웃한 자기 도시로 달아나고, 마지막 도시를 잃으면 세력이 멸망한다', () => {
    let s = createGame(scenario, 1);
    s = startExpedition(s, 'chenliu', 'luoyang', [{ officerId: 'caocao', type: 'spear', troops: 5000 }]);
    s.battle!.result = 'attackerWin';
    s = resolveBattle(s);
    expect(officerById(s, 'dongzhuo').cityId).toBe('changan');
    let t = createGame(scenario, 1);
    t = startExpedition(t, 'pingyuan', 'beihai', [{ officerId: 'liubei', type: 'spear', troops: 5000 }]);
    t.battle!.result = 'attackerWin';
    t = resolveBattle(t);
    expect(cityById(t, 'beihai').forceId).toBe('liubei');
  });
});

describe('공격 범위 표시', () => {
  const field = (type: UnitType) => createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'xuchang', cityDefense: 0, attackers: [unit('아', type)], defenders: [unit('적', 'spear')] });
  it('표시한 칸과 실제로 칠 수 있는 칸이 같다', () => {
    for (const type of ['spear', 'cavalry', 'archer', 'ram', 'catapult'] as UnitType[]) {
      const bt = field(type);
      const [u, foe] = bt.units;
      u.x = 6; u.y = 4;
      const cells = new Set(rangeCells(bt, u));
      for (let y = 0; y < bt.height; y++) for (let x = 0; x < bt.width; x++) {
        foe.x = x; foe.y = y;
        expect(cells.has(`${x},${y}`)).toBe(targetsFrom(bt, u).length > 0);
      }
    }
  });
  it('맵 밖은 빼고, 움직인 뒤에는 지금 자리의 사거리만 남는다', () => {
    const bt = field('archer');
    const u = bt.units[0];
    for (const key of rangeCells(bt, u, 0, 0)) expect(key).not.toContain('-');
    const to = [...reachable(bt, u).keys()].find((k) => k !== `${u.x},${u.y}`)!;
    expect(strikeCells(bt, u).size).toBeGreaterThan(rangeCells(bt, u).length);
    const [x, y] = to.split(',').map(Number);
    const after = moveUnit(bt, u.id, x, y);
    expect([...strikeCells(after, after.units[0])].sort()).toEqual(rangeCells(after, after.units[0]).sort());
  });
});

describe('양쪽 총 병력', () => {
  it('무너진 부대는 병사가 남았어도 빼고 센다', () => {
    const bt = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'xuchang', cityDefense: 0, attackers: [unit('가', 'spear', 5000), unit('나', 'archer', 3000)], defenders: [unit('적', 'spear', 4000)] });
    expect(sideTotal(bt, 'attack')).toEqual({ troops: 8000, units: 2 });
    expect(sideTotal(bt, 'defend')).toEqual({ troops: 4000, units: 1 });
    bt.units.find((u) => u.name === '나')!.routed = true;
    expect(sideTotal(bt, 'attack')).toEqual({ troops: 5000, units: 1 });
  });
});

describe('뭉친 부대와 거듭된 반격', () => {
  const mk = (atk: number, def: number) => {
    const bt = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'xuchang', cityDefense: 0, attackers: [unit('가', 'spear', atk), unit('나', 'spear', atk), unit('다', 'spear', atk)], defenders: [unit('적', 'spear', def)] });
    bt.tiles.fill('plain');
    const at = [[9, 7], [10, 6], [10, 8]];
    bt.units.forEach((u, i) => { [u.x, u.y] = at[i] ?? [10, 7]; });
    return bt;
  };
  const hulao = { id: 'hulao' } as never;
  it('한 부대에서 1만을 넘는 병사는 힘을 다 내지 못한다. 결전은 그대로다', () => {
    const dealt = (n: number, set = false) => { const bt = mk(5000, n); if (set) bt.setpiece = hulao; return estimateDamage(bt, bt.units[3], bt.units[0]); };
    const full = dealt(BATTLE.massCap);
    expect(dealt(BATTLE.massCap / 2) / full).toBeCloseTo(0.5, 2);
    expect(dealt(BATTLE.massCap * 2) / full).toBeCloseTo(1 + BATTLE.massOver, 2);
    expect(dealt(BATTLE.massCap * 2, true) / full).toBeCloseTo(2, 2);
  });
  it('같은 날 거듭 맞은 부대는 갈수록 약하게 받아치고, 날이 바뀌면 되살아난다', () => {
    const bt = mk(5000, 9000), foe = () => b.units[3], r = { seed: 4 };
    let b = bt;
    expect(counterRateOf(b, foe())).toBe(BATTLE.counterRate);
    for (const [i, n] of [[0, 1], [1, 2]]) {
      const seen = forecast(b, b.units[i], foe()).taken, had = b.units[i].troops;
      b = attackUnit(b, r, b.units[i].id, foe().id);
      expect(Math.abs(had - b.units[i].troops - seen) / seen).toBeLessThan(0.15); // 예상 피해도 같은 규칙을 쓴다
      expect(counterRateOf(b, foe())).toBeCloseTo(BATTLE.counterRate * BATTLE.counterTire ** n);
    }
    expect(counterRateOf({ ...b, setpiece: hulao }, foe())).toBe(BATTLE.counterRate);
    b = endBattleTurn({ ...b, units: b.units.map((u) => ({ ...u, confused: u.side === 'defend' ? 1 : 0 })) }, r, 'attack');
    expect(foe().countered).toBeUndefined();
  });
});
