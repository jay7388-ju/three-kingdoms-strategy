import { describe, expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { cityById, createGame } from '../game/state';
import { runCommand } from '../game/commands';
import { startExpedition } from '../game/war';
import { autoBattle } from '../game/ai';
import { attackStructure, createBattle, estimateDamage, gateFront, keepBlocked, reachable, runAI, structuresFrom, targetsFrom } from './battle';
import { CASTLE } from './rules';
import type { BattleState, UnitType } from './types';
import { structureMax, wallLevel } from '../game/siege';

const scenario = scenarioData as Scenario;
const unit = (name: string, type: UnitType, troops = 5000, tier = 1) => ({ officerId: null, name, type, troops, leadership: 70, war: 70, intelligence: 50, training: 60, tier });
const fortBattle = (attackers: ReturnType<typeof unit>[], level = 1, gate = 320, wall = 500) =>
  createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'luoyang', cityDefense: 300, attackers, defenders: [unit('수', 'spear', 500)],
    fort: { level, gate, wall, damage: 0 } });

/** 공격군만 AI로 움직여 성문이 무너지는 날을 센다 (수비군은 가만히) */
function daysToBreach(b0: BattleState): number {
  let b = b0;
  const r = { seed: 3 };
  for (let day = 1; day <= 30; day++) {
    b = runAI(b, r, 'attack');
    if (!keepBlocked(b) || b.result) return day;
    b = structuredClone(b);
    for (const u of b.units) { u.moved = false; u.done = false; }
  }
  return 99;
}

describe('성벽·성문', () => {
  it('성벽·성문은 공격군이 지나갈 수 없고, 부수면 길이 열린다', () => {
    const b = fortBattle([unit('창', 'spear')]);
    expect(keepBlocked(b)).toBe(true);
    const u = b.units[0];
    for (const key of reachable(b, u).keys()) {
      const [x, y] = key.split(',').map(Number);
      expect(['wall', 'gate']).not.toContain(b.tiles[y * b.width + x]);
    }
    // 성문 앞에 세우고 친다
    const gate = Object.keys(b.fort!.hp).map(Number).find((i) => b.tiles[i] === 'gate')!;
    u.x = (gate % b.width) - 1; u.y = Math.floor(gate / b.width);
    expect(structuresFrom(b, u).some((t) => t.kind === 'gate')).toBe(true);
    let nb = b;
    const r = { seed: 1 };
    for (let i = 0; i < 20 && nb.fort!.hp[gate] !== undefined; i++) {
      nb = attackStructure(nb, r, u.id, gate % b.width, Math.floor(gate / b.width));
      nb = structuredClone(nb); for (const v of nb.units) { v.done = false; v.moved = false; }
    }
    expect(nb.tiles[gate]).toBe('castle');
    expect(keepBlocked(nb)).toBe(false);
  });

  it('성문은 앞 세 칸에서 함께 치고, 성벽은 곧게 붙어야 친다. 결전의 관문은 바로 앞에서만 친다', () => {
    const b = fortBattle([unit('창', 'spear'), unit('기', 'cavalry'), unit('발', 'catapult')]);
    const [sp, cav, cat] = b.units, front = gateFront(b), k = b.keep;
    expect(front).toEqual([-1, 0, 1].map((d) => ({ x: k.x - 4, y: k.y + d })));
    for (const c of front) for (const u of [sp, cav]) expect(structuresFrom(b, u, c.x, c.y).filter((t) => t.kind === 'gate')).toHaveLength(1);
    // 비스듬한 성벽은 못 친다: 문 바로 앞에서는 문만, 성 밖 모서리에서는 아무것도
    expect(structuresFrom(b, sp, k.x - 4, k.y)).toHaveLength(1);
    expect(structuresFrom(b, sp, k.x - 4, k.y - 4)).toEqual([]);
    expect(structuresFrom(b, cat, k.x - 4, k.y).some((t) => t.kind === 'gate')).toBe(false); // 발석차는 여전히 2칸부터
    const set = { ...b, setpiece: { id: 'hulao' } as BattleState['setpiece'] };
    expect(gateFront(set)).toEqual([{ x: k.x - 4, y: k.y }]);
    expect(structuresFrom(set, sp, k.x - 4, k.y - 1).some((t) => t.kind === 'gate')).toBe(false);
  });

  it('토성은 병기 없이도 며칠이면 뚫리고, 충차가 있으면 견고한 성도 빨리 뚫린다', () => {
    const plain = daysToBreach(fortBattle([unit('창1', 'spear'), unit('창2', 'spear'), unit('궁', 'archer')]));
    expect(plain).toBeLessThanOrEqual(12);
    const strongNoSiege = daysToBreach(fortBattle([unit('창1', 'spear'), unit('창2', 'spear'), unit('창3', 'spear')], 3, 1500, 2200));
    const strongRam = daysToBreach(fortBattle([unit('창1', 'spear'), unit('충', 'ram', 1000), unit('발', 'catapult', 1000)], 3, 1500, 2200));
    expect(strongRam).toBeLessThan(strongNoSiege);
    expect(strongRam).toBeLessThanOrEqual(14);
  });

  it('성벽이 서 있으면 창은 너머를 못 찌르고 화살은 약해진다', () => {
    const b = fortBattle([unit('창', 'spear'), unit('궁', 'archer')]);
    const [sp, ar, foe] = b.units, k = b.keep;
    Object.assign(foe, { x: k.x - 2, y: k.y + 1 }); // 성벽 바로 안쪽
    Object.assign(ar, { x: k.x - 4, y: k.y });
    Object.assign(sp, { x: k.x - 2, y: k.y + 3 }); // 성벽 바로 밖: 적까지 2칸
    expect(targetsFrom(b, sp)).toEqual([]);
    expect(targetsFrom(b, ar)).toHaveLength(1);
    const through = estimateDamage(b, ar, foe);
    for (const i of Object.keys(b.fort!.hp)) b.tiles[Number(i)] = 'castle';
    expect(targetsFrom(b, sp)).toHaveLength(1);
    expect(estimateDamage(b, ar, foe)).toBeGreaterThan(through * 1.3);
  });

  it('주인이 있는 1레벨 도시는 고을 의병이 거들어 수비군이 덜 다친다', () => {
    const start = (level: number, owned: boolean) => {
      const s = createGame(scenario, 5);
      const from = s.cities.find((c) => c.id === 'chenliu')!, to = cityById(s, from.neighbors[0]);
      Object.assign(from, { troops: 40000, food: 40000 });
      Object.assign(to, { level, troops: 3000, forceId: owned ? 'dongzhuo' : null });
      const o = s.officers.find((x) => x.cityId === from.id && x.forceId === from.forceId)!;
      return startExpedition(s, from.id, to.id, [{ officerId: o.id, type: 'spear', troops: 9000 }]).battle!;
    };
    expect(start(2, true).fort!.militia).toBeUndefined();
    expect(start(1, false).fort!.militia).toBeUndefined();
    const b = start(1, true), foe = b.units.find((u) => u.side === 'defend')!, plain = { ...b, fort: { ...b.fort!, militia: undefined } };
    expect(b.fort!.militia).toBe(true);
    expect(estimateDamage(b, b.units[0], foe) / estimateDamage(plain, b.units[0], foe)).toBeCloseTo(CASTLE.militia, 1);
  });

  it('성이 뚫리면 성 안 수비군의 이점이 절반으로 준다. 결전은 그대로다', () => {
    const b = fortBattle([unit('창', 'spear', 9000)]);
    const [u, foe] = b.units, k = b.keep;
    Object.assign(foe, { x: k.x, y: k.y });
    Object.assign(u, { x: k.x - 4, y: k.y });
    const shut = estimateDamage(b, u, foe);
    const gate = k.y * b.width + k.x - 3;
    b.fort!.hp[gate] = 1;
    const nb = attackStructure(b, { seed: 1 }, u.id, k.x - 3, k.y);
    expect(nb.fort!.open).toBe(true);
    expect(estimateDamage(nb, u, foe) / shut).toBeCloseTo((0.85 * (1 - 0.075 / 2)) / (0.7 * (1 - 0.075)), 2);
    expect(estimateDamage({ ...nb, setpiece: { id: 'hulao' } as BattleState['setpiece'] }, u, foe)).toBe(shut);
  });

  it('높은 단계 병종이 더 세다 (극병은 기병 상대로 20% 넘게 강하다)', () => {
    const b = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'x', cityId: 'y', cityDefense: 0,
      attackers: [unit('1', 'spear', 5000, 1), unit('3', 'spear', 5000, 3)], defenders: [unit('적', 'cavalry')] });
    const [t1, t3, foe] = b.units;
    expect(t3.tier).toBe(3);
    expect(estimateDamage(b, t3, foe)).toBeGreaterThan(estimateDamage(b, t1, foe) * 1.2);
  });

  it('AI끼리의 공성전도 끝까지 가고, 부서진 정도가 도시에 남는다', () => {
    let s = createGame(scenario, 5);
    const from = s.cities.find((c) => c.forceId && c.neighbors.some((n) => { const t = cityById(s, n); return t.forceId && t.forceId !== c.forceId; }))!;
    const to = cityById(s, from.neighbors.find((n) => { const t = cityById(s, n); return t.forceId && t.forceId !== from.forceId; })!);
    s = structuredClone(s);
    cityById(s, from.id).troops = 40000;
    cityById(s, to.id).troops = 9000; // 병력 차가 커서 성에서 지킨다
    const officers = s.officers.filter((o) => o.cityId === from.id && o.forceId === from.forceId).slice(0, 3);
    s = startExpedition(s, from.id, to.id, officers.map((o) => ({ officerId: o.id, type: 'spear' as const, troops: 12000 })));
    expect(s.battle!.fort).toBeTruthy();
    expect(s.battle!.fort!.level).toBe(wallLevel(to));
    s = autoBattle(s);
    expect(s.battle).toBeNull();
    const after = cityById(s, to.id);
    expect(after.fortDamage ?? 0).toBeGreaterThanOrEqual(0);
    expect(after.fortDamage ?? 0).toBeLessThanOrEqual(0.8);
  });

  it('성 개축·병기 제작·병종 강화 명령', () => {
    let s = createGame(scenario, 2);
    const me = s.forces.find((f) => f.isPlayer)!.id;
    const c = s.cities.find((x) => x.forceId === me)!;
    s = structuredClone(s); Object.assign(cityById(s, c.id), { gold: 20000, level: 3 });
    const os = s.officers.filter((o) => o.cityId === c.id && o.forceId === me);
    const lv = wallLevel(c);
    const before = structureMax(cityById(s, c.id), 'gate');
    s = runCommand(s, os[0].id, 'fortify').state;
    expect(wallLevel(cityById(s, c.id))).toBe(lv + 1);
    expect(structureMax(cityById(s, c.id), 'gate')).toBeGreaterThan(before);
    s = runCommand(s, os[1].id, 'forge', 'ram').state;
    expect(cityById(s, c.id).engines?.ram).toBeGreaterThanOrEqual(1);
    s = runCommand(s, os[2].id, 'upgrade', 'cavalry').state;
    expect(cityById(s, c.id).tiers?.cavalry).toBe(2);
  });
});
