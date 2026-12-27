import { describe, expect, it } from 'vitest';
import { attackUnit, createBattle, endBattleTurn, estimateDamage, forecast, moveUnit, rangeCells, reachable, runAI, strikeCells, targetsFrom } from './battle';
import { TIER, UNIT_INFO } from './rules';
import { availableTactics, duelTargets } from './tactics';
import type { BattleUnit, UnitType } from './types';

const plan = (type: UnitType, tier: number, troops = 5000) => ({ officerId: null, name: `${type}${tier}`, type, troops, leadership: 70, war: 70, intelligence: 50, training: 60, tier });
/** 들판에 부대를 원하는 자리에 세운다 */
function field(attack: [UnitType, number, number, number][], defend: [UnitType, number, number, number][]) {
  const b = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'y', cityDefense: 0,
    attackers: attack.map(([t, k]) => plan(t, k)), defenders: defend.map(([t, k]) => plan(t, k)) });
  b.tiles.fill('plain');
  [...attack, ...defend].forEach(([, , x, y], i) => Object.assign(b.units[i], { x, y }));
  return b;
}
const by = (b: { units: BattleUnit[] }, id: string) => b.units.find((u) => u.id === id)!;

describe('병종 단계의 고유 능력', () => {
  it('장창병은 달려든 기병을 먼저 찌른다: 기병의 피해가 줄고 반격은 한 번뿐', () => {
    const hitBy = (tier: number) => {
      const b = field([['cavalry', 1, 5, 5]], [['spear', tier, 6, 5]]);
      return { f: forecast(b, b.units[0], b.units[1]), raw: estimateDamage(b, b.units[0], b.units[1]), n: attackUnit(b, { seed: 1 }, 'attack-0', 'defend-0') };
    };
    const plain = hitBy(1), pike = hitBy(2);
    expect(plain.f.dealt).toBe(plain.raw);
    expect(pike.f.dealt).toBeLessThan(pike.raw);
    expect(pike.n.log.join()).toContain('먼저 찔려');
    expect(pike.n.log.join()).not.toContain('반격');
    // 기병이 아니면 먼저 찌르지 않는다
    const b = field([['spear', 1, 5, 5]], [['spear', 2, 6, 5]]);
    expect(attackUnit(b, { seed: 1 }, 'attack-0', 'defend-0').log.join()).toContain('반격');
  });

  it('먼저 찔려 무너진 기병은 치지 못한다', () => {
    const b = field([['cavalry', 1, 5, 5]], [['spear', 2, 6, 5]]);
    b.units[0].troops = 50;
    const n = attackUnit(b, { seed: 1 }, 'attack-0', 'defend-0');
    expect(by(n, 'attack-0').routed).toBe(true);
    expect(by(n, 'defend-0').troops).toBe(5000);
    expect(n.result).toBe('defenderWin');
  });

  it('극병은 곁에 붙은 다른 적까지 벤다. 떨어진 적과 아군은 그대로', () => {
    const foes: [UnitType, number, number, number][] = [['archer', 1, 6, 5], ['archer', 1, 5, 6], ['archer', 1, 9, 9]];
    const after = (tier: number) => attackUnit(field([['spear', tier, 5, 5], ['spear', 1, 4, 5]], foes), { seed: 1 }, 'attack-0', 'defend-0');
    expect(by(after(2), 'defend-1').troops).toBe(5000);
    const n = after(3);
    expect(by(n, 'defend-1').troops).toBeLessThan(5000);
    expect(5000 - by(n, 'defend-1').troops).toBeLessThan(5000 - by(n, 'defend-0').troops);
    expect(by(n, 'defend-2').troops).toBe(5000);
    expect(by(n, 'attack-1').troops).toBe(5000);
  });

  it('철기병은 멀리 달려올수록 세고, 반격할 때는 그대로다', () => {
    const ratio = (tier: number) => {
      const b = field([['cavalry', tier, 2, 5]], [['archer', 1, 8, 5]]);
      const n = moveUnit(b, 'attack-0', 7, 5), still = field([['cavalry', tier, 7, 5]], [['archer', 1, 8, 5]]);
      return estimateDamage(n, n.units[0], n.units[1]) / estimateDamage(still, still.units[0], still.units[1]);
    };
    expect(ratio(1)).toBe(1);
    expect(ratio(2)).toBeCloseTo(1 + 5 * TIER.chargePerTile, 2);
    const b = field([['cavalry', 2, 7, 5]], [['archer', 1, 8, 5]]);
    const base = estimateDamage(b, b.units[0], b.units[1]);
    Object.assign(b.units[0], { run: 5, done: true });
    expect(estimateDamage(b, b.units[0], b.units[1])).toBe(base);
  });

  it('호표기는 공격한 뒤 짧게 한 번 더 움직이고, 다시 치거나 계략을 쓰지는 못한다', () => {
    const b = field([['cavalry', 3, 5, 5]], [['archer', 1, 6, 5], ['archer', 1, 12, 12]]);
    let n = attackUnit(b, { seed: 1 }, 'attack-0', 'defend-0');
    const u = by(n, 'attack-0');
    expect([u.done, u.moved, u.spent]).toEqual([false, false, true]);
    expect(targetsFrom(n, u)).toEqual([]);
    expect(availableTactics({ ...u, officerId: 'o', intelligence: 99 })).toEqual([]);
    expect(duelTargets(n, { ...u, officerId: 'o' })).toEqual([]);
    for (const k of reachable(n, u).keys()) { const [x, y] = k.split(',').map(Number); expect(Math.abs(x - 5) + Math.abs(y - 5)).toBeLessThanOrEqual(TIER.againMove); }
    expect(attackUnit(n, { seed: 1 }, 'attack-0', 'defend-0')).toBe(n);
    n = moveUnit(n, 'attack-0', 4, 5);
    expect(by(n, 'attack-0').done).toBe(true);
    // 다음 날에는 다시 싸울 수 있다
    n = endBattleTurn(n, { seed: 1 }, 'attack');
    expect(by(n, 'attack-0').spent).toBeUndefined();
    expect(by(n, 'attack-0').done).toBe(false);
  });

  it('AI의 호표기도 치고 나서 물러나며 하루를 마친다', () => {
    const b = field([['cavalry', 3, 5, 5]], [['spear', 1, 8, 5]]);
    const steps: number[] = [];
    const n = runAI(b, { seed: 1 }, 'attack', (s) => steps.push(s.units[0].x));
    const u = n.units[0];
    expect(n.units[1].troops).toBeLessThan(5000);
    expect(u.done).toBe(true);
    expect(Math.abs(u.x - 8) + Math.abs(u.y - 5)).toBeGreaterThan(UNIT_INFO.spear.range);
    expect(steps.length).toBe(2); // 치는 장면과 물러나는 장면
  });

  it('장궁병부터 사거리가 한 칸 늘고, 연노병은 두 번 쏜다', () => {
    const b = field([['archer', 1, 5, 5], ['archer', 2, 5, 5], ['archer', 3, 5, 5]], [['spear', 1, 9, 5]]);
    const foe = b.units[3];
    expect(b.units.slice(0, 3).map((u) => targetsFrom(b, u).length)).toEqual([0, 1, 1]);
    expect(rangeCells(b, b.units[1])).toContain('9,5');
    expect(strikeCells(b, b.units[1]).size).toBeGreaterThan(strikeCells(b, b.units[0]).size);
    expect(forecast(b, b.units[1], foe).dealt).toBe(estimateDamage(b, b.units[1], foe));
    expect(forecast(b, b.units[2], foe).dealt).toBe(Math.floor(estimateDamage(b, b.units[2], foe) * (1 + TIER.secondShot)));
  });

  it('단계가 오르면 받는 피해도 줄어든다', () => {
    const taken = [1, 2, 3].map((t) => { const b = field([['spear', 1, 5, 5]], [['archer', t, 6, 5]]); return estimateDamage(b, b.units[0], b.units[1]); });
    expect(taken[1]).toBeLessThan(taken[0]);
    expect(taken[2]).toBeLessThan(taken[1]);
  });
});
